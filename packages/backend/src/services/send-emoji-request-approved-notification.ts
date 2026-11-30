import { URL_EMPIRE } from '../const';
import { EmojiRequests, Users } from '../db/repository';

import { sendMisskeyNotification } from './send-misskey-notification';


/**
 * @param requestedName 申請時の名前。登録名と違う場合は、変更したことを通知に書く
 */
export const sendEmojiRequestApprovedNotification = async (requestId: string, db: D1Database, requestedName: string) => {
  const request = await EmojiRequests.readById(db, requestId);
  // リクエストが存在しない場合は通知を送信しない
  if (!request) return;

  const user = await Users.readById(db, request.user_id);
  // ユーザーが存在しない、またはトークンバージョンが2未満の場合は通知を送信しない
  if (!user || user.misskey_token_version < 2) return;

  const token = user.misskey_token;
  const renameNote = requestedName !== request.name
    ? `申請時の名前 \`:${requestedName}:\` から変更して登録しました。\n\n`
    : '';
  await sendMisskeyNotification(token, '絵文字の申請が承認されました', `\`:${request.name}:\` → :${request.name}:\n\n${renameNote}うまく表示されないようでしたら、[設定画面](${URL_EMPIRE}/settings/emoji)にてキャッシュをクリアしてみてください。`);
};
