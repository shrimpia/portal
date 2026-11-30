import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';

import type { DraftStepProps } from '@/components/domains/emoji-request/DraftStepContainer';
import type { UploadFormSchema } from '@/form-schemas/emoji-request/upload';

import { EmojiNoteView } from '@/components/common/EmojiNoteView';
import { DraftStepContainer } from '@/components/domains/emoji-request/DraftStepContainer';
import { EmojiImageDropzone } from '@/components/domains/emoji-request/EmojiImageDropzone';
import { SubmitButton } from '@/components/domains/emoji-request/SubmitButton';
import { Checkbox } from '@/components/ui/Choice';
import { Grid } from '@/components/ui/Grid';
import { uploadFormSchema } from '@/form-schemas/emoji-request/upload';
import { useSaveAndGoToStep } from '@/hooks/useEmojiRequestDraft';
import { useWithSpinner } from '@/hooks/useWithSpinner';
import { DRAFT_STEP } from '@/services/emoji-request-draft';

const toDraftPatch = (v: Partial<Record<keyof UploadFormSchema, boolean>>) => ({
  isReadableInDark: !!v.isReadableInDark,
  isNotHiddenInDark: !!v.isNotHiddenInDark,
  isReadableInLight: !!v.isReadableInLight,
  isNotHiddenInLight: !!v.isNotHiddenInLight,
});

const PreviewStep: React.FC<DraftStepProps> = ({ draft, formData, editor }) => {
  const withSpinner = useWithSpinner();
  const saveAndGoToStep = useSaveAndGoToStep(editor);

  const { register, handleSubmit, watch, formState: { isValid } } = useForm<UploadFormSchema>({
    resolver: zodResolver(uploadFormSchema),
    mode: 'onChange',
    defaultValues: toDraftPatch(formData) as any,
  });

  useEffect(() => {
    const subscription = watch(values => editor.update(toDraftPatch(values)));
    return () => subscription.unsubscribe();
  }, [editor, watch]);

  const replaceImage = (file: File) => withSpinner(async () => {
    try {
      await editor.replaceImage(file);
    } catch (e) {
      console.error(e);
      // 競合した場合は、画面の表示が切り替わる
      if (!editor.getSnapshot().conflict) {
        alert('画像の差し替えに失敗しました。\n\n技術情報: ' + (e instanceof Error ? e.message : e));
      }
    }
  });

  return (
    <>
      <p className="lu-text-center lu-mb-4">画像を差し替える場合は、下のエリアから選び直してください。確認チェックはすべて外れます。</p>
      <EmojiImageDropzone onSelect={replaceImage}>
        差し替える画像をこのエリアにドロップするか、<br/>クリック（あるいはタップ）してください
      </EmojiImageDropzone>

      <div className="lu-mt-6">
        <p className="lu-text-center lu-my-12">以下のプレビューを見て、表示に問題がないことを確認してください。</p>

        <form onSubmit={handleSubmit((values) => {
          editor.update(toDraftPatch(values));
          return saveAndGoToStep(DRAFT_STEP.basic);
        })}>
          <Grid halves>
            <div>
              <h2>ダークテーマ</h2>
              <EmojiNoteView emojiUrl={draft.imageUrl} theme="dark" />
              <Checkbox {...register('isReadableInDark')}>文字が潰れていない</Checkbox>
              <Checkbox {...register('isNotHiddenInDark')}>画像の一部が隠れていない</Checkbox>
            </div>
            <div>
              <h2>ライトテーマ</h2>
              <EmojiNoteView emojiUrl={draft.imageUrl} theme="light" />
              <Checkbox {...register('isReadableInLight')}>文字が潰れていない</Checkbox>
              <Checkbox {...register('isNotHiddenInLight')}>画像の一部が隠れていない</Checkbox>
            </div>
          </Grid>
          <SubmitButton disabled={!isValid}>次へ進む</SubmitButton>
        </form>
      </div>
    </>
  );
};

const DraftPreviewPage = () => <DraftStepContainer step={DRAFT_STEP.preview} component={PreviewStep} />;

export default DraftPreviewPage;
