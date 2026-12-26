export const URL_EMPIRE = 'https://mk.shrimpia.network';
export const PORTAL_FRONTEND_URL = 'https://portal.shrimpia.network';
export const URL_BUCKET = 'https://images.portal.shrimpia.network';
/**
 * 外向きの fetch に付ける User-Agent。
 * Workers の fetch は User-Agent を自動で付けず、付けないと Cloudflare にブロックされることがある。
 */
export const USER_AGENT = 'shrimpia-portal-backend/1.0 (https://portal-api.shrimpia.network)';
export const URL_DISCORD_API = 'https://discord.com/api/v10';
/**
 * Discord API に付ける User-Agent。Discord が指定する書式に従う必要がある。
 */
export const DISCORD_USER_AGENT = 'DiscordBot (https://portal-api.shrimpia.network, 1.0)';
/**
 * 1つのポータルアカウントに連携できる Discord アカウントの数。
 */
export const DISCORD_ACCOUNT_MAX = 5;
export const MENTION_MINISTRY_OF_EMOJIS = '<@&1085176103150305320>';
export const CATEGORY_NAME_NEW = '00: NEW!';
export const EMOJI_NAME_PATTERN = /^[a-z0-9_]+$/;
export const EMOJI_NAME_MAX_LENGTH = 32;
export const CURRENT_MISSKEY_TOKEN_VERSION = 2;

/**
 * Shrimpia+のロール ID。
 */
export const SHRIMPIA_PLUS_ROLE_ID = {
  lite: '9grhphq4s3',
  normal: '9grhhcyul1',
  pro: '9grhl4hsnn',
} as const;

// TODO: 設定可能にする
export const EMOJI_REQUEST_MAX = {
  'not-member': 0,
  lite: 1,
  normal: 3,
  pro: 10,
} as const;

/**
 * 同時に持てる未申請の下書きの数。
 */
export const UNSUBMITTED_DRAFT_MAX = {
  lite: 1,
  default: 3,
} as const;

export const AVATAR_DECORATION_REQUEST_MAX = {
  lite: 0,
  normal: 2,
  pro: 6,
} as const;

export const HINT_EDITOR_ROLE_ID = '9wyy6b6oiu';

export const SHRIMPIAN_ROLE_ID = '9cuoryxcup';

export const SUPER_SHRIMPIAN_ROLE_ID = '9cuopghgu3';
