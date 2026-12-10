import * as ImagePicker from 'expo-image-picker';
import { randomUUID } from 'expo-crypto';
import { supabase } from './supabase';

export type Picked = { uri: string; mime: string; ext: string; kind: 'image' | 'video' };

/** Opens the photo library. Returns nothing if the user cancels or refuses access. */
export async function pickMedia(opts: { max?: number; video?: boolean; camera?: boolean } = {}): Promise<Picked[]> {
  const common: ImagePicker.ImagePickerOptions = {
    mediaTypes: opts.video ? ['videos'] : ['images'],
    quality: 0.8,
    allowsMultipleSelection: !opts.camera && (opts.max ?? 1) > 1,
    selectionLimit: opts.max ?? 1,
    videoMaxDuration: 90,
  };
  const res = opts.camera
    ? await ImagePicker.launchCameraAsync(common)
    : await ImagePicker.launchImageLibraryAsync(common);
  if (res.canceled) return [];
  return res.assets.slice(0, opts.max ?? 1).map((a) => {
    const kind = a.type === 'video' ? 'video' : 'image';
    const mime = a.mimeType ?? (kind === 'video' ? 'video/mp4' : 'image/jpeg');
    const ext = mime.split('/')[1]?.replace('quicktime', 'mov').replace('jpeg', 'jpg') ?? (kind === 'video' ? 'mp4' : 'jpg');
    return { uri: a.uri, mime, ext, kind };
  });
}

/**
 * Uploads a picked file. Storage rules only accept files under a folder named after the
 * signed-in user, so every path starts with the user's id.
 */
export async function uploadFile(bucket: string, folder: string, file: Picked): Promise<string> {
  if (!supabase) throw new Error('offline');
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) throw new Error('auth_required');
  const path = `${uid}/${folder ? `${folder}/` : ''}${randomUUID()}.${file.ext}`;
  const body = await (await fetch(file.uri)).arrayBuffer();
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: file.mime, upsert: false });
  if (error) throw error;
  return path;
}

/** Short-lived links for files in private buckets (chat media, evidence). */
export async function signedUrls(bucket: string, paths: string[]): Promise<string[]> {
  if (!supabase || paths.length === 0) return [];
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
  if (error) return [];
  return (data ?? []).map((d) => d.signedUrl).filter(Boolean) as string[];
}

export function publicUrl(bucket: string, path: string) {
  return supabase ? supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl : '';
}
