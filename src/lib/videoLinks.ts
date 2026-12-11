// Stock videos are not uploaded to our storage (to keep bandwidth costs at zero): sellers paste
// a YouTube or TikTok link, and the product page plays it in the provider's own embed player.
// The database only accepts the canonical forms produced by normalizeVideoUrl.

export type VideoLink = { provider: 'youtube' | 'tiktok'; id: string; url: string; embed: string; thumb: string | null; vertical: boolean };

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

export function parseVideoUrl(input: string | null | undefined): VideoLink | null {
  const raw = (input ?? '').trim();
  if (!raw) return null;
  let u: URL;
  try { u = new URL(raw.startsWith('http') ? raw : `https://${raw}`); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, '');

  let yt: string | null = null;
  let shorts = false;
  if (host === 'youtu.be') yt = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') yt = u.searchParams.get('v');
    else if (u.pathname.startsWith('/shorts/')) { yt = u.pathname.split('/')[2]; shorts = true; }
    else if (u.pathname.startsWith('/embed/') || u.pathname.startsWith('/live/')) yt = u.pathname.split('/')[2];
  }
  if (yt && YT_ID.test(yt)) {
    return {
      provider: 'youtube', id: yt, vertical: shorts,
      url: shorts ? `https://www.youtube.com/shorts/${yt}` : `https://www.youtube.com/watch?v=${yt}`,
      embed: `https://www.youtube-nocookie.com/embed/${yt}?playsinline=1&rel=0&modestbranding=1`,
      thumb: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`,
    };
  }

  if (host === 'tiktok.com') {
    const m = u.pathname.match(/^\/(@[A-Za-z0-9_.]+)\/video\/(\d{8,25})/);
    if (m) {
      return {
        provider: 'tiktok', id: m[2], vertical: true, thumb: null,
        url: `https://www.tiktok.com/${m[1]}/video/${m[2]}`,
        embed: `https://www.tiktok.com/embed/v2/${m[2]}`,
      };
    }
  }
  return null;
}

/** Explains why a pasted link was refused (short TikTok links cannot be resolved on the phone). */
export function videoUrlProblem(input: string): string | null {
  if (!input.trim()) return null;
  if (parseVideoUrl(input)) return null;
  if (/vm\.tiktok\.com|vt\.tiktok\.com/.test(input)) return 'افتح رابط تيك توك المختصر في المتصفح وانسخ الرابط الكامل (يتضمن /video/).';
  return 'الرابط يجب أن يكون فيديو من YouTube أو TikTok.';
}
