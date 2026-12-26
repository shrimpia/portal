import { DISCORD_USER_AGENT, URL_DISCORD_API } from '../const';

import type { PortalEnv } from '../env';

type Env = PortalEnv['Bindings'];

export interface DiscordUser {
  id: string;
  username: string;
}

export interface DiscordGuildMember {
  user: DiscordUser;
  /** 付与されているロールの ID */
  roles: string[];
}

/** https://docs.discord.com/developers/topics/opcodes-and-status-codes#json */
const ERROR_UNKNOWN_MEMBER = 10007;
const ERROR_UNKNOWN_USER = 10013;

/** レート制限を受けたときに再試行する回数 */
const MAX_RETRIES = 3;
/** これより長く待つ必要があるレート制限では、再試行しない（秒） */
const MAX_RETRY_AFTER = 10;
/** メンバー一覧の1ページあたりの取得件数（Discord 側の上限） */
const MEMBER_LIST_LIMIT = 1000;

export class DiscordApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: unknown) {
    super(message);
    this.name = 'DiscordApiError';
  }
}

/**
 * Discord API を呼び出します。レート制限を受けた場合は、指定された時間だけ待って再試行します。
 */
const callDiscordApi = async <T>(path: string, init: { method?: string, headers: Record<string, string>, body?: URLSearchParams }): Promise<T> => {
  for (let retries = 0; ; retries++) {
    const res = await fetch(`${URL_DISCORD_API}/${path}`, {
      ...init,
      headers: { ...init.headers, 'User-Agent': DISCORD_USER_AGENT },
    });

    if (res.status === 204) return undefined as T;
    if (res.ok) return await res.json() as T;

    const body = await res.text();
    const retryAfter = Number(res.headers.get('Retry-After') ?? NaN);
    if (res.status === 429 && retries < MAX_RETRIES && retryAfter <= MAX_RETRY_AFTER) {
      await new Promise(resolve => setTimeout(resolve, retryAfter * 1000));
      continue;
    }

    let code: unknown;
    try {
      const json = JSON.parse(body);
      // OAuth2 のエラーは error に、それ以外のエラーは code に種別が入る
      code = json.code ?? json.error;
    } catch {
      // JSON 以外のエラーは種別なしとして扱う
    }
    throw new DiscordApiError(`Failed to call Discord API. ${init.method ?? 'GET'} ${path} Status:${res.status} Response:${body.slice(0, 500)}`, res.status, code);
  }
};

const botHeaders = (env: Env) => ({ Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` });

const isNotMemberError = (e: unknown) =>
  e instanceof DiscordApiError && (e.code === ERROR_UNKNOWN_MEMBER || e.code === ERROR_UNKNOWN_USER);

/**
 * Discord の認可画面の URL を組み立てます。
 */
export const buildDiscordAuthorizeUrl = (env: Env, state: string) => {
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: env.DISCORD_CLIENT_ID,
    scope: 'identify',
    redirect_uri: env.DISCORD_REDIRECT_URI,
    // 別の Discord アカウントでログインしていることに気付けるように、毎回確認画面を出す
    prompt: 'consent',
    state,
  });
  return `https://discord.com/oauth2/authorize?${query}`;
};

/**
 * 認可コードから、認可した Discord ユーザーを取得します。アクセストークンはこの中でのみ使い、保存しません。
 * @returns Discord ユーザー。認可コードが無効な場合は null
 */
export const getDiscordUserByCode = async (env: Env, code: string) => {
  let accessToken: string;
  try {
    const token = await callDiscordApi<{ access_token: string }>('oauth2/token', {
      method: 'POST',
      headers: {},
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: env.DISCORD_REDIRECT_URI,
        client_id: env.DISCORD_CLIENT_ID,
        client_secret: env.DISCORD_CLIENT_SECRET,
      }),
    });
    accessToken = token.access_token;
  } catch (e) {
    if (e instanceof DiscordApiError && e.code === 'invalid_grant') return null;
    throw e;
  }

  return callDiscordApi<DiscordUser>('users/@me', { headers: { Authorization: `Bearer ${accessToken}` } });
};

/**
 * 対象のサーバーのメンバーを取得します。
 * @returns メンバー。サーバーに参加していない場合は null
 */
export const getDiscordGuildMember = async (env: Env, discordUserId: string) => {
  try {
    return await callDiscordApi<DiscordGuildMember>(`guilds/${env.DISCORD_GUILD_ID}/members/${discordUserId}`, { headers: botHeaders(env) });
  } catch (e) {
    if (isNotMemberError(e)) return null;
    throw e;
  }
};

/**
 * 対象のサーバーのメンバーをすべて取得します。Bot の Server Members Intent が必要です。
 */
export const getAllDiscordGuildMembers = async (env: Env) => {
  const members: DiscordGuildMember[] = [];
  let after = '0';
  for (;;) {
    const page = await callDiscordApi<DiscordGuildMember[]>(`guilds/${env.DISCORD_GUILD_ID}/members?limit=${MEMBER_LIST_LIMIT}&after=${after}`, { headers: botHeaders(env) });
    members.push(...page);
    if (page.length < MEMBER_LIST_LIMIT) return members;
    after = page[page.length - 1].user.id;
  }
};

/**
 * 連携済みロールを付け外しします。サーバーに参加していない場合は何もしません。
 */
const changeLinkedRole = async (env: Env, method: 'PUT' | 'DELETE', discordUserId: string, reason: string) => {
  try {
    await callDiscordApi<void>(`guilds/${env.DISCORD_GUILD_ID}/members/${discordUserId}/roles/${env.DISCORD_LINKED_ROLE_ID}`, {
      method,
      headers: { ...botHeaders(env), 'X-Audit-Log-Reason': encodeURIComponent(reason) },
    });
  } catch (e) {
    if (!isNotMemberError(e)) throw e;
  }
};

/**
 * 連携済みロールを付与します。
 */
export const addLinkedRole = (env: Env, discordUserId: string) =>
  changeLinkedRole(env, 'PUT', discordUserId, 'シュリンピアポータルとの連携');

/**
 * 連携済みロールを外します。
 */
export const removeLinkedRole = (env: Env, discordUserId: string) =>
  changeLinkedRole(env, 'DELETE', discordUserId, 'シュリンピアポータルとの連携の解除');
