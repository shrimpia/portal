import { Hono } from 'hono';
import { z } from 'zod';

import { CATEGORY_NAME_NEW, EMOJI_NAME_MAX_LENGTH, EMOJI_NAME_PATTERN } from '../const';
import { AvatarDecorationRequests, Bucket, DiscordAccounts, EmojiRequests, Hints, SurveyAnswers, Users } from '../db/repository';
import { emperorGuard } from '../middlewares/emperor-guard';
import { hintStaffGuard } from '../middlewares/hint-staff-guard';
import { moeStaffGuard } from '../middlewares/moe-staff-guard';
import { checkDiscordAccounts } from '../services/check-discord-accounts';
import { isDiscordLinkAvailable, unlinkDiscordAccount } from '../services/discord-account';
import { clearRoleCache } from '../services/discord-role-cache';
import { send400, send404, sendAlreadyProcessedError, sendError } from '../services/error';
import { generateEmojiRequestLicense } from '../services/generate-emoji-request-license';
import { isDuplicatedEmojiName } from '../services/is-duplicated-emoji-name';
import { callMisskeyApi } from '../services/misskey-api';
import { postDailyEmojiSummary } from '../services/post-daily-emoji-summary';
import { sendAvatarDecorationRequestApprovedNotification } from '../services/send-avatar-decoration-request-approved-notification';
import { sendAvatarDecorationRequestRejectedNotification } from '../services/send-avatar-decoration-request-rejected-notification';
import { sendEmojiRequestApprovedNotification } from '../services/send-emoji-request-approved-notification';
import { sendEmojiRequestRejectedNotification } from '../services/send-emoji-request-rejected-notification';

import { runUntilSettled } from './helpers/run-until-settled';

import type { PortalEnv } from '../env';

const app = new Hono<PortalEnv>();

/**
 * 絵文字リクエスト一覧を取得する
 */
app.get('/emoji-requests', moeStaffGuard, async (c) => {
  const req = await EmojiRequests.readAllPendings(c.env.DB);
  return c.json(req.map(r => EmojiRequests.toAdminDto(r, c)));
});

/**
 * 絵文字リクエストの詳細を取得する
 */
app.get('/emoji-requests/:id', moeStaffGuard, async (c) => {
  const param = c.req.param('id');
  if (!param) {
    return send400(c, 'id is required');
  }
  const r = await EmojiRequests.readById(c.env.DB, param);
  if (!r) {
    return send404(c);
  }

  return c.json(EmojiRequests.toAdminDto(r, c));
});

/**
 * 絵文字リクエストを承認する
 * name を指定すると、申請時の名前の代わりにその名前で登録する
 */
app.post('/emoji-requests/:id/approve', moeStaffGuard, async (c) => {
  const { tag, name } = await c.req.json();
  if (typeof tag !== 'string') {
    return send400(c, 'invalid param: tag');
  }
  if (name !== undefined && (typeof name !== 'string' || name.length > EMOJI_NAME_MAX_LENGTH || !EMOJI_NAME_PATTERN.test(name))) {
    return send400(c, 'invalid param: name');
  }
  // \s は全角スペースにも一致する
  const tags = [...new Set(tag.split(/\s+/).filter(Boolean))];

  const id = c.req.param('id');
  const emojiRequest = await EmojiRequests.readById(c.env.DB, id);
  if (!emojiRequest) {
    return send400(c, 'invalid param: id');
  }
  if (emojiRequest.status !== 'pending') {
    return sendAlreadyProcessedError(c);
  }

  const registeredName = name ?? emojiRequest.name;
  if (await isDuplicatedEmojiName(registeredName, c.env.KV, c.env.DB, id)) {
    return send400(c, `「${registeredName}」という名前は、すでに登録あるいは申請されています。`);
  }

  const author = await Users.readById(c.env.DB, emojiRequest.user_id);
  if (!author) {
    return sendError(c, 500, 'no such user');
  }

  const file = await Bucket.get(c.env.BUCKET, emojiRequest.image_key);
  if (!file) {
    return sendError(c, 500, 'no such file');
  }

  // Misskey は file より後ろのフィールドを認証に使わないので、i を先に入れる
  const body = new FormData();
  body.append('i', c.env.MISSKEY_ADMIN_TOKEN);
  body.append('file', file);

  try {
    const driveFile = await callMisskeyApi<{id: string}>('drive/files/create', body);

    await callMisskeyApi('admin/emoji/add', {
      i: c.env.MISSKEY_ADMIN_TOKEN,
      fileId: driveFile.id,
      name: registeredName,
      category: CATEGORY_NAME_NEW,
      aliases: tags,
      license: generateEmojiRequestLicense(emojiRequest, author),
    });
  } catch (e) {
    return sendError(c, 500, e instanceof Error ? e.message : `${e}`);
  }

  // ここから先で失敗すると、Misskey に登録済みの絵文字と申請の状態がずれる
  const needsManualFixMessage = 'Misskey には絵文字が登録済みです。申請の状態を確認して手動で対応してください。';
  try {
    if (!await EmojiRequests.approve(c.env.DB, id, c.portalUser!.id, registeredName)) {
      console.error(`Emoji was registered but the request had been already processed: ${id}`);
      return sendError(c, 409, `${needsManualFixMessage}（この申請は処理済みです）`);
    }
  } catch (e) {
    console.error(`Emoji was registered but failed to update the request: ${id}`, e);
    return sendError(c, 500, `${needsManualFixMessage}（${e instanceof Error ? e.message : e}）`);
  }

  // 申請者にMisskey通知を送信。承認は完了しているので、失敗してもエラーにしない
  await sendEmojiRequestApprovedNotification(id, c.env.DB, emojiRequest.name)
    .catch(e => console.error(`Failed to send approved notification: ${id}`, e));

  return c.json({
    ok: true,
  });
});

/**
 * 絵文字リクエストを却下する
 */
app.post('/emoji-requests/:id/reject', moeStaffGuard, async (c) => {
  const { reason } = await c.req.json();
  if (typeof reason !== 'string') {
    return send400(c, 'invalid param: reason');
  }

  const id = c.req.param('id');
  const emojiRequest = await EmojiRequests.readById(c.env.DB, id);
  if (!emojiRequest) {
    return send400(c, 'invalid param: id');
  }
  if (emojiRequest.status !== 'pending') {
    return sendAlreadyProcessedError(c);
  }

  if (!await EmojiRequests.reject(c.env.DB, id, c.portalUser!.id, reason)) {
    return sendAlreadyProcessedError(c);
  }

  // 申請者にMisskey通知を送信。却下は完了しているので、失敗してもエラーにしない
  await sendEmojiRequestRejectedNotification(id, c.env.DB)
    .catch(e => console.error(`Failed to send rejected notification: ${id}`, e));

  return c.json({
    ok: true,
  });
});

app.get('/hints', hintStaffGuard, async (c) => {
  const hints = await Hints.readAll(c.env.DB);
  return c.json(hints);
});

const hintRequestbodySchema = z.object({
  content: z.string().min(1).max(80),
  url: z.string().url().nullable(),
});

// ヒントを新規作成するAPI
app.post('/hints', hintStaffGuard, async (c) => {
  const validation = await hintRequestbodySchema.safeParseAsync(await c.req.json());
  if (!validation.success) {
    return send400(c, validation.error.message);
  }

  const { data } = validation;
  const author = c.portalUser!;
  await Hints.create(c.env.DB, {
    content: data.content,
    url: data.url,
    authorId: author.id,
  });

  return c.json({
    ok: true,
  });
});

// ヒントを削除するAPI
app.delete('/hints/:id', hintStaffGuard, async (c) => {
  const id = c.req.param('id');
  await Hints.delete(c.env.DB, id);
  return c.json({
    ok: true,
  });
});

// ヒントを更新するAPI
app.post('/hints/:id', hintStaffGuard, async (c) => {
  const validation = await hintRequestbodySchema.safeParseAsync(await c.req.json());
  if (!validation.success) {
    return send400(c, validation.error.message);
  }

  const { data } = validation;
  const id = c.req.param('id');
  await Hints.update(c.env.DB, id, {
    content: data.content,
    url: data.url,
  });

  return c.json({
    ok: true,
  });
});

const hintPublicationRequestbodySchema = z.object({
  isPublished: z.boolean(),
});

// ヒントの公開・非公開を切り替えるAPI（皇帝のみ）
app.post('/hints/:id/publication', emperorGuard, async (c) => {
  const validation = await hintPublicationRequestbodySchema.safeParseAsync(await c.req.json());
  if (!validation.success) {
    return send400(c, validation.error.message);
  }

  const isPublished = validation.data.isPublished;
  const id = c.req.param('id');
  const hint = await Hints.readById(c.env.DB, id);
  if (!hint) {
    return send404(c);
  }

  await Hints.update(c.env.DB, id, {
    is_published: isPublished ? 1 : 0,
  } as any);

  return c.json({
    ok: true,
  });
});

app.get('/survey/answers', emperorGuard, async (c) => {
  const answers = await SurveyAnswers.readAll(c.env.DB);
  return c.json(answers);
});

app.post('/survey/answers/:id/staff_comment', emperorGuard, async (c) => {
  const { comment } = await c.req.json();
  if (typeof comment !== 'string') {
    return send400(c, 'invalid param: comment');
  }
  const id = c.req.param('id');
  await SurveyAnswers.updateStaffComment(c.env.DB, id, comment);
  return c.json({
    ok: true,
  });
});

/**
 * アバターデコレーションリクエスト一覧を取得する
 */
app.get('/avatar-decoration-requests', moeStaffGuard, async (c) => {
  const req = await AvatarDecorationRequests.readAllPendings(c.env.DB);
  return c.json(req.map(r => AvatarDecorationRequests.toAdminDto(r, c)));
});

/**
 * アバターデコレーションリクエストの詳細を取得する
 */
app.get('/avatar-decoration-requests/:id', moeStaffGuard, async (c) => {
  const param = c.req.param('id');
  if (!param) {
    return send400(c, 'id is required');
  }
  const r = await AvatarDecorationRequests.readById(c.env.DB, param);
  if (!r) {
    return send404(c);
  }

  return c.json(AvatarDecorationRequests.toAdminDto(r, c));
});

/**
 * アバターデコレーションリクエストを承認する
 */
app.post('/avatar-decoration-requests/:id/approve', moeStaffGuard, async (c) => {
  const id = c.req.param('id');
  const decorationRequest = await AvatarDecorationRequests.readById(c.env.DB, id);
  if (!decorationRequest) {
    return send400(c, 'invalid param: id');
  }
  if (decorationRequest.status !== 'pending') {
    return sendAlreadyProcessedError(c);
  }

  const file = await Bucket.get(c.env.BUCKET, decorationRequest.image_key);
  if (!file) {
    return sendError(c, 500, 'no such file');
  }

  // Misskey は file より後ろのフィールドを認証に使わないので、i を先に入れる
  const body = new FormData();
  body.append('i', c.env.MISSKEY_ADMIN_TOKEN);
  body.append('file', file);

  try {
    const driveFile = await callMisskeyApi<{url: string}>('drive/files/create', body);

    await callMisskeyApi('admin/avatar-decorations/create', {
      i: c.env.MISSKEY_ADMIN_TOKEN,
      url: driveFile.url,
      name: decorationRequest.name,
      description: decorationRequest.description,
    });

    await AvatarDecorationRequests.updateStatus(c.env.DB, id, 'approved');
    await AvatarDecorationRequests.updateProcessor(c.env.DB, id, c.portalUser!.id);
    // 申請者にMisskey通知を送信
    await sendAvatarDecorationRequestApprovedNotification(id, c.env.DB);
  } catch (e) {
    return sendError(c, 500, e instanceof Error ? e.message : `${e}`);
  }

  return c.json({
    ok: true,
  });
});

/**
 * アバターデコレーションリクエストを却下する
 */
app.post('/avatar-decoration-requests/:id/reject', moeStaffGuard, async (c) => {
  const { reason } = await c.req.json();
  if (typeof reason !== 'string') {
    return send400(c, 'invalid param: reason');
  }
  if (reason.length > 500) {
    return send400(c, 'reason is too long (max 500 characters)');
  }

  const id = c.req.param('id');
  const decorationRequest = await AvatarDecorationRequests.readById(c.env.DB, id);
  if (!decorationRequest) {
    return send400(c, 'invalid param: id');
  }
  if (decorationRequest.status !== 'pending') {
    return sendAlreadyProcessedError(c);
  }

  try {
    await AvatarDecorationRequests.updateStatus(c.env.DB, id, 'rejected');
    await AvatarDecorationRequests.updateStaffComment(c.env.DB, id, reason);
    await AvatarDecorationRequests.updateProcessor(c.env.DB, id, c.portalUser!.id);
    // 申請者にMisskey通知を送信
    await sendAvatarDecorationRequestRejectedNotification(id, c.env.DB);
  } catch (e) {
    return sendError(c, 500, e instanceof Error ? e.message : `${e}`);
  }

  return c.json({
    ok: true,
  });
});

/**
 * 全ユーザーの Discord 連携の一覧を取得する
 */
app.get('/discord-accounts', emperorGuard, async (c) => {
  const accounts = await DiscordAccounts.readAll(c.env.DB);
  return c.json(accounts.map(a => ({
    id: a.discord_user_id,
    username: a.discord_username,
    status: a.status,
    portalUserId: a.user_id,
    portalUsername: a.username,
    createdAt: a.created_at,
  })));
});

/**
 * Discord 連携を解除する。completed が false の場合は解除処理中のまま残り、日次チェックで再試行する
 */
app.delete('/discord-accounts/:id', emperorGuard, async (c) => {
  if (!isDiscordLinkAvailable(c.env)) return sendError(c, 503, 'Discord連携は現在利用できません');

  const account = await DiscordAccounts.readByDiscordUserId(c.env.DB, c.req.param('id'));
  if (!account) {
    return send404(c);
  }

  const completed = await runUntilSettled(c, unlinkDiscordAccount(c.env, account));
  await clearRoleCache(c, account.discord_user_id);

  return c.json({ ok: true, completed });
});

app.post('/debug-trigger/daily-emoji-summary', emperorGuard, async (c) => {
  // fire and forget
  try {
    await postDailyEmojiSummary(c.env, Date.now());

    return c.json({
      ok: true,
    });
  } catch(e) {
    console.error(e);
    return c.json({
      ok: false,
    }, 500);
  }
});

/**
 * Discord 連携の日次チェックを、消失したアカウントの数の上限を無視して実行する
 */
app.post('/debug-trigger/discord-account-check', emperorGuard, async (c) => {
  const problems = await checkDiscordAccounts(c.env, { ignoreMissingLimit: true });
  return c.json({ problems });
});

export default app;
