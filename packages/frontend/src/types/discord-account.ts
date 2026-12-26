export interface DiscordAccount {
  /** Discord のユーザーID */
  id: string;
  username: string;
  /** 連携済みか、解除処理中か */
  status: 'linked' | 'unlinking';
  /** ロールの付与状況。unknown は Discord に問い合わせられなかった場合 */
  role: 'granted' | 'missing' | 'not-member' | 'unknown';
}

export interface DiscordAccountList {
  /** 連携機能が利用できるか */
  available: boolean;
  /** 連携できる Discord アカウントの数 */
  limit: number;
  accounts: DiscordAccount[];
}
