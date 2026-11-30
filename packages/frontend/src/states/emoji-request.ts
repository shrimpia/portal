import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { atomWithInfiniteQuery, atomWithSuspenseQuery } from 'jotai-tanstack-query';

import { api } from '@/services/api';
import { tokenAtom } from '@/states/sessions';

/** 絵文字リクエストのフィルタのAtom */
export const filterAtom = atomWithStorage<'mine' | 'all'>('emojiRequest:filter', 'mine');

/** 現在選択している絵文字リクエストのIDのAtom*/
export const currentRequestIdAtom = atom<string | null>(null);

/** 絵文字名が被っているかどうかの検証状態Atom */
export const emojiNameDuplicationCheckStateAtom = atom<'initial' | 'valid' | 'invalid' | 'loading'>('initial');

/**
 * 絵文字リクエストの一覧をクエリするAtom
 */
export const emojiRequestsAtom = atomWithInfiniteQuery((get) => ({
  queryKey: ['emojiRequests', get(filterAtom), get(tokenAtom)],
  queryFn: async ({ queryKey, pageParam }) => {
    const filter = queryKey[1] as 'mine' | 'all';
    const token = queryKey[2] as string | null;
    if (!token) return [];
    const emojiRequests = await api(token).getAllEmojiRequests(filter, pageParam as number, 10);
    return emojiRequests;
  },
  getNextPageParam: (lastPage, _, lastPageParam) => lastPage.length >= 10 ? lastPageParam as number + 1 : undefined,
  initialPageParam: 1,
}));

/**
 * 管理者ページにおける未処理の絵文字リクエストの一覧をクエリするAtom
 */
export const adminPendingEmojiRequestsAtom = atomWithSuspenseQuery((get) => ({
  queryKey: ['adminPendingEmojiRequests', get(tokenAtom)],
  queryFn: async ({ queryKey }) => {
    const token = queryKey[1] as string | null;
    if (!token) return [];
    const emojiRequests = await api(token).admin.getAllPendingEmojiRequests();
    return emojiRequests;
  },
}));

/**
 * 管理者ページにおける絵文字リクエストの詳細をクエリするAtom
 */
export const adminCurrentEmojiRequestAtom = atomWithSuspenseQuery((get) => ({
  queryKey: ['adminCurrentEmojiRequest', get(tokenAtom), get(currentRequestIdAtom)],
  queryFn: async ({ queryKey }) => {
    const token = queryKey[1] as string | null;
    const id = queryKey[2] as string | null;
    if (!token || !id) return null;
    const req = await api(token).admin.getEmojiRequest(id);
    return req;
  },
}));

/**
 * 公開ページにおける絵文字リクエストの詳細をクエリするAtom（認証不要）
 */
export const publicCurrentEmojiRequestAtom = atomWithSuspenseQuery((get) => ({
  queryKey: ['publicCurrentEmojiRequest', get(currentRequestIdAtom)],
  queryFn: async ({ queryKey }) => {
    const id = queryKey[1] as string | null;
    if (!id) return null;
    const req = await api(null).getEmojiRequest(id);
    return req;
  },
}));

