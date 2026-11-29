/**
 * emoji_request_draft テーブルの型定義。
 */
export interface EmojiRequestDraft {
	id: string;
	user_id: string;
	state: 'unsubmitted' | 'submitted' | 'resubmit';
	image_key: string;
	/** EmojiRequestDraftFormData の JSON */
	form_data: string;
	revision: number;
	created_at: number;
	updated_at: number;
}
