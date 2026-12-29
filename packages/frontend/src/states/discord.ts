import { atomWithSuspenseQuery } from 'jotai-tanstack-query';

import { api } from '@/services/api';
import { tokenAtom } from '@/states/sessions';

/** Discord の認可を開始したときに発行した state を保存する sessionStorage のキー */
export const DISCORD_AUTH_STATE_STORAGE_KEY = 'discord_auth_state';

/**
 * 連携している Discord アカウントの一覧をクエリするAtom
 */
export const discordAccountsAtom = atomWithSuspenseQuery((get) => ({
  queryKey: ['discordAccounts', get(tokenAtom)],
  queryFn: async ({ queryKey }) => {
    const token = queryKey[1] as string | null;
    if (!token) return null;
    return api(token).getDiscordAccounts();
  },
  staleTime: 60 * 1000,
}));

/**
 * 全ユーザーの Discord 連携をクエリするAtom（管理者用）
 */
export const allDiscordAccountsAtom = atomWithSuspenseQuery((get) => ({
  queryKey: ['allDiscordAccounts', get(tokenAtom)],
  queryFn: async ({ queryKey }) => {
    const token = queryKey[1] as string | null;
    if (!token) return [];
    return api(token).admin.getAllDiscordAccounts();
  },
}));
