import type { DiscordAccount, DiscordAccountWithUser } from '../models/discord-account';

/**
 * ポータルアカウントと Discord アカウントの連携を扱うリポジトリです。
 */
export class DiscordAccountRepository {
  async readAll(db: D1Database) {
    return db.prepare(`
      SELECT d.*, u.username FROM discord_accounts d
        INNER JOIN user u ON d.user_id = u.id
        ORDER BY d.created_at DESC, d.discord_user_id
    `)
      .all<DiscordAccountWithUser>()
      .then(e => e.results);
  }

  async readAllByUserId(db: D1Database, userId: string) {
    return db.prepare('SELECT * FROM discord_accounts WHERE user_id = ? ORDER BY created_at, discord_user_id')
      .bind(userId)
      .all<DiscordAccount>()
      .then(e => e.results);
  }

  async readByDiscordUserId(db: D1Database, discordUserId: string) {
    return db.prepare('SELECT * FROM discord_accounts WHERE discord_user_id = ? LIMIT 1')
      .bind(discordUserId)
      .first<DiscordAccount>();
  }

  async readAllByStatus(db: D1Database, status: DiscordAccount['status']) {
    return db.prepare('SELECT * FROM discord_accounts WHERE status = ?')
      .bind(status)
      .all<DiscordAccount>()
      .then(e => e.results);
  }

  /**
   * 連携を追加します。同じ Discord アカウントの解除処理中のレコードがあれば、置き換えます。
   * 解除処理中の連携はロールが残っている可能性があるため、上限の数に含めます。
   * @returns 追加できた場合は true。Discord アカウントが既に連携しているか、連携の数が limit に達している場合は false
   */
  async createWithinLimit(db: D1Database, data: { userId: string, misskeyUserId: string, discordUserId: string, discordUsername: string }, limit: number) {
    const now = Date.now();
    // 置き換える Discord アカウント自身は数えない。両方の文で同じ条件を使い、片方だけが実行されることを防ぐ
    const isWithinLimit = '(SELECT COUNT(*) FROM discord_accounts WHERE user_id = ? AND discord_user_id <> ?) < ?';
    const [, inserted] = await db.batch([
      db.prepare(`DELETE FROM discord_accounts WHERE discord_user_id = ? AND status = 'unlinking' AND ${isWithinLimit}`)
        .bind(data.discordUserId, data.userId, data.discordUserId, limit),
      db.prepare(`
        INSERT INTO discord_accounts (discord_user_id, user_id, misskey_user_id, discord_username, status, created_at, updated_at)
          SELECT ?, ?, ?, ?, 'linked', ?, ?
          WHERE ${isWithinLimit}
          ON CONFLICT DO NOTHING
      `)
        .bind(data.discordUserId, data.userId, data.misskeyUserId, data.discordUsername, now, now, data.userId, data.discordUserId, limit),
    ]);
    return inserted.meta.changes > 0;
  }

  /**
   * 連携を解除処理中にします。別のユーザーの連携に置き換わっていた場合は何もしません。
   */
  async markAsUnlinking(db: D1Database, account: DiscordAccount) {
    await db.prepare('UPDATE discord_accounts SET status = \'unlinking\', updated_at = ? WHERE discord_user_id = ? AND user_id = ? AND status = \'linked\'')
      .bind(Date.now(), account.discord_user_id, account.user_id)
      .run();
  }

  /**
   * 解除処理中のレコードを削除します。処理中に連携し直された場合は削除しません。
   */
  async deleteUnlinking(db: D1Database, account: DiscordAccount) {
    await db.prepare('DELETE FROM discord_accounts WHERE discord_user_id = ? AND user_id = ? AND status = \'unlinking\'')
      .bind(account.discord_user_id, account.user_id)
      .run();
  }
}
