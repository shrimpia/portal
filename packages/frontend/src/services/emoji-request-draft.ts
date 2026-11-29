import type { EmojiRequestDraftFormData, EmojiRequestDraftList } from '@/types/emoji-request-draft';

import { basicInputFormSchema } from '@/form-schemas/emoji-request/basic-input';
import { createDetailInputFormSchema } from '@/form-schemas/emoji-request/detail-input';
import { uploadFormSchema } from '@/form-schemas/emoji-request/upload';

/** 下書きの画面のステップ。数字はステッパーの順番 */
export const DRAFT_STEP = {
  preview: 0,
  basic: 1,
  detail: 2,
  confirm: 3,
} as const;

export type DraftStep = typeof DRAFT_STEP[keyof typeof DRAFT_STEP];

const stepPaths = ['', '/basic', '/detail', '/confirm'];

export const getDraftStepPath = (draftId: string, step: DraftStep) => `/emoji-request/drafts/${draftId}${stepPaths[step]}`;

export const getWizardPages = (draftId?: string) => ['プレビューの確認', '情報を入力', '詳細情報を入力', '確認'].map((label, i) => ({
  label: !draftId && i === 0 ? 'アップロード' : label,
  route: draftId ? getDraftStepPath(draftId, i as DraftStep) : '/emoji-request/new',
}));

/**
 * ファイル名から、絵文字名の初期値を作ります。
 */
export const normalizeEmojiName = (fileName: string) => fileName
  .replace(/\.[^/.]+$/, '')
  .toLowerCase()
  .replace(/[\s-]/g, '_')
  .replace(/[^a-z0-9_]/g, '')
  .slice(0, 32);

export const countUnsubmittedDrafts = (list: EmojiRequestDraftList) => list.drafts.filter(d => d.state === 'unsubmitted').length;

/**
 * 下書きを新しく作れない場合は、その理由を返します。
 */
export const getCreateDraftBlockedReason = (list: EmojiRequestDraftList) => {
  if (!list.canCreate) return '現在のプランでは、新しい下書きを作成できません。';
  if (countUnsubmittedDrafts(list) >= list.unsubmittedLimit) {
    return `未申請の下書きが上限（${list.unsubmittedLimit}件）に達しています。申請するか削除すると、新しく作成できます。`;
  }
  return null;
};

const isPreviewComplete = (data: EmojiRequestDraftFormData) => uploadFormSchema.safeParse(data).success;

const isSubmittable = (data: EmojiRequestDraftFormData) => {
  const basic = basicInputFormSchema.safeParse(data);
  if (!isPreviewComplete(data) || !basic.success) return false;
  return createDetailInputFormSchema(basic.data).safeParse(data).success;
};

/**
 * 指定したステップの画面を開けるかどうかを判定します。
 */
export const canOpenDraftStep = (data: EmojiRequestDraftFormData, step: DraftStep) => {
  switch (step) {
    case DRAFT_STEP.preview:
      return true;
    case DRAFT_STEP.basic:
      return isPreviewComplete(data);
    case DRAFT_STEP.detail:
      return isPreviewComplete(data) && basicInputFormSchema.safeParse(data).success;
    case DRAFT_STEP.confirm:
      return isSubmittable(data);
  }
};

/**
 * 下書きを開いた時に表示するステップを取得します。
 */
export const getResumeStep = (data: EmojiRequestDraftFormData): DraftStep => {
  if (!isPreviewComplete(data)) return DRAFT_STEP.preview;
  if (isSubmittable(data)) return DRAFT_STEP.confirm;
  // 名前はファイル名から自動で入るため、詳細情報の入力途中でも基本情報から開く
  return DRAFT_STEP.basic;
};
