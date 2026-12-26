/**
 * Discord アカウント連携の API
 */

import { Hono } from 'hono';
import { z } from 'zod';

import { DISCORD_ACCOUNT_MAX } from '../const';
import { DiscordAccounts } from '../db/repository';
import { sessionGuard } from '../middlewares/session-guard';
import { isDiscordLinkAvailable, linkDiscordAccount, syncLinkedRole, unlinkDiscordAccount } from '../services/discord-account';
import { buildDiscordAuthorizeUrl, getDiscordGuildMember, getDiscordUserByCode } from '../services/discord-api';
import { cacheRoleGranted, clearRoleCache, isRoleGrantedInCache } from '../services/discord-role-cache';
import { send400,send404, sendError, sendFailedToGetMisskeyUserError } from '../services/error';
import { getMisskeyUser } from '../services/misskey-api';

import type { DiscordAccount } from '../db/models/discord-account';
import type { PortalEnv } from '../env';
import type { Context, MiddlewareHandler } from 'hono';

const LINK_ERROR_MESSAGES = {
  'already-linked': 'このDiscordアカウントは、既に連携しています。別のアカウントを追加する場合は、Discordの認可画面でアカウントを切り替えてください',
  'used': 'このDiscordアカウントは、別のポータルアカウントと連携しています',
  'limit-exceeded': `連携できるDiscordアカウントは${DISCORD_ACCOUNT_MAX}個までです`,
} as const;

const linkBodySchema = z.object({ code: z.string().min(1).max(512) }).strict();

const app = new Hono<PortalEnv>();

const discordLinkGuard: MiddlewareHandler<PortalEnv> = async (c, next) => {
  if (!isDiscordLinkAvailable(c.env)) return sendError(c, 503, 'Discord連携は現在利用できません');
  await next();
};

/**
 * ロールを変更する処理を、クライアントが切断しても最後まで実行する。途中で止まると、変更後の再確認が抜ける
 */
const runUntilSettled = <T>(c: Context<PortalEnv>, promise: Promise<T>) => {
  c.executionCtx.waitUntil(promise.catch(() => {}));
  return promise;
};

/**
 * ロールの付与状況を取得する。付与済みの場合は、しばらく Discord に問い合わせない
 */
const getRoleState = async (c: Context<PortalEnv>, account: DiscordAccount) => {
  // 解除処理中はロールの状態を表示しない
  if (account.status === 'unlinking') return 'unknown';
  if (await isRoleGrantedInCache(c, account.discord_user_id)) return 'granted';

  try {
    const member = await getDiscordGuildMember(c.env, account.discord_user_id);
    if (!member) return 'not-member';
    if (!member.roles.includes(c.env.DISCORD_LINKED_ROLE_ID)) return 'missing';
    c.executionCtx.waitUntil(cacheRoleGranted(c, account.discord_user_id));
    return 'granted';
  } catch (e) {
    console.error(e);
    return 'unknown';
  }
};

/**
 * 自分の連携を取得する。他人の連携は、存在しないものとして扱う
 */
const readOwnAccount = async (c: Context<PortalEnv>, discordUserId: string) => {
  const account = await DiscordAccounts.readByDiscordUserId(c.env.DB, discordUserId);
  return account?.user_id === c.portalUser!.id ? account : null;
};

/**
 * 連携の一覧を取得する
 */
app.get('/accounts', sessionGuard, async (c) => {
  if (!isDiscordLinkAvailable(c.env)) return c.json({ available: false, limit: 0, accounts: [] });

  const accounts = await DiscordAccounts.readAllByUserId(c.env.DB, c.portalUser!.id);
  return c.json({
    available: true,
    limit: DISCORD_ACCOUNT_MAX,
    accounts: await Promise.all(accounts.map(async (account) => ({
      id: account.discord_user_id,
      username: account.discord_username,
      status: account.status,
      role: await getRoleState(c, account),
    }))),
  });
});

/**
 * Discord の認可画面の URL を発行する。state はフロントエンドが保存し、戻ってきたときに照合する
 */
app.post('/authorize', sessionGuard, discordLinkGuard, (c) => {
  const state = crypto.randomUUID();
  return c.json({ url: buildDiscordAuthorizeUrl(c.env, state), state });
});

/**
 * 認可コードを使って Discord アカウントを連携する
 */
app.post('/link', sessionGuard, discordLinkGuard, async (c) => {
  const body = linkBodySchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) {
    return send400(c, body.error.message);
  }

  // 凍結されたユーザーは取得に失敗するため、ここで弾かれる
  const misskeyUser = await getMisskeyUser(c.portalUser!.misskey_token);
  if (!misskeyUser) {
    return sendFailedToGetMisskeyUserError(c);
  }

  const discordUser = await getDiscordUserByCode(c.env, body.data.code);
  if (!discordUser) {
    return send400(c, 'Discordの認証の有効期限が切れています。もう一度お試しください');
  }

  const result = await linkDiscordAccount(c.env, c.portalUser!.id, misskeyUser.id, discordUser);
  if (result !== 'linked') {
    return sendError(c, 409, LINK_ERROR_MESSAGES[result]);
  }

  // 失敗しても連携は成立している。設定画面か日次チェックで付け直せる
  await runUntilSettled(c, syncLinkedRole(c.env, discordUser.id)).catch(console.error);

  return c.json({ ok: true });
});

/**
 * ロールを付け直す
 */
app.post('/accounts/:id/sync', sessionGuard, discordLinkGuard, async (c) => {
  const account = await readOwnAccount(c, c.req.param('id'));
  if (account?.status !== 'linked') {
    return send404(c);
  }

  if (!await getMisskeyUser(c.portalUser!.misskey_token)) {
    return sendFailedToGetMisskeyUserError(c);
  }

  let isGranted: boolean;
  try {
    isGranted = await runUntilSettled(c, syncLinkedRole(c.env, account.discord_user_id));
  } catch (e) {
    console.error(e);
    return sendError(c, 502, 'ロールを付与できませんでした。時間をおいてもう一度お試しください');
  }

  // 処理中に連携が解除された場合
  if (!isGranted) return send404(c);

  return c.json({ ok: true });
});

/**
 * 連携を解除する。ロールを外せなかった場合は解除処理中のまま残り、日次チェックで再試行する
 */
app.delete('/accounts/:id', sessionGuard, discordLinkGuard, async (c) => {
  const account = await readOwnAccount(c, c.req.param('id'));
  if (!account) {
    return send404(c);
  }

  await runUntilSettled(c, unlinkDiscordAccount(c.env, account));
  await clearRoleCache(c, account.discord_user_id);

  return c.json({ ok: true });
});

export default app;
