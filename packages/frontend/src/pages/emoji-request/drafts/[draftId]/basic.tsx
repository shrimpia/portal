import { zodResolver } from '@hookform/resolvers/zod';
import { useAtom } from 'jotai';
import React, { useCallback, useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';

import type { DraftStepProps } from '@/components/domains/emoji-request/DraftStepContainer';
import type { BasicInputFormSchema } from '@/form-schemas/emoji-request/basic-input';

import { MfmView } from '@/components/common/MfmView';
import { DraftStepContainer } from '@/components/domains/emoji-request/DraftStepContainer';
import { EmojiPreview } from '@/components/domains/emoji-request/EmojiPreview';
import { SubmitButton } from '@/components/domains/emoji-request/SubmitButton';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Choice';
import { Stack } from '@/components/ui/Stack';
import { Textfield } from '@/components/ui/Textfield';
import { basicInputFormSchema } from '@/form-schemas/emoji-request/basic-input';
import { useSaveAndGoToStep } from '@/hooks/useEmojiRequestDraft';
import { useAPI } from '@/services/api';
import { DRAFT_STEP } from '@/services/emoji-request-draft';
import { emojiNameDuplicationCheckStateAtom } from '@/states/emoji-request';

/** 最後に始めた重複確認の番号。古い確認の結果は反映しない */
let latestCheckId = 0;

const toDraftPatch = (v: Partial<BasicInputFormSchema>) => ({
  name: v.name ?? '',
  hasText: !!v.hasText,
  hasAnimation: !!v.hasAnimation,
});

const BasicStep: React.FC<DraftStepProps> = ({ draft, formData, editor }) => {
  const [emojiNameState, setEmojiNameState] = useAtom(emojiNameDuplicationCheckStateAtom);

  const api = useAPI();
  const saveAndGoToStep = useSaveAndGoToStep(editor);

  const emojiNameStateMessage = useMemo(() => {
    switch (emojiNameState) {
      case 'initial':
        return null;
      case 'loading':
        return '検証中…';
      case 'valid':
        return (
          <>
            <i className="bi bi-check-circle-fill" /> <MfmView>:iizo:</MfmView>
          </>
        );
      case 'invalid':
        return (
          <>
            <i className="bi bi-exclamation-triangle-fill" /> この名前はすでに登録、あるいは申請されています。
          </>
        );
    }
  }, [emojiNameState]);

  const { register, handleSubmit, watch, formState: { isValid, errors } } = useForm<BasicInputFormSchema>({
    resolver: zodResolver(basicInputFormSchema),
    mode: 'onChange',
    defaultValues: toDraftPatch({
      name: formData.name,
      hasText: formData.hasText ?? false,
      hasAnimation: formData.hasAnimation ?? false,
    }),
  });

  useEffect(() => {
    const subscription = watch((values, changed) => {
      editor.update(toDraftPatch(values));
      // 名前を書き換えたら、前の名前の確認結果は使わない
      if (changed.name === 'name') {
        latestCheckId++;
        setEmojiNameState('initial');
      }
    });
    return () => subscription.unsubscribe();
  }, [editor, setEmojiNameState, watch]);

  const checkEmojiNameDuplicated = useCallback(async (name: string) => {
    const checkId = ++latestCheckId;
    if (!basicInputFormSchema.shape.name.safeParse(name).success) {
      setEmojiNameState('initial');
      return;
    }
    setEmojiNameState('loading');
    try {
      const isDuplicated = await api.isDuplicatedEmojiName(name);
      if (checkId === latestCheckId) setEmojiNameState(isDuplicated ? 'invalid' : 'valid');
    } catch (e) {
      console.error(e);
      if (checkId === latestCheckId) setEmojiNameState('initial');
    }
  }, [api, setEmojiNameState]);

  const onBlurNameInput = useCallback<React.FocusEventHandler<HTMLInputElement>>((e) => {
    checkEmojiNameDuplicated(e.target.value);
  }, [checkEmojiNameDuplicated]);

  // 未確認の間は送信ボタンが無効なので、Enter でも確認を始められるようにする
  const onKeyDownNameInput = useCallback<React.KeyboardEventHandler<HTMLInputElement>>((e) => {
    if (e.key === 'Enter' && emojiNameState === 'initial') {
      checkEmojiNameDuplicated(e.currentTarget.value);
    }
  }, [checkEmojiNameDuplicated, emojiNameState]);

  // 重複確認の状態は全体で 1 つなので、画面を開くたびに確認し直す
  useEffect(() => {
    checkEmojiNameDuplicated(editor.getSnapshot().formData.name);
  }, [checkEmojiNameDuplicated, editor]);

  return (
    <form onSubmit={handleSubmit((values) => {
      editor.update(toDraftPatch(values));
      return saveAndGoToStep(DRAFT_STEP.detail);
    })}>
      <Stack gap={4}>
        <Stack direction="horizontal" justify="center">
          <EmojiPreview src={draft.imageUrl} />
        </Stack>
        <p className="lu-text-center lu-mb-12">
          アップロードした絵文字について、情報を入力してください。<br/>
          入力内容が正しくない、あるいは不足している場合は却下の対象となります。
        </p>
        <Textfield
          title="名前"
          autoComplete="off"
          placeholder="例: lutica_dadakone"
          maxLength={32}
          {...register('name', { onBlur: onBlurNameInput })}
          onKeyDown={onKeyDownNameInput}
          invalid={errors.name != null || emojiNameState === 'invalid'}
          caption={errors.name ? (
            <>
              <i className="bi bi-exclamation-triangle-fill" /> 1文字以上32文字以内の小文字の英数字とアンダースコア(_)のみが利用できます
            </>
          ) : emojiNameStateMessage}
        />

        <Card>
          <p>アップロードした画像に対し、当てはまる項目をオンにしてください。</p>
          <Stack gap={2}>
            <Checkbox {...register('hasText')}>
              <b>テキストを含む</b>
            </Checkbox>

            <Checkbox {...register('hasAnimation')}>
              <b>アニメーションする</b>
            </Checkbox>
          </Stack>
        </Card>

        <SubmitButton disabled={!isValid || emojiNameState !== 'valid'}>次へ進む</SubmitButton>
      </Stack>
    </form>
  );
};

const DraftBasicPage = () => <DraftStepContainer step={DRAFT_STEP.basic} component={BasicStep} />;

export default DraftBasicPage;
