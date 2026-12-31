/**
 * discord_accounts テーブルの型定義。
 */
export interface DiscordAccount {
  /** Discord のユーザーID。主キー */
  discord_user_id: string;

  /** ポータルのユーザーID。1人のユーザーが複数の連携を持つことがある */
  user_id: string;

  /** Misskey のユーザーID */
  misskey_user_id: string;

  /** 連携した時点の Discord のユーザー名 */
  discord_username: string;

  /** 連携済みか、解除処理中か */
  status: 'linked' | 'unlinking';

  created_at: number;
  updated_at: number;
}

export interface DiscordAccountWithUser extends DiscordAccount {
  /** ポータルのユーザー名 */
  username: string;
}
