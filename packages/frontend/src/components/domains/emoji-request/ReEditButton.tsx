import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/Button';
import { useEmojiRequestDrafts } from '@/hooks/useEmojiRequestDrafts';
import { getDraftStepPath, getResumeStep } from '@/services/emoji-request-draft';

/**
 * 却下された申請を再編集するボタン。
 * 自分の再申請の下書きがあり、その下書きの最新の申請が指定した申請の場合だけ表示します。
 */
export const ReEditButton: React.FC<{ requestId: string }> = ({ requestId }) => {
  const { data } = useEmojiRequestDrafts();
  const draft = data?.drafts.find(d => d.state === 'resubmit' && d.latestRequest?.id === requestId);
  if (!draft) return null;

  return (
    <Button as={Link} variant="primary" to={getDraftStepPath(draft.id, getResumeStep(draft.formData))}>
      <i className="bi bi-pencil lu-me-2" />
      再編集
    </Button>
  );
};
