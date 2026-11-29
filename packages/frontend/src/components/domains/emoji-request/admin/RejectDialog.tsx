import { css } from '@linaria/core';
import React, { useState } from 'react';

import type { EmojiRequest } from '@/types/emoji-request';

import { MfmView } from '@/components/common/MfmView';
import { EmojiPreview } from '@/components/domains/emoji-request/EmojiPreview';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Stack } from '@/components/ui/Stack';
import { Textarea } from '@/components/ui/Textarea';
import { useWithSpinner } from '@/hooks/useWithSpinner';
import { useAPI } from '@/services/api';

export type RejectDialogProps = {
  request: EmojiRequest;
  open: boolean;
  onClose: () => void;
  /** 却下に成功したあとに呼ぶ */
  onRejected: () => Promise<void>;
};

const previewStyle = css`
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  background: var(--panel);
  box-shadow: var(--shadow-inset);
  overflow-wrap: anywhere;
`;

/**
 * 絵文字の申請を却下するダイアログ。却下理由を複数行で入力し、MFMの表示を確認できる。
 */
export const RejectDialog: React.FC<RejectDialogProps> = ({ request, open, onClose, onRejected }) => {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const api = useAPI();
  const withSpinner = useWithSpinner();

  const reject = () => withSpinner(async () => {
    setError(null);
    try {
      await api.admin.rejectEmojiRequest(request.id, reason.trim());
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : `${e}`);
      return;
    }
    onClose();
    await onRejected();
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="絵文字の申請を却下"
      actions={
        <>
          <Button onClick={onClose}>キャンセル</Button>
          <Button variant="danger" onClick={reject}>
            <i className="bi bi-x-lg" /> 却下する
          </Button>
        </>
      }
    >
      <Stack gap={4}>
        <Stack direction="horizontal" justify="center">
          <EmojiPreview src={request.url} />
        </Stack>
        <p className="lu-m-0">:{request.name}: の申請を却下します。</p>
        <Textarea
          title="却下の理由"
          rows={8}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          caption="申請者に通知されます。改行と一部のMFMが利用できます。"
        />
        {reason.trim() && (
          <div>
            <div className="lu-text-dimmed lu-text-small">プレビュー</div>
            <div className={previewStyle}>
              <MfmView>{reason.trim()}</MfmView>
            </div>
          </div>
        )}
        {error && (
          <Alert variant="danger" icon="bi-exclamation-triangle-fill" title="却下に失敗しました" role="alert">
            {error}
          </Alert>
        )}
      </Stack>
    </Dialog>
  );
};
