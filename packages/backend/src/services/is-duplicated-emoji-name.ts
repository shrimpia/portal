import { EmojiRequests, KeyValue } from '../db/repository';

/**
 * 絵文字の名前が、Misskey上および、申請中の絵文字とかぶっているかどうかを取得します。
 * @param name 絵文字の名前
 * @param kv
 * @param db
 * @param excludeRequestId 比較対象から外す申請のID。承認時に、その申請自身の名前を重複とみなさないために指定します。
 * @returns
 */
export const isDuplicatedEmojiName = async (name: string, kv: KVNamespace, db: D1Database, excludeRequestId?: string): Promise<boolean> => {
  const emojis = await KeyValue.getEmojis(kv);
  const pendingRequests = await EmojiRequests.readAllPendings(db);

  const sets = new Set([
    ...emojis.map((emoji) => emoji.name),
    ...pendingRequests.filter((request) => request.id !== excludeRequestId).map((request) => request.name),
  ]);

  return sets.has(name);
};
