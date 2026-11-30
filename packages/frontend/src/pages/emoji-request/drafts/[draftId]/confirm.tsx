import { css } from '@linaria/core';
import { useAtom, useAtomValue } from 'jotai';
import { queryClientAtom } from 'jotai-tanstack-query';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Link } from 'react-router-dom';

import type { DraftStepProps } from '@/components/domains/emoji-request/DraftStepContainer';

import { MfmView } from '@/components/common/MfmView';
import { DraftStepContainer } from '@/components/domains/emoji-request/DraftStepContainer';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { useWithSpinner } from '@/hooks/useWithSpinner';
import { DRAFT_STEP, getDraftStepPath } from '@/services/emoji-request-draft';
import { emojiRequestDraftQueryKey, emojiRequestDraftsQueryKey } from '@/services/emoji-request-draft-editor';
import { tokenAtom } from '@/states/sessions';
import { remainingEmojiRequestLimitAtom } from '@/states/user';

/** バックエンドが、名前の重複で申請を拒否した時のエラーメッセージ */
const DUPLICATED_NAME_ERROR = 'Duplicated emoji name';

const emojiPreviewStyle = css`
  height: 2rem;
`;

const confirmationListStyle = css`
  > dt {
    font-weight: bold;
    margin-top: 1rem;
    margin-bottom: 0.2rem;
    line-height: 2;
    padding-left: 0.5rem;

    &:not(:first-child) {
      border-top: 1px solid var(--border);
      padding-top: 0.2rem;
    }
  }
  > dd {
    padding-left: 1rem;
  }
`;

const commandButtonsStyle = css`
  display: flex;
  justify-content: center;
  gap: 1rem;
  margin-top: 50px;
`;

const ConfirmStep: React.FC<DraftStepProps> = ({ draft, formData, editor }) => {
  const token = useAtomValue(tokenAtom);
  const queryClient = useAtomValue(queryClientAtom);
  const [{ data: limit }] = useAtom(remainingEmojiRequestLimitAtom);
  const [isNameDuplicated, setIsNameDuplicated] = useState(false);

  const withSpinner = useWithSpinner();
  const navigate = useNavigate();

  const submitRequest = () => {
    if (!confirm('本当にこの内容で申請しますか？\n\n申請後は取り消せません。不備がないことを再度ご確認ください。')) return;
    setIsNameDuplicated(false);

    return withSpinner(async () => {
      try {
        await editor.submit();
      } catch (e) {
        console.error(e);
        // 競合した場合は、画面の表示が切り替わる
        if (editor.getSnapshot().conflict) return;
        if (e instanceof Error && e.message === DUPLICATED_NAME_ERROR) {
          setIsNameDuplicated(true);
        } else if (e instanceof Error) {
          alert('申請に失敗しました。\n\n技術情報: ' + e.message);
        }
        return;
      }

      queryClient.invalidateQueries({ queryKey: emojiRequestDraftsQueryKey(token) });
      queryClient.invalidateQueries({ queryKey: ['remainingEmojiRequestLimit'] });
      queryClient.invalidateQueries({ queryKey: ['emojiRequests'] });
      alert('申請しました。');
      navigate('/emoji-request');
      editor.discard();
      queryClient.removeQueries({ queryKey: emojiRequestDraftQueryKey(token, draft.id) });
    });
  };

  const noInput = useMemo(() => <span className="lu-text-dimmed">(入力なし)</span>, []);

  return (
    <>
      <p className="lu-text-center lu-mb-12">登録内容が正しいかどうか、今一度ご確認ください。</p>
      <dl className={confirmationListStyle}>
        <dt>アップロードした画像</dt>
        <dd>
          <img src={draft.imageUrl} alt={formData.name} className={emojiPreviewStyle} />
        </dd>
        <dt>名前</dt>
        <dd>{formData.name}</dd>
        <dt>画像の種別</dt>
        <dd>
          {formData.hasText ? 'テキストを含む、' : ''}{formData.hasAnimation ? 'アニメーション画像' : '静止画'}
        </dd>
        {formData.hasAnimation && (
          <>
            <dt>過度な点滅や激しい動きを含まない</dt>
            <dd>{formData.doesNotContainExcessiveFlashing ? 'はい' : 'いいえ'}</dd>
          </>
        )}
        {formData.hasText && (
          <>
            <dt>テキストの表現</dt>
            <dd>
              {formData.fontUsage === 'handwritten' ? '手書き' : 'フォントを使用'}
            </dd>
            {formData.fontUsage === 'font' && (
              <>
                <dt>フォントの名前</dt>
                <dd>{formData.fontName || noInput}</dd>
                <dt>フォントの入手元</dt>
                <dd>{formData.fontSource || noInput}</dd>
              </>
            )}
            <dt>読み仮名</dt>
            <dd>{formData.yomigana || noInput}</dd>
          </>
        )}
        <dt>作者情報</dt>
        <dd>{formData.authorInfo || noInput}</dd>
        <dt>コメント</dt>
        <dd>
          {formData.comment ? <MfmView>{formData.comment}</MfmView> : noInput}
        </dd>
        <dt>絵文字申請ガイドライン</dt>
        <dd>{formData.agreeToGuideline ? '同意する' : '同意しない'}</dd>
      </dl>

      {isNameDuplicated && (
        <Alert className="lu-mt-6" variant="danger" icon="bi-exclamation-triangle-fill" title="この名前はすでに登録、あるいは申請されています">
          <p><Link to={getDraftStepPath(draft.id, DRAFT_STEP.basic)}>基本情報の画面で名前を変更してください。</Link></p>
        </Alert>
      )}
      {limit === 0 && (
        <Alert className="lu-mt-6" variant="warning" icon="bi-info-circle">
          <p>今月の残り申請可能数がないため、今は申請できません。下書きは保存されているので、枠が空いてから申請できます。</p>
        </Alert>
      )}

      <div className={commandButtonsStyle}>
        <Button onClick={() => navigate(getDraftStepPath(draft.id, DRAFT_STEP.preview))}>
          <i className="bi bi-arrow-left lu-me-2" />
          入力しなおす
        </Button>
        <Button variant="primary" onClick={submitRequest} disabled={limit === 0}>
          <i className="bi bi-check2 lu-me-2" />
          この内容で申請する
        </Button>
      </div>
    </>
  );
};

const DraftConfirmPage = () => <DraftStepContainer step={DRAFT_STEP.confirm} component={ConfirmStep} />;

export default DraftConfirmPage;
