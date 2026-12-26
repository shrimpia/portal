import type { DiscordAccount } from '../models/discord-account';

/**
 * ポータルアカウントと Discord アカウントの連携を扱うリポジトリです。
 */
export class DiscordAccountRepository {
  async readByUserId(db: D1Database, userId: string) {
    return db.prepare('SELECT * FROM discord_accounts WHERE user_id = ? LIMIT 1')
      .bind(userId)
      .first<DiscordAccount>();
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
   * @returns 追加できた場合は true。ユーザーか Discord アカウントが既に連携している場合は false
   */
  async create(db: D1Database, data: { userId: string, misskeyUserId: string, discordUserId: string, discordUsername: string }) {
    const now = Date.now();
    const [, inserted] = await db.batch([
      // 続く INSERT が失敗する場合に解除処理中のレコードを失わないよう、自分に別の連携がないときだけ削除する
      db.prepare(`
        DELETE FROM discord_accounts WHERE discord_user_id = ? AND status = 'unlinking'
          AND NOT EXISTS (SELECT 1 FROM discord_accounts WHERE user_id = ? AND discord_user_id <> ?)
      `)
        .bind(data.discordUserId, data.userId, data.discordUserId),
      db.prepare(`
        INSERT INTO discord_accounts (user_id, misskey_user_id, discord_user_id, discord_username, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'linked', ?, ?)
          ON CONFLICT DO NOTHING
      `)
        .bind(data.userId, data.misskeyUserId, data.discordUserId, data.discordUsername, now, now),
    ]);
    return inserted.meta.changes > 0;
  }

  /**
   * 連携を解除処理中にします。
   */
  async markAsUnlinking(db: D1Database, userId: string) {
    await db.prepare('UPDATE discord_accounts SET status = \'unlinking\', updated_at = ? WHERE user_id = ? AND status = \'linked\'')
      .bind(Date.now(), userId)
      .run();
  }

  /**
   * 解除処理中のレコードを削除します。処理中に連携し直された場合は削除しません。
   */
  async deleteUnlinking(db: D1Database, account: DiscordAccount) {
    await db.prepare('DELETE FROM discord_accounts WHERE user_id = ? AND discord_user_id = ? AND status = \'unlinking\'')
      .bind(account.user_id, account.discord_user_id)
      .run();
  }
}
