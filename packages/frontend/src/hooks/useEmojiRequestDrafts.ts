import { useQuery } from '@tanstack/react-query';
import { useAtomValue } from 'jotai';
import { queryClientAtom } from 'jotai-tanstack-query';

import { api } from '@/services/api';
import { emojiRequestDraftsQueryKey } from '@/services/emoji-request-draft-editor';
import { tokenAtom } from '@/states/sessions';

/**
 * 自分の下書き一覧と、作成の可否を取得します。
 */
export const useEmojiRequestDrafts = () => {
  const token = useAtomValue(tokenAtom);
  const queryClient = useAtomValue(queryClientAtom);

  return useQuery({
    queryKey: emojiRequestDraftsQueryKey(token),
    queryFn: () => api(token).getEmojiRequestDrafts(),
    enabled: !!token,
    refetchOnMount: 'always',
    retry: 1,
  }, queryClient);
};
