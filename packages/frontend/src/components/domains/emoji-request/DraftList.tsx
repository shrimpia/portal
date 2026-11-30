import { useAtomValue } from 'jotai';
import { queryClientAtom } from 'jotai-tanstack-query';
import { Link } from 'react-router-dom';

import type { EmojiRequestDraft, EmojiRequestDraftList } from '@/types/emoji-request-draft';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Image } from '@/components/ui/Image';
import { Stack } from '@/components/ui/Stack';
import { useWithSpinner } from '@/hooks/useWithSpinner';
import { useAPI } from '@/services/api';
import { countUnsubmittedDrafts, getDraftStepPath, getResumeStep } from '@/services/emoji-request-draft';
import { emojiRequestDraftQueryKey, emojiRequestDraftsQueryKey, findDraftEditor } from '@/services/emoji-request-draft-editor';
import { tokenAtom } from '@/states/sessions';

const DraftListItem: React.FC<{ draft: EmojiRequestDraft }> = ({ draft }) => {
  const token = useAtomValue(tokenAtom);
  const queryClient = useAtomValue(queryClientAtom);
  const api = useAPI();
  const withSpinner = useWithSpinner();

  const name = draft.formData.name ? `:${draft.formData.name}:` : '（名前未入力）';

  const deleteDraft = () => {
    if (!confirm(`下書き ${name} を削除しますか？\n\n削除した下書きは元に戻せません。`)) return;

    return withSpinner(async () => {
      try {
        await api.deleteEmojiRequestDraft(draft.id);
        findDraftEditor(token, draft.id)?.discard();
        queryClient.removeQueries({ queryKey: emojiRequestDraftQueryKey(token, draft.id) });
      } catch (e) {
        console.error(e);
        alert('削除に失敗しました。\n\n技術情報: ' + (e instanceof Error ? e.message : e));
      }
      await queryClient.invalidateQueries({ queryKey: emojiRequestDraftsQueryKey(token) });
    });
  };

  return (
    <Card>
      <Stack direction="horizontal" gap={4} align="center" justify="between" wrap>
        <Stack direction="horizontal" gap={4} align="center">
          <Image src={draft.imageUrl} alt={draft.formData.name} backdrop style={{ height: 48 }} />
          <div>
            <b>{name}</b><br/>
            {draft.state === 'resubmit'
              ? <Chip variant="danger"><i className="bi bi-arrow-counterclockwise" /> 再申請</Chip>
              : <Chip variant="dimmed"><i className="bi bi-pencil" /> 未申請</Chip>}
          </div>
        </Stack>
        <Stack direction="horizontal" gap={2}>
          <Button as={Link} variant="primary" size="sm" to={getDraftStepPath(draft.id, getResumeStep(draft.formData))}>
            {draft.state === 'resubmit' ? '再編集' : '続きを入力'}
          </Button>
          <Button size="sm" onClick={deleteDraft}>
            <i className="bi bi-trash" /> 削除
          </Button>
        </Stack>
      </Stack>
    </Card>
  );
};

/**
 * 未申請と再申請の下書きの一覧。対象がない場合は何も表示しません。
 */
export const DraftList: React.FC<{ list: EmojiRequestDraftList }> = ({ list }) => {
  const drafts = list.drafts.filter(d => d.state !== 'submitted');
  if (drafts.length === 0) return null;

  return (
    <section className="lu-mb-6">
      <h2>下書き</h2>
      <p className="lu-text-dimmed">
        未申請: {countUnsubmittedDrafts(list)}{list.canCreate && `/${list.unsubmittedLimit}`}件（再申請の下書きは数に含みません）
      </p>
      <Stack gap={2}>
        {drafts.map(d => <DraftListItem key={d.id} draft={d} />)}
      </Stack>
    </section>
  );
};
