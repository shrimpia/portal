import { DiscordAccounts } from '../db/repository';

import { postDiscordAccountCheckProblemsToDiscord } from './discord';
import { completeUnlinking, isDiscordLinkAvailable } from './discord-account';
import { addLinkedRole, getAllDiscordGuildMembers } from './discord-api';
import { callMisskeyApi } from './misskey-api';

import type { DiscordAccount } from '../db/models/discord-account';
import type { PortalEnv } from '../env';

type Env = PortalEnv['Bindings'];

/** users/show に一度に渡せるユーザーの数（Misskey 側の上限） */
const USERS_SHOW_LIMIT = 100;

/**
 * 一度に自動解除できる数の上限。これを超えたら異常とみなす。
 */
const getAutoUnlinkLimit = (linkedCount: number) => Math.max(5, linkedCount * 0.1);

/**
 * Misskey アカウントが消失または凍結されている連携を探します。
 * 問い合わせに1回でも失敗した場合は例外を投げます。
 */
const findInvalidAccounts = async (env: Env, accounts: DiscordAccount[]) => {
  const invalid: { account: DiscordAccount, reason: '消失' | '凍結' }[] = [];
  for (let i = 0; i < accounts.length; i += USERS_SHOW_LIMIT) {
    const chunk = accounts.slice(i, i + USERS_SHOW_LIMIT);
    // 凍結されたユーザーは、モデレーターのトークンで問い合わせたときだけ結果に含まれる
    const users = await callMisskeyApi<{ id: string, isSuspended: boolean }[]>('users/show', {
      i: env.MISSKEY_ADMIN_TOKEN,
      userIds: chunk.map(a => a.misskey_user_id),
    });
    if (!Array.isArray(users)) throw new Error('Unexpected response from users/show');

    const usersById = new Map(users.map(u => [u.id, u]));
    for (const account of chunk) {
      const user = usersById.get(account.misskey_user_id);
      if (!user) invalid.push({ account, reason: '消失' });
      else if (user.isSuspended) invalid.push({ account, reason: '凍結' });
    }
  }
  return invalid;
};

/**
 * サーバーに参加していてロールが付いていないユーザーに、ロールを付与します。
 * @returns 付与に失敗した数
 */
const grantMissingRoles = async (env: Env, accounts: DiscordAccount[]) => {
  if (accounts.length === 0) return 0;

  const members = await getAllDiscordGuildMembers(env);
  const rolesByUserId = new Map(members.map(m => [m.user.id, m.roles]));

  let failedCount = 0;
  for (const { discord_user_id } of accounts) {
    const roles = rolesByUserId.get(discord_user_id);
    if (!roles || roles.includes(env.DISCORD_LINKED_ROLE_ID)) continue;
    try {
      await addLinkedRole(env, discord_user_id);
    } catch (e) {
      console.error(e);
      failedCount++;
    }
  }
  return failedCount;
};

/**
 * Discord と連携しているアカウントを確認します。
 * Misskey アカウントが消失または凍結されていれば連携を解除し、有効な連携にはロールを付け直します。
 */
export const checkDiscordAccounts = async (env: Env) => {
  if (!isDiscordLinkAvailable(env)) {
    console.info('Discord 連携が設定されていないため、確認しません。');
    return;
  }

  const problems: string[] = [];
  const linked = await DiscordAccounts.readAllByStatus(env.DB, 'linked');

  // 有効と確認できた連携だけを、ロールの付与の対象にする
  let valid: DiscordAccount[] = [];
  try {
    const invalid = await findInvalidAccounts(env, linked);
    const invalidUserIds = new Set(invalid.map(({ account }) => account.user_id));
    valid = linked.filter(a => !invalidUserIds.has(a.user_id));

    if (invalid.length > getAutoUnlinkLimit(linked.length)) {
      problems.push(`自動解除の対象が${invalid.length}件（連携${linked.length}件中）と多すぎるため、自動解除を見送りました`);
    } else {
      for (const { account, reason } of invalid) {
        console.info(`Discord 連携を自動解除します。理由: ${reason}, Misskey ユーザーID: ${account.misskey_user_id}`);
        await DiscordAccounts.markAsUnlinking(env.DB, account.user_id);
      }
    }
  } catch (e) {
    console.error(e);
    problems.push('Misskeyアカウントを確認できなかったため、自動解除を見送りました');
  }

  let failedUnlinkCount = 0;
  for (const account of await DiscordAccounts.readAllByStatus(env.DB, 'unlinking')) {
    if (!await completeUnlinking(env, account)) failedUnlinkCount++;
  }
  if (failedUnlinkCount > 0) {
    problems.push(`${failedUnlinkCount}件の連携解除で、ロールを外せませんでした（次回に再試行します）`);
  }

  try {
    const failedGrantCount = await grantMissingRoles(env, valid);
    if (failedGrantCount > 0) {
      problems.push(`${failedGrantCount}件のロール付与に失敗しました（次回に再試行します）`);
    }
  } catch (e) {
    console.error(e);
    problems.push('Discordサーバーのメンバー一覧を取得できなかったため、ロールの付与を見送りました');
  }

  if (problems.length > 0) {
    await postDiscordAccountCheckProblemsToDiscord(env.DISCORD_WEBHOOK_URL, problems);
  }
};
