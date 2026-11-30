import { z } from 'zod';

import { EMOJI_NAME_MAX_LENGTH, EMOJI_NAME_PATTERN } from '../const';

const SHORT_TEXT_MAX_LENGTH = 64;
const LONG_TEXT_MAX_LENGTH = 500;

/** 下書きの確認チェックの項目。画像の差し替えと却下でリセットする */
export const DRAFT_CHECK_KEYS = [
  'isReadableInDark',
  'isNotHiddenInDark',
  'isReadableInLight',
  'isNotHiddenInLight',
  'doesNotContainExcessiveFlashing',
  'agreeToGuideline',
] as const;

/**
 * 下書きの入力内容。自動保存で使うため、型と文字数の上限だけを検証し、未入力を許す。
 */
export const draftFormDataSchema = z.object({
  name: z.string().max(EMOJI_NAME_MAX_LENGTH),
  hasText: z.boolean().nullable(),
  hasAnimation: z.boolean().nullable(),
  fontUsage: z.enum(['handwritten', 'font']).nullable(),
  fontName: z.string().max(SHORT_TEXT_MAX_LENGTH),
  fontSource: z.string().max(SHORT_TEXT_MAX_LENGTH),
  yomigana: z.string().max(SHORT_TEXT_MAX_LENGTH),
  authorInfo: z.string().max(LONG_TEXT_MAX_LENGTH),
  comment: z.string().max(LONG_TEXT_MAX_LENGTH),
  isReadableInDark: z.boolean(),
  isNotHiddenInDark: z.boolean(),
  isReadableInLight: z.boolean(),
  isNotHiddenInLight: z.boolean(),
  doesNotContainExcessiveFlashing: z.boolean(),
  agreeToGuideline: z.boolean(),
}).strict();

export type EmojiRequestDraftFormData = z.infer<typeof draftFormDataSchema>;

/**
 * 申請できる状態かどうかの検証。
 */
export const submittableFormDataSchema = draftFormDataSchema.superRefine((data, ctx) => {
  const addIssue = (path: keyof EmojiRequestDraftFormData) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path] });

  if (!EMOJI_NAME_PATTERN.test(data.name)) addIssue('name');
  if (data.hasText === null) addIssue('hasText');
  if (data.hasAnimation === null) addIssue('hasAnimation');

  if (data.hasText) {
    if (data.fontUsage === null) addIssue('fontUsage');
    if (data.fontUsage === 'font') {
      if (!data.fontName) addIssue('fontName');
      if (!data.fontSource) addIssue('fontSource');
    }
  }

  for (const key of DRAFT_CHECK_KEYS) {
    if (key === 'doesNotContainExcessiveFlashing' && !data.hasAnimation) continue;
    if (!data[key]) addIssue(key);
  }
});

export const createEmptyDraftFormData = (name: string): EmojiRequestDraftFormData => ({
  name,
  hasText: null,
  hasAnimation: null,
  fontUsage: null,
  fontName: '',
  fontSource: '',
  yomigana: '',
  authorInfo: '',
  comment: '',
  isReadableInDark: false,
  isNotHiddenInDark: false,
  isReadableInLight: false,
  isNotHiddenInLight: false,
  doesNotContainExcessiveFlashing: false,
  agreeToGuideline: false,
});

export const resetDraftChecks = (data: EmojiRequestDraftFormData): EmojiRequestDraftFormData => {
  const result = { ...data };
  for (const key of DRAFT_CHECK_KEYS) {
    result[key] = false;
  }
  return result;
};

/**
 * 下書きの入力内容から、申請の comment を組み立てます。
 */
export const buildEmojiRequestComment = (data: EmojiRequestDraftFormData): string => {
  const lines: string[] = [];

  if (data.hasText) {
    if (data.fontUsage === 'handwritten') {
      lines.push('フォント名: 手書き');
    } else {
      lines.push(`フォント名: ${data.fontName}`);
      lines.push(`フォント入手元: ${data.fontSource}`);
    }
    lines.push(`よみがな: ${data.yomigana}`);
  }
  if (data.authorInfo !== '') {
    lines.push(`オリジナルの作者情報: ${data.authorInfo}`);
  }

  return [...lines, '\n' + data.comment].map(line => line + '\n').join('');
};
