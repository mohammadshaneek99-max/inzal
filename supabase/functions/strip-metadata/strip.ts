// Removes location and other hidden metadata from JPEG, PNG and WebP files without
// re-encoding the picture: only metadata blocks are dropped, the image bytes are untouched.

const u16 = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u32be = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const u32le = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** Reads the EXIF orientation (1-8) from an APP1 segment body, or 1 when absent. */
function jpegOrientation(seg: Uint8Array): number {
  // seg starts after the 2-byte length: "Exif\0\0" then a TIFF header.
  if (seg.length < 14 || String.fromCharCode(...seg.subarray(0, 4)) !== 'Exif') return 1;
  const t = seg.subarray(6);
  const le = t[0] === 0x49;
  const r16 = (i: number) => (le ? t[i] | (t[i + 1] << 8) : (t[i] << 8) | t[i + 1]);
  const r32 = (i: number) => (le ? u32le(t, i) : u32be(t, i));
  const ifd = r32(4);
  if (ifd + 2 > t.length) return 1;
  const n = r16(ifd);
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > t.length) break;
    if (r16(e) === 0x0112) { const v = r16(e + 8); return v >= 1 && v <= 8 ? v : 1; }
  }
  return 1;
}

/** A minimal APP1 segment holding only the orientation tag, so rotated photos still show upright. */
function orientationOnlyApp1(o: number): Uint8Array {
  const tiff = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0, 0, 0];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const len = body.length + 2;
  return new Uint8Array([0xff, 0xe1, len >> 8, len & 0xff, ...body]);
}

/** JPEG: drop APP1 (EXIF/XMP, where GPS lives), APP13 (Photoshop/IPTC) and comments. Keeps ICC colour (APP2). */
function stripJpeg(b: Uint8Array): Uint8Array | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2, changed = false;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null; // malformed: leave the file alone
    const marker = b[i + 1];
    if (marker === 0xda) { parts.push(b.subarray(i)); i = b.length; break; } // start of scan: copy the rest
    const len = u16(b, i + 2);
    const end = i + 2 + len;
    if (end > b.length) return null;
    if (marker === 0xe1 || marker === 0xed || marker === 0xfe) {
      changed = true;
      const o = marker === 0xe1 ? jpegOrientation(b.subarray(i + 4, end)) : 1;
      if (o > 1) parts.push(orientationOnlyApp1(o));
    } else parts.push(b.subarray(i, end));
    i = end;
  }
  return changed ? concat(parts) : null;
}

/** PNG: drop eXIf and text/time chunks. */
function stripPng(b: Uint8Array): Uint8Array | null {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!sig.every((v, k) => b[k] === v)) return null;
  const drop = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8, changed = false;
  while (i + 12 <= b.length) {
    const len = u32be(b, i);
    const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    const end = i + 12 + len;
    if (end > b.length) return null;
    if (drop.has(type)) changed = true;
    else parts.push(b.subarray(i, end));
    i = end;
  }
  return changed ? concat(parts) : null;
}

/** WebP: drop EXIF and XMP chunks and clear their flags in the VP8X header. */
function stripWebp(b: Uint8Array): Uint8Array | null {
  const tag = (i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return null;
  const chunks: Uint8Array[] = [];
  let i = 12, changed = false;
  while (i + 8 <= b.length) {
    const type = tag(i);
    const size = u32le(b, i + 4);
    const end = i + 8 + size + (size & 1);
    if (end > b.length) return null;
    if (type === 'EXIF' || type === 'XMP ') changed = true;
    else {
      const c = b.slice(i, end);
      if (type === 'VP8X') c[8] &= ~(0x08 | 0x04);
      chunks.push(c);
    }
    i = end;
  }
  if (!changed) return null;
  const body = concat(chunks);
  const head = new Uint8Array(12);
  head.set(b.subarray(0, 12));
  const riff = body.length + 4;
  head[4] = riff & 0xff; head[5] = (riff >> 8) & 0xff; head[6] = (riff >> 16) & 0xff; head[7] = (riff >>> 24) & 0xff;
  return concat([head, body]);
}

/** Returns a cleaned copy, or null when the file has nothing to remove (or isn't a supported image). */
export function stripMetadata(b: Uint8Array): Uint8Array | null {
  return stripJpeg(b) ?? stripPng(b) ?? stripWebp(b);
}
