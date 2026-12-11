"""
Inzal Telegram video relay (runs on the Oracle Cloud Always Free VM).

The phone app never talks to Telegram (blocked in Jordan and Iraq). It asks this server, which
reads the video from Telegram as the bot (MTProto, so files up to 2 GB, not the Bot API's 20 MB),
streams it with byte ranges so the iPhone player can seek, and keeps a disk copy so later views
are served straight from disk.

  GET /v/<listing-uuid>                                    a listing's video (public)
  GET /d/<draft-uuid>?f=<file_id>&s=<bytes>&exp=&sig=      a draft's video (link signed by the
                                                           telegram-bot edge function)
  GET /health                                              liveness

Secrets are never written here: the server fetches them from the relay-config edge function with
the VM key from /etc/inzal/relay.env (the bot token and Telegram API id/hash live in Supabase
Secrets, set by the owner), and checks again every 10 minutes. With only the bot token it serves
videos up to 20 MB through the Bot API; once the API id/hash are there it switches to MTProto
(up to 2 GB) by itself. It also updates itself from the repository: when relay.py on main changes,
it downloads it and exits, and systemd starts the new version.
"""
import asyncio, hashlib, hmac, json, logging, os, re, shutil, sys, time
from pathlib import Path

import aiohttp
from aiohttp import web
from pyrogram import Client

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("relay")

ENV = {}
for line in Path("/etc/inzal/relay.env").read_text().splitlines():
    if "=" in line and not line.startswith("#"):
        k, v = line.split("=", 1)
        ENV[k.strip()] = v.strip()

SUPABASE_URL = ENV["SUPABASE_URL"].rstrip("/")
ANON_KEY = ENV["SUPABASE_ANON_KEY"]
RELAY_KEY = ENV["RELAY_KEY"]
PUBLIC_HOST = ENV.get("PUBLIC_HOST", "")
CACHE = Path(ENV.get("CACHE_DIR", "/var/cache/inzal"))
CACHE_MAX = int(ENV.get("CACHE_MAX_GB", "60")) * 1024**3
CHUNK = 1024 * 1024  # MTProto streams in 1 MB parts
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)
CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "range",
    "Access-Control-Expose-Headers": "content-range, content-length, accept-ranges",
}

SELF = Path(__file__)
SOURCE_URL = "https://raw.githubusercontent.com/mohammadshaneek99-max/inzal/main/server/tg-relay/relay.py"
BOT_API_MAX = 20 * 1024 * 1024

CFG: dict = {}
tg: Client | None = None
downloading: dict[str, asyncio.Task] = {}


async def fetch_config(session: aiohttp.ClientSession) -> dict:
    async with session.post(
        f"{SUPABASE_URL}/functions/v1/relay-config",
        headers={"x-relay-key": RELAY_KEY, "Authorization": f"Bearer {ANON_KEY}", "apikey": ANON_KEY},
        json={"host": PUBLIC_HOST, "v": 2},
    ) as r:
        if r.status != 200:
            raise RuntimeError(f"relay-config refused: {r.status} {await r.text()}")
        return await r.json()


async def listing_video(session: aiohttp.ClientSession, listing: str):
    async with session.post(
        f"{SUPABASE_URL}/rest/v1/rpc/listing_tg_video",
        headers={"apikey": ANON_KEY, "Authorization": f"Bearer {ANON_KEY}", "Content-Type": "application/json"},
        json={"p_listing": listing},
    ) as r:
        if r.status != 200:
            return None
        rows = await r.json()
        return rows[0] if rows else None


HTTP: aiohttp.ClientSession | None = None


async def bot_file_url(file_id: str) -> str | None:
    """Bot API download link (files up to 20 MB)."""
    token = CFG.get("bot_token")
    async with HTTP.post(f"https://api.telegram.org/bot{token}/getFile", json={"file_id": file_id}) as r:
        data = await r.json()
    if not data.get("ok"):
        return None
    return f"https://api.telegram.org/file/bot{token}/{data['result']['file_path']}"


def cache_path(file_id: str) -> Path:
    return CACHE / hashlib.sha256(file_id.encode()).hexdigest()


def parse_range(h: str | None, size: int):
    m = re.match(r"^bytes=(\d*)-(\d*)$", h or "")
    if not m or (not m.group(1) and not m.group(2)):
        return None
    if m.group(1):
        start = int(m.group(1))
        end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
    else:
        start, end = max(0, size - int(m.group(2))), size - 1
    return (start, end) if start <= end < size else None


async def fill_cache(file_id: str):
    """Download the whole file once, then later requests are served from disk."""
    dest = cache_path(file_id)
    tmp = dest.with_suffix(".part")
    try:
        if tg:
            await tg.download_media(file_id, file_name=str(tmp))
        else:
            url = await bot_file_url(file_id)
            if not url:
                raise RuntimeError("bot api: no file")
            async with HTTP.get(url, timeout=aiohttp.ClientTimeout(total=600)) as r:
                r.raise_for_status()
                with open(tmp, "wb") as fh:
                    async for part in r.content.iter_chunked(CHUNK):
                        fh.write(part)
        tmp.rename(dest)
        log.info("cached %s (%d MB)", dest.name[:12], dest.stat().st_size // 2**20)
    except Exception as e:  # a failed fill only means the next view streams again
        log.warning("cache fill failed: %s", e)
        tmp.unlink(missing_ok=True)
    finally:
        downloading.pop(file_id, None)


async def serve(request: web.Request, file_id: str, size: int | None, cache_control: str):
    path = cache_path(file_id)
    headers = {**CORS, "Cache-Control": cache_control, "Content-Type": "video/mp4"}
    if path.exists():
        path.touch()  # most recently used, for the cache trim
        return web.FileResponse(path, headers=headers)  # aiohttp handles Range itself
    if not tg:
        return await serve_bot_api(request, file_id, size, headers)
    if not size:
        return web.Response(status=404, text="unknown size", headers=CORS)
    if file_id not in downloading:
        downloading[file_id] = asyncio.create_task(fill_cache(file_id))

    rng = parse_range(request.headers.get("Range"), size)
    if request.headers.get("Range") and not rng:
        return web.Response(status=416, headers={**headers, "Content-Range": f"bytes */{size}"})
    start, end = rng or (0, size - 1)
    resp = web.StreamResponse(status=206 if rng else 200, headers={
        **headers, "Accept-Ranges": "bytes", "Content-Length": str(end - start + 1),
        **({"Content-Range": f"bytes {start}-{end}/{size}"} if rng else {}),
    })
    await resp.prepare(request)
    if request.method == "HEAD":
        return resp
    first, skip, left = start // CHUNK, start % CHUNK, end - start + 1
    async for part in tg.stream_media(file_id, offset=first):
        if skip:
            part, skip = part[skip:], 0
        part = part[:left]
        await resp.write(part)
        left -= len(part)
        if left <= 0:
            break
    await resp.write_eof()
    return resp


async def serve_bot_api(request: web.Request, file_id: str, size: int | None, headers: dict):
    """Until the Telegram API id/hash are set: stream through the Bot API (files up to 20 MB)."""
    if size and size > BOT_API_MAX:
        return web.Response(status=413, text="video too large until MTProto is configured", headers=CORS)
    url = await bot_file_url(file_id)
    if not url:
        return web.Response(status=404, text="video unavailable", headers=CORS)
    if file_id not in downloading:
        downloading[file_id] = asyncio.create_task(fill_cache(file_id))
    rng = request.headers.get("Range")
    async with HTTP.get(url, headers={"Range": rng} if rng else {}, timeout=aiohttp.ClientTimeout(total=300)) as up:
        if up.status not in (200, 206):
            return web.Response(status=502, headers=CORS)
        out = {**headers, "Accept-Ranges": "bytes"}
        for k in ("Content-Length", "Content-Range"):
            if k in up.headers:
                out[k] = up.headers[k]
        resp = web.StreamResponse(status=up.status, headers=out)
        await resp.prepare(request)
        if request.method != "HEAD":
            async for part in up.content.iter_chunked(CHUNK):
                await resp.write(part)
        await resp.write_eof()
        return resp


async def handle_listing(request: web.Request):
    listing = request.match_info["id"]
    if not UUID.match(listing):
        return web.Response(status=400, headers=CORS)
    row = await listing_video(request.app["http"], listing)
    if not row:
        return web.Response(status=404, text="not found", headers=CORS)
    return await serve(request, row["file_id"], row.get("bytes"), "public, max-age=86400")


async def handle_draft(request: web.Request):
    draft = request.match_info["id"]
    q = request.query
    f, s, exp, sig = q.get("f", ""), q.get("s", ""), q.get("exp", "0"), q.get("sig", "")
    if not exp.isdigit() or len(exp) > 12:
        return web.Response(status=400, headers=CORS)
    if not UUID.match(draft) or not f or int(exp) < time.time():
        return web.Response(status=403, headers=CORS)
    good = hmac.new(CFG.get("bot_token", "").encode(), f"draft:{draft}:{f}:{s}:{exp}".encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(good, sig):
        return web.Response(status=403, headers=CORS)
    return await serve(request, f, int(s) if s.isdigit() else None, "private, max-age=600")


async def trim_cache():
    """Keep the disk copy under CACHE_MAX by dropping the least recently watched videos."""
    while True:
        try:
            files = sorted((p for p in CACHE.iterdir() if p.is_file() and not p.suffix), key=lambda p: p.stat().st_mtime)
            total = sum(p.stat().st_size for p in files)
            # Also keep 4 GB of the disk free whatever CACHE_MAX says (the micro VM has a ~45 GB disk).
            while files and (total > CACHE_MAX or shutil.disk_usage(CACHE).free < 4 * 1024**3):
                p = files.pop(0)
                total -= p.stat().st_size
                p.unlink(missing_ok=True)
            for p in CACHE.glob("*.part"):
                if time.time() - p.stat().st_mtime > 3600:
                    p.unlink(missing_ok=True)
        except Exception as e:
            log.warning("trim failed: %s", e)
        await asyncio.sleep(600)


async def start_mtproto():
    """Switch to MTProto (2 GB files) once the API id/hash are available."""
    global tg
    if tg or not CFG.get("api_id") or not CFG.get("api_hash"):
        return
    client = Client("inzal-relay", api_id=int(CFG["api_id"]), api_hash=CFG["api_hash"], bot_token=CFG["bot_token"],
                    workdir="/var/lib/inzal", no_updates=True)
    await client.start()
    tg = client
    log.info("telegram MTProto session ready (2 GB videos)")


async def refresh():
    """Every 10 minutes: pick up new secrets, and update this program when the repository changes."""
    global CFG
    while True:
        await asyncio.sleep(600)
        try:
            CFG = await fetch_config(HTTP)
            await start_mtproto()
        except Exception as e:
            log.warning("config refresh failed: %s", e)
        try:
            async with HTTP.get(SOURCE_URL) as r:
                if r.status == 200:
                    new = await r.read()
                    # Install only the exact build whose hash Supabase hands out (relay-config): a change
                    # pushed to GitHub alone, by anyone, is never run on the VM.
                    pinned = str(CFG.get("relay_sha256") or "").lower()
                    if (new and new != SELF.read_bytes() and len(pinned) == 64
                            and hmac.compare_digest(hashlib.sha256(new).hexdigest(), pinned)):
                        compile(new, str(SELF), "exec")  # never install code that does not parse
                        SELF.write_bytes(new)
                        log.info("updated relay.py, restarting")
                        os._exit(0)  # systemd restarts the service
        except Exception as e:
            log.warning("self-update check failed: %s", e)


async def main():
    global CFG, HTTP
    CACHE.mkdir(parents=True, exist_ok=True)
    HTTP = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=30))
    while True:
        try:
            CFG = await fetch_config(HTTP)
            break
        except Exception as e:
            log.warning("waiting for secrets: %s", e)
            await asyncio.sleep(60)
    try:
        await start_mtproto()
    except Exception as e:
        log.warning("MTProto not started, using the Bot API: %s", e)

    app = web.Application()
    app["http"] = HTTP
    app.router.add_get("/health", lambda r: web.json_response({"ok": True, "mtproto": tg is not None}, headers=CORS))
    app.router.add_route("GET", "/v/{id}", handle_listing)
    app.router.add_route("HEAD", "/v/{id}", handle_listing)
    app.router.add_route("GET", "/d/{id}", handle_draft)
    app.router.add_route("HEAD", "/d/{id}", handle_draft)
    runner = web.AppRunner(app)
    await runner.setup()
    await web.TCPSite(runner, "127.0.0.1", 8080).start()
    asyncio.create_task(trim_cache())
    asyncio.create_task(refresh())
    log.info("relay listening (%s)", "MTProto" if tg else "Bot API, 20 MB")
    await asyncio.Event().wait()


if __name__ == "__main__":
    asyncio.run(main())
