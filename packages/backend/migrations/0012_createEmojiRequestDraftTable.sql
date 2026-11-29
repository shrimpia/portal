-- Migration number: 0012 	 2026-11-30T00:00:00.000Z

-- emoji_request_draft テーブルを作成
CREATE TABLE emoji_request_draft (
	-- 下書きID
	id TEXT PRIMARY KEY,

	-- 下書きを作成したユーザーのID
	user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,

	-- 状態
	--  unsubmitted: 未申請
	--  submitted: 申請済み（審査中）
	--  resubmit: 再申請（却下され、再編集できる）
	state TEXT NOT NULL DEFAULT 'unsubmitted',

	-- 絵文字のR2 バケットキー
	image_key TEXT NOT NULL,

	-- 入力内容の JSON
	form_data TEXT NOT NULL,

	-- 内容や状態が更新されるたびに 1 増える
	revision INT NOT NULL DEFAULT 1,

	-- 作成日時（UNIX timestamp）
	created_at INT NOT NULL,

	-- 更新日時（UNIX timestamp）
	updated_at INT NOT NULL
);

CREATE INDEX idx_emoji_request_draft_user_id_state ON emoji_request_draft(user_id, state);

-- 申請の元になった下書きのID。承認で下書きを削除するため、外部キーにはしない
ALTER TABLE emoji_request ADD COLUMN "draft_id" TEXT;

CREATE INDEX idx_emoji_request_draft_id ON emoji_request(draft_id);
