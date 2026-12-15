import { handler, authorize, supabase, methodNotAllowed, domain, audit, actorOf } from '../server/helpers.js';

const ALLOWED = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 3 * 1024 * 1024;

export default handler(async (req, res) => {
  if (req.method !== 'POST') return methodNotAllowed(res);
  const auth = await authorize(req, res, ['organizer', 'admin']);
  if (!auth) return;
  const { fileBase64, contentType, fileName } = req.body || {};
  if (!ALLOWED[contentType]) throw domain('UNSAFE_UPLOAD', 'Only JPEG, PNG and WebP images are allowed.', 400);
  if (typeof fileBase64 !== 'string' || !fileBase64) throw domain('UNSAFE_UPLOAD', 'No image data received.', 400);
  const buffer = Buffer.from(fileBase64, 'base64');
  if (!buffer.length || buffer.length > MAX_BYTES) throw domain('UNSAFE_UPLOAD', 'Image must be smaller than 3 MB.', 400);
  const magic = buffer.subarray(0, 12);
  const looksLikeImage = (contentType === 'image/jpeg' && magic[0] === 0xff && magic[1] === 0xd8)
    || (contentType === 'image/png' && magic[0] === 0x89 && magic[1] === 0x50)
    || (contentType === 'image/webp' && magic.subarray(8, 12).toString() === 'WEBP');
  if (!looksLikeImage) throw domain('UNSAFE_UPLOAD', 'File content does not match its declared image type.', 400);
  const base = String(fileName || 'cover').replace(/[^a-zA-Z0-9._-]/g, '').slice(-40);
  const path = `${auth.user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${base}.${ALLOWED[contentType]}`;
  const { error } = await supabase.storage.from('event-covers').upload(path, buffer, { contentType, upsert: false });
  if (error) throw new Error(`Storage upload failed: ${error.message}. Ensure the public 'event-covers' bucket exists.`);
  const { data } = supabase.storage.from('event-covers').getPublicUrl(path);
  await audit(actorOf(auth.user, auth.profile), 'upload.cover', 'storage_object', path, null, { contentType, bytes: buffer.length });
  return res.status(201).json({ url: data.publicUrl, path });
});
