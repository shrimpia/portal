-- Migration number: 0014 	 2026-12-26T00:00:00.000Z

---- 1つのポータルアカウントに、複数の Discord アカウントを連携できるようにします。
----  主キーと一意制約は後から変更できないため、テーブルを作り直してデータを移します。

CREATE TABLE discord_accounts_new (
	-- Discord のユーザーID。1つの Discord アカウントは、1つのポータルアカウントとだけ連携できる
	discord_user_id TEXT PRIMARY KEY,

	-- ポータルのユーザーID
	--  ロールを外さないまま連携の記録だけが消えることを防ぐため、連携が残っているユーザーは削除できない
	user_id TEXT NOT NULL REFERENCES user(id) ON DELETE RESTRICT,

	-- Misskey のユーザーID。アカウントの消失と凍結の確認に使う
	misskey_user_id TEXT NOT NULL,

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

INSERT INTO discord_accounts_new (discord_user_id, user_id, misskey_user_id, discord_username, status, created_at, updated_at)
	SELECT discord_user_id, user_id, misskey_user_id, discord_username, status, created_at, updated_at FROM discord_accounts;

DROP TABLE discord_accounts;

ALTER TABLE discord_accounts_new RENAME TO discord_accounts;

CREATE INDEX idx_discord_accounts_user_id ON discord_accounts(user_id);
