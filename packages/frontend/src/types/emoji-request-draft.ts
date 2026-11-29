export interface EmojiRequestDraftFormData {
  name: string;
  hasText: boolean | null;
  hasAnimation: boolean | null;
  fontUsage: 'handwritten' | 'font' | null;
  fontName: string;
  fontSource: string;
  yomigana: string;
  authorInfo: string;
  comment: string;
  isReadableInDark: boolean;
  isNotHiddenInDark: boolean;
  isReadableInLight: boolean;
  isNotHiddenInLight: boolean;
  doesNotContainExcessiveFlashing: boolean;
  agreeToGuideline: boolean;
}

export interface EmojiRequestDraft {
  id: string;
  state: 'unsubmitted' | 'submitted' | 'resubmit';
  imageUrl: string;
  formData: EmojiRequestDraftFormData;
  revision: number;
  createdAt: number;
  updatedAt: number;
  /** この下書きから最後に作った申請 */
  latestRequest: {
    id: string;
    staffComment: string;
  } | null;
}

export interface EmojiRequestDraftList {
  drafts: EmojiRequestDraft[];
  canCreate: boolean;
  /** 同時に持てる未申請の下書きの数 */
  unsubmittedLimit: number;
}
