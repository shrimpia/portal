import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { Link, useParams } from 'react-router-dom';

import type { DraftStep } from '@/services/emoji-request-draft';
import type { DraftEditorSnapshot, EmojiRequestDraftEditor } from '@/services/emoji-request-draft-editor';
import type { EmojiRequestDraft } from '@/types/emoji-request-draft';

import { AutoCollapse } from '@/components/common/AutoCollapse';
import { LoadingView } from '@/components/common/LoadingView';
import { MfmView } from '@/components/common/MfmView';
import { EmojiRequestFormContainer } from '@/components/domains/emoji-request/EmojiRequestFormContainer';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Stack } from '@/components/ui/Stack';
import { useDraftEditorSnapshot, useEmojiRequestDraft } from '@/hooks/useEmojiRequestDraft';
import { useWithSpinner } from '@/hooks/useWithSpinner';
import { canOpenDraftStep, getDraftStepPath, getResumeStep } from '@/services/emoji-request-draft';

export type DraftStepProps = DraftEditorSnapshot & {
  editor: EmojiRequestDraftEditor;
};

type DraftStepContainerProps = {
  step: DraftStep;
  /** ステップの内容。サーバーの内容で置き換えた時は、作り直される */
  component: React.ComponentType<DraftStepProps>;
};

const NotFoundView: React.FC = () => (
  <Stack align="center" gap={4}>
    <p>下書きが見つかりません（承認または削除された可能性があります）。</p>
    <Button as={Link} to="/emoji-request">絵文字申請のトップへ</Button>
  </Stack>
);

const SubmittedView: React.FC<{ draft: EmojiRequestDraft }> = ({ draft }) => (
  <Stack align="center" gap={4}>
    <p>この下書きは申請済みです。審査の結果をお待ちください。</p>
    <Button as={Link} variant="primary" to={draft.latestRequest ? `/emoji-request/${draft.latestRequest.id}` : '/emoji-request'}>
      申請の内容を見る
    </Button>
  </Stack>
);

const SaveStatus: React.FC<DraftStepProps> = ({ editor, saveStatus }) => (
  <p className="lu-text-center lu-text-dimmed lu-mb-4" role="status">
    {saveStatus === 'saved' && <><i className="bi bi-cloud-check" /> 下書きは保存済みです</>}
    {saveStatus === 'saving' && <><i className="bi bi-cloud-arrow-up" /> 保存中…</>}
    {saveStatus === 'error' && (
      <>
        <span className="text-danger"><i className="bi bi-exclamation-triangle-fill" /> 保存に失敗しました</span>
        <Button size="sm" className="lu-ms-2" onClick={() => editor.flush()}>再試行</Button>
      </>
    )}
  </p>
);

/** 再申請の下書きに表示する、直近の却下の理由 */
const RejectionNotice: React.FC<{ latestRequest: NonNullable<EmojiRequestDraft['latestRequest']> }> = ({ latestRequest }) => (
  <Alert className="lu-mb-4" variant="warning" icon="bi-arrow-counterclockwise" title="却下された申請を再編集しています">
    {latestRequest.staffComment.trim() && (
      <>
        <p>スタッフからのコメント:</p>
        <AutoCollapse>
          <blockquote className="lu-m-0"><MfmView>{latestRequest.staffComment}</MfmView></blockquote>
        </AutoCollapse>
      </>
    )}
    <p><Link to={`/emoji-request/${latestRequest.id}`}>却下された申請の内容を見る</Link></p>
  </Alert>
);

const DraftStepBody: React.FC<DraftStepContainerProps & { editor: EmojiRequestDraftEditor }> = ({ editor, step, component: Component }) => {
  const snapshot = useDraftEditorSnapshot(editor);
  const { draft, formData, conflict, generation } = snapshot;
  const navigate = useNavigate();
  const withSpinner = useWithSpinner();

  const isEditable = !conflict && draft.state !== 'submitted';
  const canOpen = canOpenDraftStep(formData, step);

  // 画面を移る時は、移動を止めずに未保存の内容を送る。競合した内容は保存できないので破棄する
  useEffect(() => () => {
    if (editor.getSnapshot().conflict) {
      editor.discard();
    } else {
      editor.flush();
    }
  }, [editor]);

  useEffect(() => {
    if (isEditable && !canOpen) {
      navigate(getDraftStepPath(draft.id, getResumeStep(formData)), { replace: true });
    }
  }, [canOpen, draft.id, formData, isEditable, navigate]);

  if (conflict === 'notFound') return <NotFoundView />;
  if (conflict === 'submitted' || (!conflict && draft.state === 'submitted')) return <SubmittedView draft={draft} />;

  if (conflict === 'changed') {
    return (
      <Alert variant="warning" icon="bi-exclamation-triangle-fill" title="別の画面で内容が変更されました">
        <p>この画面で入力した内容のうち、保存できていないものは失われます。</p>
        <Button variant="primary" onClick={() => withSpinner(async () => {
          try {
            await editor.resume();
          } catch (e) {
            alert('読み込みに失敗しました。\n\n技術情報: ' + (e instanceof Error ? e.message : e));
          }
        })}>
          最新の内容を読み込んで編集を再開
        </Button>
      </Alert>
    );
  }

  return canOpen ? (
    <>
      {draft.state === 'resubmit' && draft.latestRequest && <RejectionNotice latestRequest={draft.latestRequest} />}
      <SaveStatus {...snapshot} editor={editor} />
      <Component key={`${draft.id}:${generation}`} {...snapshot} editor={editor} />
    </>
  ) : null;
};

/**
 * 下書きを編集する画面の共通部分。読み込み、保存の状態、競合、開けないステップからの移動を扱います。
 */
export const DraftStepContainer: React.FC<DraftStepContainerProps> = ({ step, component }) => {
  const { draftId = '' } = useParams<{ draftId: string }>();
  const { editor, error, isNotFound } = useEmojiRequestDraft(draftId);

  return (
    <EmojiRequestFormContainer step={step} draftId={draftId}>
      {isNotFound ? (
        <NotFoundView />
      ) : editor ? (
        <DraftStepBody key={draftId} editor={editor} step={step} component={component} />
      ) : error ? (
        <Alert variant="danger" icon="bi-exclamation-triangle-fill" title="下書きを読み込めませんでした">
          <p>{error.message}</p>
        </Alert>
      ) : (
        <LoadingView />
      )}
    </EmojiRequestFormContainer>
  );
};
