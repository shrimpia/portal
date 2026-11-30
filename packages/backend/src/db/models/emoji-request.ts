/**
 * emoji_request テーブルの型定義。
 */
export interface EmojiRequest {
	id: string;
	name: string;
	comment: string;
	image_key: string;
	user_id: string;
	created_year: number;
	created_month: number;
	staff_comment: string;
	status: 'pending' | 'approved' | 'rejected';
	created_at: number;
	processed_at: number;
	processer_id: string;
	/** 元になった下書きのID。下書きを使わない申請では null */
	draft_id: string | null;
}
