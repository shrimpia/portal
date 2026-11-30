import { zodResolver } from '@hookform/resolvers/zod';
import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';

import type { DraftStepProps } from '@/components/domains/emoji-request/DraftStepContainer';
import type { DetailInputFormSchema } from '@/form-schemas/emoji-request/detail-input';

import { MfmView } from '@/components/common/MfmView';
import { DraftStepContainer } from '@/components/domains/emoji-request/DraftStepContainer';
import { EmojiPreview } from '@/components/domains/emoji-request/EmojiPreview';
import { SubmitButton } from '@/components/domains/emoji-request/SubmitButton';
import { Card } from '@/components/ui/Card';
import { Checkbox, Radio } from '@/components/ui/Choice';
import { FieldCaption, FieldTitle } from '@/components/ui/Field';
import { Stack } from '@/components/ui/Stack';
import { TabBar } from '@/components/ui/TabBar';
import { Textarea } from '@/components/ui/Textarea';
import { Textfield } from '@/components/ui/Textfield';
import { URL_EMOJI_REQUEST_GUIDELINES } from '@/consts';
import { createDetailInputFormSchema } from '@/form-schemas/emoji-request/detail-input';
import { useSaveAndGoToStep } from '@/hooks/useEmojiRequestDraft';
import { DRAFT_STEP } from '@/services/emoji-request-draft';

const toDraftPatch = (v: Partial<DetailInputFormSchema>): DetailInputFormSchema => ({
  authorInfo: v.authorInfo ?? '',
  comment: v.comment ?? '',
  agreeToGuideline: !!v.agreeToGuideline,
  doesNotContainExcessiveFlashing: !!v.doesNotContainExcessiveFlashing,
  fontUsage: v.fontUsage ?? null,
  fontName: v.fontName ?? '',
  fontSource: v.fontSource ?? '',
  yomigana: v.yomigana ?? '',
});

const DetailStep: React.FC<DraftStepProps> = ({ draft, formData, editor }) => {
  const [commentFormType, setCommentFormType] = React.useState<'editor' | 'preview'>('editor');
  const hasText = formData.hasText ?? false;
  const hasAnimation = formData.hasAnimation ?? false;

  const saveAndGoToStep = useSaveAndGoToStep(editor);

  const { register, handleSubmit, watch, formState: { errors } } = useForm<DetailInputFormSchema>({
    resolver: zodResolver(createDetailInputFormSchema({ hasText, hasAnimation })),
    mode: 'onChange',
    defaultValues: toDraftPatch({ ...formData, fontUsage: formData.fontUsage ?? 'font' }),
  });

  useEffect(() => {
    const subscription = watch(values => editor.update(toDraftPatch(values)));
    return () => subscription.unsubscribe();
  }, [editor, watch]);

  const comment = watch('comment');
  const fontUsage = watch('fontUsage');

  return (
    <form
      noValidate
      onSubmit={handleSubmit((values) => {
        editor.update(toDraftPatch(values));
        return saveAndGoToStep(DRAFT_STEP.confirm);
      })}
    >
      <Stack gap={4}>
        <Stack direction="horizontal" justify="center">
          <EmojiPreview src={draft.imageUrl} />
        </Stack>
        <p className="lu-text-center lu-mb-12">
          最後に、登録中の絵文字 <code>:{formData.name}:</code> の詳細情報を入力してください。<br/>
          入力内容が正しくない、あるいは不足している場合は却下の対象となります。
        </p>

        {hasAnimation && (
          <Card>
            <Card.Title>アニメーション画像についての確認事項</Card.Title>
            <Checkbox
              error={errors.doesNotContainExcessiveFlashing?.message}
              caption={
                <>
                  <a href="https://ja.wikipedia.org/wiki/%E5%85%89%E9%81%8E%E6%95%8F%E6%80%A7%E7%99%BA%E4%BD%9C" target="_blank" rel="noopener noreferrer">
                    光過敏性発作
                  </a>
                  を誘発しないよう考慮されているか、今一度ご確認ください。
                </>
              }
              {...register('doesNotContainExcessiveFlashing')}
            >
              過度な点滅や激しい動きを含まない
            </Checkbox>
          </Card>
        )}

        {hasText && (
          <Card>
            <Card.Title>テキストについての確認事項</Card.Title>
            <Stack gap={4}>
              <div role="radiogroup" aria-label="フォントの使用">
                <Radio value="handwritten" {...register('fontUsage')}>手書きのみ</Radio>
                <Radio value="font" error={errors.fontUsage?.message} {...register('fontUsage')}>フォントを使用している</Radio>
              </div>
              {fontUsage === 'font' && (
                <>
                  <Textfield
                    title="使用しているフォントの名前"
                    placeholder="例: M PLUS Rounded 1c"
                    maxLength={64}
                    invalid={errors.fontName != null}
                    caption={errors.fontName != null ? '必ず入力してください！' : 'MEGAMOJI等のツールを用いて作成した場合は、ツール内における呼称でOKです。'}
                    {...register('fontName')}
                  />
                  <Textfield
                    title="フォントの入手元"
                    placeholder="例: Adobe Fonts"
                    maxLength={64}
                    invalid={errors.fontSource != null}
                    caption={errors.fontSource != null ? '必ず入力してください！' : (
                      <>
                        サブスクリプションの場合は、サービス名を記入してください。<br/>
                        ツール内蔵のフォントを用いた場合は、ツールのURLを入力してください。<br/>
                        フリー、あるいは購入したフォントの場合は、その入手元URLを記入してください。
                      </>
                    )}
                    {...register('fontSource')}
                  />
                </>
              )}
              <Textfield
                title="読み仮名"
                placeholder="例: かいしゃくちがい"
                maxLength={64}
                caption="漢字を含む場合は、こちらに正しい読みを入力してください。タグ付けの参考にします。"
                {...register('yomigana')}
              />
            </Stack>
          </Card>
        )}

        <Textfield
          title="オリジナルの作者情報"
          maxLength={500}
          caption={
            <>
              代理申請の場合、オリジナル作者のノートURLを入力してください。<br/>
              他者の作成したコンテンツの場合、著作元の名前および、アップロードしたコンテンツのライセンス表記のあるURL等を入力してください。
            </>
          }
          {...register('authorInfo')}
        />

        <Card>
          <Stack gap={4}>
            <div>
              <FieldTitle>自由記述欄</FieldTitle>
              <FieldCaption>
                その他、フォームに記入しきれなかった情報や、
                アップロードした画像に何らかの元ネタがある場合など、絵文字の意図が伝わるような追加情報がありましたら、その旨を記入してください。<br/>
                （一部のMFMが利用できます。）
              </FieldCaption>

              <TabBar value={commentFormType} onChange={setCommentFormType} className="lu-ms-2" aria-label="表示の切り替え">
                <TabBar.Tab value="editor">エディタ</TabBar.Tab>
                <TabBar.Tab value="preview">プレビュー</TabBar.Tab>
              </TabBar>
              {commentFormType === 'editor' ? (
                <Textarea
                  rows={6}
                  maxLength={500}
                  invalid={errors.comment != null}
                  caption={errors.comment?.message}
                  {...register('comment')}
                />
              ) : (
                <Card>
                  <MfmView>{comment ?? ''}</MfmView>
                </Card>
              )}
            </div>
          </Stack>
        </Card>

        <Checkbox
          error={errors.agreeToGuideline?.message}
          {...register('agreeToGuideline')}
        >
          この申請が
          <a href={URL_EMOJI_REQUEST_GUIDELINES} target="_blank" rel="noopener noreferrer">
            絵文字申請ガイドライン
          </a>
          に準拠していることを確認しました
        </Checkbox>

        <SubmitButton>入力項目を確認する</SubmitButton>
      </Stack>
    </form>
  );
};

const DraftDetailPage = () => <DraftStepContainer step={DRAFT_STEP.detail} component={DetailStep} />;

export default DraftDetailPage;
