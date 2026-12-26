import { DiscordAccounts } from '../db/repository';

import { postDiscordAccountProblemsToDiscord } from './discord';
import { completeUnlinking, isDiscordLinkAvailable, syncLinkedRole } from './discord-account';
import { getAllDiscordGuildMembers } from './discord-api';
import { callMisskeyApi } from './misskey-api';

import type { DiscordAccount } from '../db/models/discord-account';
import type { PortalEnv } from '../env';

type Env = PortalEnv['Bindings'];

/** users/show に一度に渡すユーザーの数 */
const USERS_SHOW_LIMIT = 100;

/**
 * 一度に自動解除できる、消失した Misskey アカウントの数の上限。これを超えたら異常とみなす。
 */
const getMissingLimit = (misskeyUserCount: number) => Math.max(5, misskeyUserCount * 0.1);

/**
 * 連携している Misskey アカウントの数を数えます。1人が複数の Discord アカウントを連携していても1と数えます。
 */
const countMisskeyUsers = (accounts: DiscordAccount[]) => new Set(accounts.map(a => a.misskey_user_id)).size;

/**
 * 連携を、Misskey アカウントの状態で分類します。
 * 問い合わせに1回でも失敗した場合は例外を投げます。
 */
const classifyAccounts = async (env: Env, accounts: DiscordAccount[]) => {
  // users/show は重複した ID を受け付けない
  const misskeyUserIds = [...new Set(accounts.map(a => a.misskey_user_id))];
  const usersById = new Map<string, { isSuspended: boolean }>();
  for (let i = 0; i < misskeyUserIds.length; i += USERS_SHOW_LIMIT) {
    // 凍結されたユーザーは、モデレーターのトークンで問い合わせたときだけ結果に含まれる
    const users = await callMisskeyApi<{ id: string, isSuspended: boolean }[]>('users/show', {
      i: env.MISSKEY_ADMIN_TOKEN,
      userIds: misskeyUserIds.slice(i, i + USERS_SHOW_LIMIT),
    });
    if (!Array.isArray(users)) throw new Error('Unexpected response from users/show');
    for (const user of users) usersById.set(user.id, user);
  }

  const valid: DiscordAccount[] = [];
  const suspended: DiscordAccount[] = [];
  const missing: DiscordAccount[] = [];
  for (const account of accounts) {
    const user = usersById.get(account.misskey_user_id);
    if (!user) missing.push(account);
    else if (user.isSuspended) suspended.push(account);
    else valid.push(account);
  }

  return { valid, suspended, missing };
};

const startUnlinking = async (env: Env, accounts: DiscordAccount[], reason: string) => {
  for (const account of accounts) {
    console.info(`Discord 連携を自動解除します。理由: ${reason}, Misskey ユーザーID: ${account.misskey_user_id}`);
    await DiscordAccounts.markAsUnlinking(env.DB, account);
  }
};

/**
 * 解除処理中の連携をすべて処理します。
 * @returns 解除を完了できなかった数
 */
const completeAllUnlinking = async (env: Env) => {
  let failedCount = 0;
  for (const account of await DiscordAccounts.readAllByStatus(env.DB, 'unlinking')) {
    if (!await completeUnlinking(env, account)) failedCount++;
  }
  return failedCount;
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
      await syncLinkedRole(env, discord_user_id);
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
 * @param options.ignoreMissingLimit 消失したアカウントの数が上限を超えていても解除する
 * @returns 起きた問題の一覧
 */
export const checkDiscordAccounts = async (env: Env, options: { ignoreMissingLimit?: boolean } = {}) => {
  if (!isDiscordLinkAvailable(env)) {
    console.info('Discord 連携が設定されていないため、確認しません。');
    return [];
  }

  const problems: string[] = [];

  // 途中で失敗しても残りの処理と通知を続けられるように、段階ごとに例外を捕まえる
  const runStep = async (failureMessage: string, step: () => Promise<void>) => {
    try {
      await step();
    } catch (e) {
      console.error(e);
      problems.push(failureMessage);
    }
  };

  // 有効と確認できた連携だけを、ロールの付与の対象にする
  let accounts: Awaited<ReturnType<typeof classifyAccounts>> = { valid: [], suspended: [], missing: [] };
  let misskeyUserCount = 0;
  await runStep('Misskeyアカウントを確認できなかったため、自動解除を見送りました', async () => {
    const linked = await DiscordAccounts.readAllByStatus(env.DB, 'linked');
    misskeyUserCount = countMisskeyUsers(linked);
    accounts = await classifyAccounts(env, linked);
  });
  const { valid, suspended, missing } = accounts;

  await runStep('自動解除の途中でエラーが起きました（次回に再試行します）', async () => {
    await startUnlinking(env, suspended, '凍結');

    const missingUserCount = countMisskeyUsers(missing);
    if (missingUserCount > getMissingLimit(misskeyUserCount) && !options.ignoreMissingLimit) {
      problems.push(`Misskeyアカウントの消失が${missingUserCount}人（連携中の${misskeyUserCount}人中）と多すぎるため、消失による自動解除を見送りました。異常でなければ、ポータルの管理画面のデバッグページから強制実行してください`);
    } else {
      await startUnlinking(env, missing, '消失');
    }
  });

  await runStep('解除処理中の連携を取得できませんでした（次回に再試行します）', async () => {
    const failedCount = await completeAllUnlinking(env);
    if (failedCount > 0) problems.push(`${failedCount}件の連携解除を完了できませんでした（次回に再試行します）`);
  });

  await runStep('Discordサーバーのメンバー一覧を取得できなかったため、ロールの付与を見送りました', async () => {
    const failedCount = await grantMissingRoles(env, valid);
    if (failedCount > 0) problems.push(`${failedCount}件のロール付与に失敗しました（次回に再試行します）`);
  });

  if (problems.length > 0) {
    await postDiscordAccountProblemsToDiscord(env.DISCORD_WEBHOOK_URL, problems);
  }
  return problems;
};
