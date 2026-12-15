import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { randomUUID } from 'expo-crypto';
import { Alert, Linking, Platform } from 'react-native';
import { supabase } from './supabase';
import { translate } from './i18n';

export type Picked = { uri: string; mime: string; ext: string; kind: 'image' | 'video'; width?: number; height?: number; bytes?: number };

/** Biggest video read into memory for upload; longer clips go through the Telegram bot instead. */
export const MAX_VIDEO_BYTES = 60 * 1024 * 1024;

/** Longest side and JPEG quality for every photo we upload (saves storage and bandwidth). */
export const MAX_SIDE = 1080;
export const JPEG_QUALITY = 0.75;

/** Scales a photo down to MAX_SIDE on its longest side and re-encodes it as JPEG. */
export async function compressImage(file: Picked, png = false): Promise<Picked> {
  if (file.kind !== 'image') return file;
  const ctx = ImageManipulator.manipulate(file.uri);
  const w = file.width ?? 0;
  const h = file.height ?? 0;
  if (w >= h && w > MAX_SIDE) ctx.resize({ width: MAX_SIDE });
  else if (h > w && h > MAX_SIDE) ctx.resize({ height: MAX_SIDE });
  else if (!w || !h) ctx.resize({ width: MAX_SIDE }); // unknown size: cap the width
  const ref = await ctx.renderAsync();
  // Section icons keep their transparent background, so they stay PNG.
  if (png) {
    const p = await ref.saveAsync({ format: SaveFormat.PNG });
    return { uri: p.uri, mime: 'image/png', ext: 'png', kind: 'image', width: p.width, height: p.height };
  }
  const out = await ref.saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG });
  return { uri: out.uri, mime: 'image/jpeg', ext: 'jpg', kind: 'image', width: out.width, height: out.height };
}

/** Tells the user why the camera did not open; offers the Settings page when iOS will not ask again. */
function explain(title: string, message: string, settings = false) {
  if (Platform.OS === 'web') return;
  Alert.alert(translate(title), translate(message), settings
    ? [{ text: translate('إلغاء'), style: 'cancel' }, { text: translate('فتح الإعدادات'), onPress: () => { Linking.openSettings().catch(() => undefined); } }]
    : [{ text: translate('حسناً') }]);
}

/**
 * Opens the camera or the photo library. Returns nothing if the user cancels or refuses access.
 * The camera needs the user's permission first: without asking, launchCameraAsync fails and the
 * button looks dead. Any failure is shown to the user instead of being swallowed.
 */
export async function pickMedia(opts: { max?: number; video?: boolean; camera?: boolean; maxSeconds?: number; frontCamera?: boolean } = {}): Promise<Picked[]> {
  const common: ImagePicker.ImagePickerOptions = {
    mediaTypes: opts.video ? ['videos'] : ['images'],
    quality: 1,
    allowsMultipleSelection: !opts.camera && (opts.max ?? 1) > 1,
    selectionLimit: opts.max ?? 1,
    videoMaxDuration: opts.maxSeconds ?? 90,
    // 960x540 keeps a 15-second clip at a few MB, plenty to read an ID and a face.
    ...(opts.video ? { videoQuality: ImagePicker.UIImagePickerControllerQualityType.IFrame960x540 } : {}),
    ...(opts.frontCamera ? { cameraType: ImagePicker.CameraType.front } : {}),
  };
  let res: ImagePicker.ImagePickerResult;
  try {
    if (opts.camera && Platform.OS !== 'web') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        explain('الكاميرا غير مسموحة', 'اسمح لإنزال باستخدام الكاميرا من إعدادات الهاتف ثم أعد المحاولة.', !perm.canAskAgain);
        return [];
      }
    }
    res = opts.camera
      ? await ImagePicker.launchCameraAsync(common)
      : await ImagePicker.launchImageLibraryAsync(common);
  } catch (e) {
    console.warn('pickMedia failed', e);
    explain(opts.camera ? 'تعذّر فتح الكاميرا' : 'تعذّر فتح الصور',
      opts.video ? 'تأكد من السماح بالكاميرا والميكروفون لإنزال من إعدادات الهاتف، ثم أعد المحاولة.' : 'تأكد من السماح لإنزال من إعدادات الهاتف، ثم أعد المحاولة.', true);
    return [];
  }
  if (res.canceled) return [];
  return res.assets.slice(0, opts.max ?? 1).map((a) => {
    const kind = a.type === 'video' ? 'video' : 'image';
    const mime = a.mimeType ?? (kind === 'video' ? 'video/mp4' : 'image/jpeg');
    const ext = mime.split('/')[1]?.replace('quicktime', 'mov').replace('jpeg', 'jpg') ?? (kind === 'video' ? 'mp4' : 'jpg');
    return { uri: a.uri, mime, ext, kind, width: a.width, height: a.height, bytes: a.fileSize };
  });
}

/**
 * Uploads a picked file. Storage rules only accept files under a folder named after the
 * signed-in user, so every path starts with the user's id.
 */
export async function uploadFile(bucket: string, folder: string, file: Picked, opts?: { png?: boolean }): Promise<string> {
  if (!supabase) throw new Error('offline');
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) throw new Error('auth_required');
  // Photos are always shrunk and re-encoded before upload, on the web too: re-encoding drops
  // location metadata, and the server strips anything left as a second line of defence.
  const ready = file.kind === 'image' ? await compressImage(file, !!opts?.png) : file;
  const path = `${uid}/${folder ? `${folder}/` : ''}${randomUUID()}.${ready.ext}`;
  if (ready.kind === 'video' && (ready.bytes ?? 0) > MAX_VIDEO_BYTES) throw Object.assign(new Error('video too big'), { hint: 'video_too_big' });
  const body = await (await fetch(ready.uri)).arrayBuffer();
  if (body.byteLength > (ready.kind === 'video' ? MAX_VIDEO_BYTES : 15 * 1024 * 1024)) {
    throw Object.assign(new Error('file too big'), { hint: ready.kind === 'video' ? 'video_too_big' : 'file_too_big' });
  }
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: ready.mime, upsert: false });
  if (error) throw error;
  return path;
}

/**
 * How long a private file link stays valid. Identity documents and KYC videos get the shortest
 * life; chat photos and delivery proofs last long enough to read a conversation.
 */
const SIGNED_URL_SECONDS: Record<string, number> = { verification: 300, evidence: 600, 'chat-media': 900 };

/**
 * Short-lived links for files in private buckets. The result lines up with `paths`: a file that
 * could not be signed gives an empty string instead of shifting the others out of place.
 */
export async function signedUrls(bucket: string, paths: string[]): Promise<string[]> {
  if (!supabase || paths.length === 0) return [];
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(paths, SIGNED_URL_SECONDS[bucket] ?? 300);
  if (error || !data) return paths.map(() => '');
  return paths.map((_, i) => data[i]?.signedUrl ?? '');
}

export function publicUrl(bucket: string, path: string) {
  return supabase ? supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl : '';
}
