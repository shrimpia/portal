import { useQuery } from '@tanstack/react-query';
import { useAtomValue } from 'jotai';
import { queryClientAtom } from 'jotai-tanstack-query';
import { useEffect, useReducer, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router';

import type { DraftStep } from '@/services/emoji-request-draft';
import type { EmojiRequestDraftEditor } from '@/services/emoji-request-draft-editor';

import { useWithSpinner } from '@/hooks/useWithSpinner';
import { ApiError, api } from '@/services/api';
import { getDraftStepPath } from '@/services/emoji-request-draft';
import { createDraftEditor, emojiRequestDraftQueryKey, findDraftEditor } from '@/services/emoji-request-draft-editor';
import { tokenAtom } from '@/states/sessions';

/**
 * 下書きを取得し、編集用のエディタを用意します。
 */
export const useEmojiRequestDraft = (draftId: string) => {
  const token = useAtomValue(tokenAtom);
  const queryClient = useAtomValue(queryClientAtom);

  // jotai-tanstack-query と同じ QueryClient を使う
  const query = useQuery({
    queryKey: emojiRequestDraftQueryKey(token, draftId),
    queryFn: () => api(token).getEmojiRequestDraft(draftId),
    enabled: !!token,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: (count, e) => !(e instanceof ApiError && e.status === 404) && count < 2,
  }, queryClient);

  // エディタの作成は React が検知できないので、作成後に描画し直す
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  const editor = findDraftEditor(token, draftId);
  const isNotFound = query.error instanceof ApiError && query.error.status === 404;

  useEffect(() => {
    const existing = findDraftEditor(token, draftId);
    // 画面を移る時に、前の画面が競合したエディタを破棄する。描画に使ったエディタが残っていなければ描画し直す
    if (existing !== editor) {
      rerender();
      return;
    }
    if (!query.data) return;
    if (existing) {
      existing.syncFromServer(query.data);
    } else if (query.isFetchedAfterMount && !query.error) {
      // 古いキャッシュから作らないように、画面を開いた後の取得結果を使う
      createDraftEditor(token, queryClient, query.data);
      rerender();
    }
  }, [draftId, editor, query.data, query.error, query.isFetchedAfterMount, queryClient, token]);

  return {
    editor,
    error: query.error,
    isNotFound: isNotFound && !editor?.hasUnsaved(),
  };
};

/**
 * 未保存の内容を送り終えてから、次のステップに移動する関数を返します。保存に失敗した場合は移動しません。
 */
export const useSaveAndGoToStep = (editor: EmojiRequestDraftEditor) => {
  const navigate = useNavigate();
  const withSpinner = useWithSpinner();

  return (step: DraftStep) => withSpinner(async () => {
    if (await editor.flush()) {
      navigate(getDraftStepPath(editor.getSnapshot().draft.id, step));
    } else if (!editor.getSnapshot().conflict) {
      alert('下書きの保存に失敗しました。通信状況を確認して、もう一度お試しください。');
    }
  });
};

export const useDraftEditorSnapshot = (editor: EmojiRequestDraftEditor) => useSyncExternalStore(editor.subscribe, editor.getSnapshot);
