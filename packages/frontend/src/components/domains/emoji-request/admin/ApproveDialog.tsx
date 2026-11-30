import { css } from '@linaria/core';
import React, { useEffect, useMemo, useState } from 'react';

import type { EmojiRequest } from '@/types/emoji-request';

import { EmojiPreview } from '@/components/domains/emoji-request/EmojiPreview';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Dialog } from '@/components/ui/Dialog';
import { Stack } from '@/components/ui/Stack';
import { Textfield } from '@/components/ui/Textfield';
import { basicInputFormSchema } from '@/form-schemas/emoji-request/basic-input';
import { useWithSpinner } from '@/hooks/useWithSpinner';
import { useAPI } from '@/services/api';

export type ApproveDialogProps = {
  request: EmojiRequest;
  open: boolean;
  onClose: () => void;
  /** 承認に成功したあとに呼ぶ */
  onApproved: () => Promise<void>;
};

type DuplicationCheck = {
  name: string;
  result: 'available' | 'duplicated' | 'failed';
};

const DUPLICATION_CHECK_DELAY_MS = 300;

const tagListStyle = css`
  min-height: 24px;
`;

/** 半角・全角どちらの空白でも区切る（\s は全角スペースにも一致する） */
const splitTags = (input: string) => [...new Set(input.split(/\s+/).filter(Boolean))];

/**
 * 絵文字の申請を承認するダイアログ。タグと、必要なら登録名の上書きを入力する。
 */
export const ApproveDialog: React.FC<ApproveDialogProps> = ({ request, open, onClose, onApproved }) => {
  const [tagInput, setTagInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [check, setCheck] = useState<DuplicationCheck | null>(null);
  const [error, setError] = useState<string | null>(null);

  const api = useAPI();
  const withSpinner = useWithSpinner();

  const tags = useMemo(() => splitTags(tagInput), [tagInput]);
  const overrideName = nameInput.trim();
  const registeredName = overrideName || request.name;
  const isInvalidFormat = overrideName !== '' && !basicInputFormSchema.shape.name.safeParse(overrideName).success;

  // 前の名前の確認結果は使わない
  const checkResult = check?.name === registeredName ? check.result : null;
  // 確認に失敗した場合も承認はできる（サーバー側でも重複を確認する）
  const canSubmit = !isInvalidFormat && (checkResult === 'available' || checkResult === 'failed');

  useEffect(() => {
    setCheck(null);
    if (!open || isInvalidFormat) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      let result: DuplicationCheck['result'];
      try {
        result = await api.isDuplicatedEmojiName(registeredName, request.id) ? 'duplicated' : 'available';
      } catch (e) {
        console.error(e);
        result = 'failed';
      }
      if (!cancelled) setCheck({ name: registeredName, result });
    }, DUPLICATION_CHECK_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [api, open, isInvalidFormat, registeredName, request.id]);

  const nameCaption = () => {
    if (isInvalidFormat) {
      return <><i className="bi bi-exclamation-triangle-fill" /> 32文字以内の小文字の英数字とアンダースコア(_)のみが利用できます</>;
    }
    switch (checkResult) {
      case 'available':
        return <><i className="bi bi-check-circle-fill lu-text-success" /> :{registeredName}: で登録します</>;
      case 'duplicated':
        return <><i className="bi bi-exclamation-triangle-fill" /> :{registeredName}: はすでに登録、あるいは申請されています</>;
      case 'failed':
        return <><i className="bi bi-question-circle-fill" /> 重複を確認できませんでした。承認時にもう一度確認します</>;
      default:
        return '重複を確認中…';
    }
  };

  const approve = () => withSpinner(async () => {
    setError(null);
    try {
      await api.admin.approveEmojiRequest(request.id, tags.join(' '), overrideName || undefined);
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : `${e}`);
      return;
    }
    onClose();
    await onApproved();
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="絵文字の申請を承認"
      actions={
        <>
          <Button onClick={onClose}>キャンセル</Button>
          <Button variant="primary" onClick={approve} disabled={!canSubmit}>
            <i className="bi bi-check2" /> 承認して追加
          </Button>
        </>
      }
    >
      <Stack gap={4}>
        <Stack direction="horizontal" justify="center">
          <EmojiPreview src={request.url} />
        </Stack>
        <p className="lu-m-0">:{request.name}: を承認し、Misskeyに追加します。</p>
        <Stack gap={2}>
          <Textfield
            title="タグ"
            autoComplete="off"
            placeholder="例: えび ebi かわいい"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            caption="スペース（半角・全角どちらでも可）で区切ります"
          />
          <Stack className={tagListStyle} direction="horizontal" wrap gap={2} align="center" aria-live="polite">
            {tags.length > 0
              ? tags.map((tag) => <Chip key={tag}>{tag}</Chip>)
              : <span className="lu-text-dimmed lu-text-small">タグなし</span>}
          </Stack>
        </Stack>
        <Textfield
          title="登録名（変更する場合のみ）"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder={request.name}
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          invalid={isInvalidFormat || checkResult === 'duplicated'}
          caption={nameCaption()}
        />
        {error && (
          <Alert variant="danger" icon="bi-exclamation-triangle-fill" title="承認に失敗しました" role="alert">
            {error}
          </Alert>
        )}
      </Stack>
    </Dialog>
  );
};
