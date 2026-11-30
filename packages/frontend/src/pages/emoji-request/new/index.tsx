import { useAtomValue } from 'jotai';
import { queryClientAtom } from 'jotai-tanstack-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Link } from 'react-router-dom';

import { LoadingView } from '@/components/common/LoadingView';
import { OnlyShrimpiaPlus } from '@/components/common/OnlyShrimpiaPlus';
import { EmojiImageDropzone } from '@/components/domains/emoji-request/EmojiImageDropzone';
import { EmojiRequestFormContainer } from '@/components/domains/emoji-request/EmojiRequestFormContainer';
import { Alert } from '@/components/ui/Alert';
import { useEmojiRequestDrafts } from '@/hooks/useEmojiRequestDrafts';
import { useWithSpinner } from '@/hooks/useWithSpinner';
import { useAPI } from '@/services/api';
import { DRAFT_STEP, getCreateDraftBlockedReason, getDraftStepPath, normalizeEmojiName } from '@/services/emoji-request-draft';
import { emojiRequestDraftsQueryKey } from '@/services/emoji-request-draft-editor';
import { tokenAtom } from '@/states/sessions';

const UploadArea: React.FC = () => {
  const [error, setError] = useState<string | null>(null);
  const token = useAtomValue(tokenAtom);
  const queryClient = useAtomValue(queryClientAtom);
  const { data, error: loadError } = useEmojiRequestDrafts();

  const api = useAPI();
  const withSpinner = useWithSpinner();
  const navigate = useNavigate();

  const createDraft = (file: File) => withSpinner(async () => {
    setError(null);
    try {
      const draft = await api.createEmojiRequestDraft(file, normalizeEmojiName(file.name));
      queryClient.invalidateQueries({ queryKey: emojiRequestDraftsQueryKey(token) });
      // 戻るボタンでアップロード画面に戻らないように、履歴を置き換える
      navigate(getDraftStepPath(draft.id, DRAFT_STEP.preview), { replace: true });
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : `${e}`);
    }
  });

  if (!data) {
    return loadError ? (
      <Alert variant="danger" icon="bi-exclamation-triangle-fill" title="読み込みに失敗しました">
        <p>{loadError.message}</p>
      </Alert>
    ) : <LoadingView />;
  }

  const blockedReason = getCreateDraftBlockedReason(data);
  if (blockedReason) {
    return (
      <>
        {!data.canCreate && <OnlyShrimpiaPlus>カスタム絵文字の追加申請</OnlyShrimpiaPlus>}
        <Alert variant="warning" icon="bi-info-circle">
          <p>{blockedReason}</p>
          <p><Link to="/emoji-request">絵文字申請のトップへ</Link></p>
        </Alert>
      </>
    );
  }

  return (
    <>
      <Alert className="lu-mb-4" variant="info">
        アップロードする前に、<br/><a href="https://docs.shrimpia.network/emoji-guideline" target="_blank" rel="noopener noreferrer">絵文字申請ガイドライン</a>を必ずお読みください！
      </Alert>

      {error && (
        <Alert className="lu-mb-4" variant="danger" icon="bi-exclamation-triangle-fill" title="アップロードに失敗しました">
          <p>{error}</p>
        </Alert>
      )}

      <EmojiImageDropzone onSelect={createDraft}>
        このエリアに画像をドロップするか、<br/>クリック（あるいはタップ）してください
      </EmojiImageDropzone>
      <p className="lu-text-center lu-text-dimmed lu-mt-4">アップロードすると下書きが作られ、入力内容は自動で保存されます。</p>
    </>
  );
};

const EmojiRequestNewPage = () => (
  <EmojiRequestFormContainer step={0}>
    <UploadArea />
  </EmojiRequestFormContainer>
);

export default EmojiRequestNewPage;
