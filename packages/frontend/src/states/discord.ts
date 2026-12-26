import { atomWithSuspenseQuery } from 'jotai-tanstack-query';

import { api } from '@/services/api';
import { tokenAtom } from '@/states/sessions';

/** Discord の認可を開始したときに発行した state を保存する sessionStorage のキー */
export const DISCORD_AUTH_STATE_STORAGE_KEY = 'discord_auth_state';

/**
 * Discord アカウント連携の状態をクエリするAtom
 */
export const discordAccountAtom = atomWithSuspenseQuery((get) => ({
  queryKey: ['discordAccount', get(tokenAtom)],
  queryFn: async ({ queryKey }) => {
    const token = queryKey[1] as string | null;
    if (!token) return null;
    return api(token).getDiscordAccount();
  },
}));
