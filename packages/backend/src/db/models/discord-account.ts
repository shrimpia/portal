/**
 * discord_accounts テーブルの型定義。
 */
export interface DiscordAccount {
  /** ポータルのユーザーID。主キー */
  user_id: string;

  /** Misskey のユーザーID */
  misskey_user_id: string;

  /** Discord のユーザーID */
  discord_user_id: string;

  /** 連携した時点の Discord のユーザー名 */
  discord_username: string;

  /** 連携済みか、解除処理中か */
  status: 'linked' | 'unlinking';

  created_at: number;
  updated_at: number;
}
