-- Migration number: 0013 	 2026-12-26T00:00:00.000Z

-- discord_accounts テーブルを作成
CREATE TABLE discord_accounts (
	-- ポータルのユーザーID
	--  ロールを外さないまま連携の記録だけが消えることを防ぐため、連携が残っているユーザーは削除できない
	user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE RESTRICT,

	-- Misskey のユーザーID。アカウントの消失と凍結の確認に使う
	misskey_user_id TEXT NOT NULL UNIQUE,

	-- Discord のユーザーID
	discord_user_id TEXT NOT NULL UNIQUE,

	-- 連携した時点の Discord のユーザー名
	discord_username TEXT NOT NULL,

	-- 状態
	--  linked: 連携済み
	--  unlinking: 解除処理中（ロールを外せたらレコードを削除する）
	status TEXT NOT NULL DEFAULT 'linked',

	-- 作成日時（UNIX timestamp）
	created_at INT NOT NULL,

	-- 更新日時（UNIX timestamp）
	updated_at INT NOT NULL
);
