import { DiscordAccounts } from '../db/repository';

import { removeLinkedRole } from './discord-api';

import type { DiscordUser } from './discord-api';
import type { DiscordAccount } from '../db/models/discord-account';
import type { PortalEnv } from '../env';

type Env = PortalEnv['Bindings'];

/**
 * Discord アカウント連携に必要な環境変数が揃っているかどうかを返します。
 */
export const isDiscordLinkAvailable = (env: Env) => [
  env.DISCORD_CLIENT_ID,
  env.DISCORD_CLIENT_SECRET,
  env.DISCORD_BOT_TOKEN,
  env.DISCORD_GUILD_ID,
  env.DISCORD_LINKED_ROLE_ID,
  env.DISCORD_REDIRECT_URI,
].every(Boolean);

/**
 * 解除処理中の連携からロールを外し、レコードを削除します。
 * ロールを外せなかった場合はレコードを残し、次の日次チェックで再試行します。
 * @returns 解除が完了したかどうか
 */
export const completeUnlinking = async (env: Env, account: DiscordAccount) => {
  try {
    await removeLinkedRole(env, account.discord_user_id);
  } catch (e) {
    console.error(e);
    return false;
  }
  await DiscordAccounts.deleteUnlinking(env.DB, account);
  return true;
};

/**
 * 連携を解除します。
 * @returns 解除が完了したかどうか
 */
export const unlinkDiscordAccount = async (env: Env, account: DiscordAccount) => {
  await DiscordAccounts.markAsUnlinking(env.DB, account.user_id);
  return completeUnlinking(env, account);
};

/**
 * ポータルアカウントと Discord アカウントを連携します。ロールの付与は行いません。
 * @returns 成功した場合は linked。それ以外の場合は、連携できなかった理由
 */
export const linkDiscordAccount = async (env: Env, userId: string, misskeyUserId: string, discordUser: DiscordUser) => {
  const own = await DiscordAccounts.readByUserId(env.DB, userId);
  if (own?.status === 'linked') return 'already-linked';

  // 以前の Discord アカウントのロールが残っている場合は、先に外す
  if (own && own.discord_user_id !== discordUser.id && !await completeUnlinking(env, own)) {
    return 'unlinking';
  }

  const created = await DiscordAccounts.create(env.DB, {
    userId,
    misskeyUserId,
    discordUserId: discordUser.id,
    discordUsername: discordUser.username,
  });
  return created ? 'linked' : 'used';
};
