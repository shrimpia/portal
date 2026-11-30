import { z } from 'zod';

/**
 * 詳細情報の入力フォーム。基本情報の内容によって、必須の項目が変わる。
 * すべての項目のエラーを同時に表示するため、必須の確認は superRefine にまとめる。
 */
export const createDetailInputFormSchema = ({ hasText, hasAnimation }: { hasText: boolean; hasAnimation: boolean }) => z.object({
  authorInfo: z.string().max(500),
  comment: z.string().max(500),
  agreeToGuideline: z.boolean(),
  doesNotContainExcessiveFlashing: z.boolean(),
  fontUsage: z.enum(['handwritten', 'font']).nullable(),
  fontName: z.string().max(64),
  fontSource: z.string().max(64),
  yomigana: z.string().max(64),
}).superRefine((data, ctx) => {
  const addIssue = (path: string, message: string) => ctx.addIssue({
    path: [path],
    code: z.ZodIssueCode.custom,
    message,
  });

  if (!data.agreeToGuideline) {
    addIssue('agreeToGuideline', 'この項目をオンにしないと登録できません！');
  }
  if (hasAnimation && !data.doesNotContainExcessiveFlashing) {
    addIssue('doesNotContainExcessiveFlashing', 'この項目をオンにしないと登録できません！');
  }
  if (!hasText) return;

  if (data.fontUsage === null) {
    addIssue('fontUsage', 'どちらかを選んでください。');
  }
  if (data.fontUsage !== 'font') return;

  if (!data.fontName) {
    addIssue('fontName', 'フォント名は必須です。');
  }
  if (!data.fontSource) {
    addIssue('fontSource', 'フォントの入手元は必須です。');
  }
});
export type DetailInputFormSchema = z.infer<ReturnType<typeof createDetailInputFormSchema>>;
