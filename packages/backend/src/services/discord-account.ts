import { DISCORD_ACCOUNT_MAX } from '../const';
import { DiscordAccounts } from '../db/repository';

import { postDiscordAccountProblemsToDiscord } from './discord';
import { addLinkedRole, removeLinkedRole } from './discord-api';

import type { DiscordUser } from './discord-api';
import type { DiscordAccount } from '../db/models/discord-account';
import type { PortalEnv } from '../env';

type Env = PortalEnv['Bindings'];

/** ロールの変更中に連携の状態が変わったときに、やり直す回数の上限 */
const MAX_SYNC_ATTEMPTS = 5;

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

const isLinked = async (env: Env, discordUserId: string) =>
  (await DiscordAccounts.readByDiscordUserId(env.DB, discordUserId))?.status === 'linked';

/**
 * 連携の記録がないままロールが残ったおそれがあれば、運営に通知します。
 * 記録がないと日次チェックの対象にならず、自動では外せないためです。
 */
const reportIfRoleMayRemain = async (env: Env, discordUserId: string) => {
  try {
    if (await DiscordAccounts.readByDiscordUserId(env.DB, discordUserId)) return;
    console.error(`連携していない Discord ユーザーにロールが残っている可能性があります: ${discordUserId}`);
    await postDiscordAccountProblemsToDiscord(env.DISCORD_WEBHOOK_URL, [
      '連携していないユーザーにロールが残っている可能性があります。対象のDiscordユーザーIDをログで確認し、手動で外してください',
    ]);
  } catch (e) {
    console.error(e);
  }
};

/**
 * ロールの有無を、連携の状態に合わせます。
 * 変更中に連携や解除が行われると、古い状態に基づくロールが残ってしまうため、
 * 変更後に状態を読み直し、変わっていればやり直します。ロールの変更は必ずこの関数を通してください。
 * @returns 連携済みで、ロールを付与した場合は true。連携しておらず、ロールを外した場合は false
 */
export const syncLinkedRole = async (env: Env, discordUserId: string) => {
  try {
    let linked = await isLinked(env, discordUserId);
    for (let i = 0; i < MAX_SYNC_ATTEMPTS; i++) {
      await (linked ? addLinkedRole : removeLinkedRole)(env, discordUserId);
      const current = await isLinked(env, discordUserId);
      if (current === linked) return linked;
      linked = current;
    }
    throw new Error('Discord account link has been changed too many times');
  } catch (e) {
    await reportIfRoleMayRemain(env, discordUserId);
    throw e;
  }
};

/**
 * 解除処理中の連携からロールを外し、レコードを削除します。
 * 失敗した場合はレコードを残し、次の日次チェックで再試行します。
 * @returns 解除が完了したかどうか
 */
export const completeUnlinking = async (env: Env, account: DiscordAccount) => {
  try {
    await syncLinkedRole(env, account.discord_user_id);
    await DiscordAccounts.deleteUnlinking(env.DB, account);
    return true;
  } catch (e) {
    console.error(e);
    return false;
  }
};

/**
 * 連携を解除します。
 * @returns 解除が完了したかどうか
 */
export const unlinkDiscordAccount = async (env: Env, account: DiscordAccount) => {
  await DiscordAccounts.markAsUnlinking(env.DB, account);
  return completeUnlinking(env, account);
};

/**
 * ポータルアカウントと Discord アカウントを連携します。ロールの付与は行いません。
 * @returns 成功した場合は linked。それ以外の場合は、連携できなかった理由
 */
export const linkDiscordAccount = async (env: Env, userId: string, misskeyUserId: string, discordUser: DiscordUser) => {
  const created = await DiscordAccounts.createWithinLimit(env.DB, {
    userId,
    misskeyUserId,
    discordUserId: discordUser.id,
    discordUsername: discordUser.username,
  }, DISCORD_ACCOUNT_MAX);
  if (created) return 'linked';

  // 読み直して、追加できなかった理由を判別する
  const existing = await DiscordAccounts.readByDiscordUserId(env.DB, discordUser.id);
  if (existing?.status !== 'linked') return 'limit-exceeded';
  return existing.user_id === userId ? 'already-linked' : 'used';
};
