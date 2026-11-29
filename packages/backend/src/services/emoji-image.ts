import { Bucket, EmojiRequests } from '../db/repository';

import { detectImageType } from './detect-image-type';

import type { ImageMimeType } from './detect-image-type';

const MAX_FILE_SIZE = 200 * 1024;
const ALLOWED_MIME_TYPES = ['image/png', 'image/apng', 'image/gif', 'image/webp'];

type EmojiImageValidationResult =
  | { ok: true, data: ArrayBuffer, type: ImageMimeType }
  | { ok: false, message: string };

/**
 * アップロードされた絵文字の画像を検証します。
 */
export const validateEmojiImage = async (image: unknown): Promise<EmojiImageValidationResult> => {
  if (!(image instanceof File)) {
    return { ok: false, message: 'invalid param: image' };
  }
  if (image.size > MAX_FILE_SIZE) {
    return { ok: false, message: 'Too much file size' };
  }
  if (!ALLOWED_MIME_TYPES.includes(image.type)) {
    return { ok: false, message: 'Invalid image MIME type: ' + image.type };
  }

  const data = await image.arrayBuffer();
  const type = detectImageType(data);
  if (!type) {
    return { ok: false, message: 'Invalid image file' };
  }

  return { ok: true, data, type };
};

/**
 * どの申請からも参照されていない下書きの画像を削除します。
 * DB の書き込みに成功した後で呼び出します。失敗しても画像が残るだけなので、エラーは投げません。
 */
export const deleteImageIfUnreferenced = async (db: D1Database, r2: R2Bucket, imageKey: string) => {
  try {
    if (await EmojiRequests.existsByImageKey(db, imageKey)) return;
    await Bucket.delete(r2, imageKey);
  } catch (e) {
    console.error(`Failed to delete image: ${imageKey}`, e);
  }
};
