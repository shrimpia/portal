/**
 * Discord に問い合わせたロールの状態のキャッシュ
 *
 * 保存するのは「付与済み」だけです。未付与やサーバー未参加は、ユーザーの操作ですぐに変わるため保存しません。
 * 表示にのみ使い、ロールを操作するかどうかの判断には使わないでください。
 */

import type { PortalEnv } from '../env';
import type { Context } from 'hono';

const CACHE_SECONDS = 60;

/**
 * キャッシュのキーを作ります。Cache API のキーは URL なので、実在しないパスを割り当てます。
 */
const buildKey = (c: Context<PortalEnv>, discordUserId: string) => new URL(
  `/__cache/discord-role/${c.env.DISCORD_GUILD_ID}/${c.env.DISCORD_LINKED_ROLE_ID}/${encodeURIComponent(discordUserId)}`,
  c.req.url,
).href;

export const isRoleGrantedInCache = async (c: Context<PortalEnv>, discordUserId: string) => {
  try {
    return await caches.default.match(buildKey(c, discordUserId)) !== undefined;
  } catch (e) {
    console.error(e);
    return false;
  }
};

export const cacheRoleGranted = async (c: Context<PortalEnv>, discordUserId: string) => {
  try {
    await caches.default.put(buildKey(c, discordUserId), new Response('granted', {
      headers: { 'Cache-Control': `max-age=${CACHE_SECONDS}` },
    }));
  } catch (e) {
    console.error(e);
  }
};

/**
 * キャッシュを削除します。別の拠点のキャッシュは、期限が切れるまで残ります。
 */
export const clearRoleCache = async (c: Context<PortalEnv>, discordUserId: string) => {
  try {
    await caches.default.delete(buildKey(c, discordUserId));
  } catch (e) {
    console.error(e);
  }
};
