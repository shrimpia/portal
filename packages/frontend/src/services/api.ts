import { useAtomValue } from 'jotai';
import { useMemo } from 'react';

import type { AvatarDecorationRequest } from '@/types/avatar-decoration-request';
import type { AdminDiscordAccount, DiscordAccountList } from '@/types/discord-account';
import type { Emoji } from '@/types/emoji';
import type { EmojiRequest } from '@/types/emoji-request';
import type { EmojiRequestDraft, EmojiRequestDraftFormData, EmojiRequestDraftList } from '@/types/emoji-request-draft';
import type { EventDraft, EventDto } from '@/types/event';
import type { Hint } from '@/types/hint';
import type { Session } from '@/types/session';

import { URL_PORTAL_BACKEND } from '@/consts';
import { tokenAtom } from '@/states/sessions';
import { MinecraftAccount } from '@/types/minecraft-account';
import { SurveyAnswer, SurveyQuestionType } from '@/types/survey-answer';

/**
 * API がエラーを返した場合の例外。
 */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

const toApiError = async (response: Response) => {
  const data = await response.json().catch(() => null);
  return new ApiError(data?.error ?? response.statusText, response.status);
};

export const $get = async <T>(endpoint: string, args: Record<string, unknown>, token: string | null): Promise<T> => {
  const url = new URL(`${URL_PORTAL_BACKEND}/${endpoint}`);
  Object.keys(args).forEach((key) => url.searchParams.append(key, String(args[key])));
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['X-Shrimpia-Token'] = token;
  }
  const response = await fetch(url.toString(), {
    headers,
  });
  if (!response.ok) {
    throw await toApiError(response);
  }
  return response.json();
};

export const $post = async <T>(endpoint: string, args: FormData | Record<string, unknown>, token: string | null): Promise<T> => {
  const url = new URL(`${URL_PORTAL_BACKEND}/${endpoint}`);
  const headers: HeadersInit = {
  };
  if (!(args instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['X-Shrimpia-Token'] = token;
  }
  const response = await fetch(url.toString(), {
    method: 'POST',
    headers,
    body: args instanceof FormData ? args : JSON.stringify(args),
  });
  if (!response.ok) {
    throw await toApiError(response);
  }
  return response.json();
};

export const $delete = async <T>(endpoint: string, args: FormData | Record<string, unknown>, token: string | null): Promise<T> => {
  const url = new URL(`${URL_PORTAL_BACKEND}/${endpoint}`);
  const headers: HeadersInit = {
  };
  if (!(args instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['X-Shrimpia-Token'] = token;
  }
  const response = await fetch(url.toString(), {
    method: 'DELETE',
    headers,
    body: args instanceof FormData ? args : JSON.stringify(args),
  });
  if (!response.ok) {
    throw await toApiError(response);
  }
  return response.json();
};

export const useAPI = () => {
  const token = useAtomValue(tokenAtom);
  return useMemo(() => api(token), [token]);
};

export const api = (token: string | null) => ({
  testNotification: () => $get<void>('test-notification', {}, token),
  miauth: (sessionId: string) => $post<{ token: string }>('miauth', { sessionId }, token),
  getEmojis: () => $get<Emoji[]>('emojis', {}, token),
  getSession: () => $get<Session>('session', {}, token),
  getRemainingEmojiRequestLimit: () => $get<{ limit: number }>('emoji-requests/remaining', {}, token),
  isDuplicatedEmojiName: (name: string, excludeRequestId?: string) => $get<boolean>(`emojis/is-duplicated/${encodeURIComponent(name)}`, excludeRequestId ? { exclude_request_id: excludeRequestId } : {}, token),
  getEmojiRequestDrafts: () => $get<EmojiRequestDraftList>('emoji-request-drafts', {}, token),
  getEmojiRequestDraft: (id: string) => $get<EmojiRequestDraft>(`emoji-request-drafts/${encodeURIComponent(id)}`, {}, token),
  createEmojiRequestDraft: (image: Blob, name: string) => {
    const formData = new FormData();
    formData.append('image', image);
    formData.append('name', name);
    return $post<EmojiRequestDraft>('emoji-request-drafts', formData, token);
  },
  saveEmojiRequestDraft: (id: string, formData: EmojiRequestDraftFormData, revision: number) => $post<{ revision: number }>(`emoji-request-drafts/${encodeURIComponent(id)}`, { formData, revision }, token),
  replaceEmojiRequestDraftImage: (id: string, image: Blob, revision: number) => {
    const formData = new FormData();
    formData.append('image', image);
    formData.append('revision', String(revision));
    return $post<EmojiRequestDraft>(`emoji-request-drafts/${encodeURIComponent(id)}/image`, formData, token);
  },
  deleteEmojiRequestDraft: (id: string) => $delete<void>(`emoji-request-drafts/${encodeURIComponent(id)}`, {}, token),
  submitEmojiRequestDraft: (id: string, revision: number) => $post<{ id: string }>(`emoji-request-drafts/${encodeURIComponent(id)}/submit`, { revision }, token),
  getAllEmojiRequests: (filter: 'mine' | 'all', page?: number, perPage?: number) => {
    const params: Record<string, unknown> = { filter };
    if (page !== undefined) params.page = page;
    if (perPage !== undefined) params.per_page = perPage;
    return $get<EmojiRequest[]>('emoji-requests', params, token);
  },
  getEmojiRequest: (id: string) => $get<EmojiRequest>(`emoji-requests/${id}`, {}, token),
  getRemainingAvatarDecorationRequestLimit: () => $get<{ limit: number }>('avatar-decoration-requests/remaining', {}, token),
  createAvatarDecorationRequest: (image: Blob, name: string, description: string) => {
    const formData = new FormData();
    formData.append('image', image);
    formData.append('name', name);
    formData.append('description', description);
    return $post<void>('avatar-decoration-requests', formData, token);
  },
  getAllAvatarDecorationRequests: (filter: 'mine' | 'all') => $get<AvatarDecorationRequest[]>('avatar-decoration-requests', { filter }, token),
  getAllEvents: () => $get<EventDto[]>('events', {}, token),
  getEvent: (id: string) => $get<EventDto>(`events/${id}`, {}, token),
  createEvent: (data: EventDraft) => $post<void>('events', data, token),
  deleteEvent: (id: string) => $delete<void>(`events/${id}`, {}, token),
  editEvent: (id: string, data: EventDraft) => $post<void>(`events/${id}`, data, token),
  authMinecraft: (authCode: string) => $post<void>('minecraft/auth', { authCode }, token),
  getMinecraftAccounts: () => $get<MinecraftAccount[]>('minecraft/accounts', {}, token),
  getDiscordAccounts: () => $get<DiscordAccountList>('discord/accounts', {}, token),
  authorizeDiscord: () => $post<{ url: string, state: string }>('discord/authorize', {}, token),
  linkDiscord: (code: string) => $post<void>('discord/link', { code }, token),
  syncDiscordRole: (id: string) => $post<void>(`discord/accounts/${encodeURIComponent(id)}/sync`, {}, token),
  unlinkDiscord: (id: string) => $delete<void>(`discord/accounts/${encodeURIComponent(id)}`, {}, token),
  createSurveyAnswer:(questionType: SurveyQuestionType, body: string, withUserId: boolean) => $post<void>('survey/answers', { questionType, body, withUserId }, token),
  admin: {
    getAllPendingEmojiRequests: () => $get<EmojiRequest[]>('admin/emoji-requests', {}, token),
    getEmojiRequest: (id: string) => $get<EmojiRequest>(`admin/emoji-requests/${id}`, {}, token),
    approveEmojiRequest: (id: string, tag: string, name?: string) => $post<void>(`admin/emoji-requests/${id}/approve`, { tag, name }, token),
    rejectEmojiRequest: (id: string, reason: string) => $post<void>(`admin/emoji-requests/${id}/reject`, { reason }, token),
    getAllHints: () => $get<Hint[]>('admin/hints', {}, token),
    createHint: (content: string, url: string | null) => $post<void>('admin/hints', { content, url }, token),
    deleteHint: (id: string) => $delete<void>(`admin/hints/${id}`, {}, token),
    editHint: (id: string, content: string, url: string | null) => $post<void>(`admin/hints/${id}`, { content, url }, token),
    changeHintVisibility: (id: string, isPublished: boolean) => $post<void>(`admin/hints/${id}/publication`, { isPublished }, token),
    getAllSurveyAnswers: () => $get<SurveyAnswer[]>('admin/survey/answers', {}, token),
    addStaffCommentToSurveyAnswer: (id: string, comment: string) => $post<void>(`admin/survey/answers/${id}/staff_comment`, { comment }, token),
    getAllPendingAvatarDecorationRequests: () => $get<AvatarDecorationRequest[]>('admin/avatar-decoration-requests', {}, token),
    getAvatarDecorationRequest: (id: string) => $get<AvatarDecorationRequest>(`admin/avatar-decoration-requests/${id}`, {}, token),
    approveAvatarDecorationRequest: (id: string) => $post<void>(`admin/avatar-decoration-requests/${id}/approve`, {}, token),
    rejectAvatarDecorationRequest: (id: string, reason: string) => $post<void>(`admin/avatar-decoration-requests/${id}/reject`, { reason }, token),
    getAllDiscordAccounts: () => $get<AdminDiscordAccount[]>('admin/discord-accounts', {}, token),
    unlinkDiscordAccount: (id: string) => $delete<{ completed: boolean }>(`admin/discord-accounts/${encodeURIComponent(id)}`, {}, token),
    debugTriggerDailyEmojiSummary: () => $post<void>('admin/debug-trigger/daily-emoji-summary', {}, token),
    debugTriggerDiscordAccountCheck: () => $post<{ problems: string[] }>('admin/debug-trigger/discord-account-check', {}, token),
  },
});
