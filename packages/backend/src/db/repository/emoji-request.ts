
import { DRAFT_CHECK_KEYS } from '../../services/emoji-request-draft-form';

import type { EmojiRequest } from '../models/emoji-request';
import type { User } from '../models/user';
import type { Context } from 'hono';

type EmojiRequestWithUserName = EmojiRequest & Pick<User, 'username'> & {
	processer_name: string | null;
};

export class EmojiRequestRepository {
  /**
   * 絵文字リクエストを追加します。
   * 同月の申請数（却下を除く）が quota 以上の場合は追加しません。判定と追加は 1 文で行うため、同時リクエストでも上限を超えません。
   * @returns 追加したレコードのID。上限に達していた場合は null
   */
  async createWithinQuota(db: D1Database, data: {name: string, comment: string, imageKey: string, userId: string, createdAt: Date}, quota: number) {
    const id = crypto.randomUUID();
    const year = data.createdAt.getFullYear();
    const month = data.createdAt.getMonth() + 1;
    const { meta } = await db.prepare(`
      INSERT INTO emoji_request (id, name, comment, image_key, user_id, created_year, created_month, created_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?
        WHERE (
          SELECT COUNT(*) FROM emoji_request
            WHERE user_id = ? AND created_year = ? AND created_month = ? AND status <> 'rejected'
        ) < ?
    `)
      .bind(id, data.name, data.comment, data.imageKey, data.userId, year, month, data.createdAt.getTime(), data.userId, year, month, quota)
      .run();
    return meta.changes > 0 ? id : null;
  }

  /**
   * 下書きから申請を作成し、下書きを申請済みにします。
   * 下書きの所有者・revision・状態、月間の申請枠、同名の審査中の申請がないことを、すべて INSERT の条件にします。
   * @returns 作成した申請のID。条件を満たさなかった場合は null
   */
  async createFromDraft(db: D1Database, data: {draftId: string, userId: string, revision: number, name: string, comment: string, createdAt: Date}, quota: number) {
    const id = crypto.randomUUID();
    const now = data.createdAt.getTime();
    const year = data.createdAt.getUTCFullYear();
    const month = data.createdAt.getUTCMonth() + 1;

    const [inserted] = await db.batch([
      db.prepare(`
        INSERT INTO emoji_request (id, name, comment, image_key, user_id, created_year, created_month, created_at, draft_id)
          SELECT ?, ?, ?, d.image_key, d.user_id, ?, ?, ?, d.id FROM emoji_request_draft d
          WHERE d.id = ? AND d.user_id = ? AND d.revision = ? AND d.state IN ('unsubmitted', 'resubmit')
            AND (
              SELECT COUNT(*) FROM emoji_request
                WHERE user_id = ? AND created_year = ? AND created_month = ? AND status <> 'rejected'
            ) < ?
            AND NOT EXISTS (SELECT 1 FROM emoji_request WHERE name = ? AND status = 'pending')
      `)
        .bind(id, data.name, data.comment, year, month, now, data.draftId, data.userId, data.revision, data.userId, year, month, quota, data.name),
      // batch の中では直前の変更件数を参照できないため、申請が作られたことを条件にする
      db.prepare(`
        UPDATE emoji_request_draft SET state = 'submitted', revision = revision + 1, updated_at = ?
          WHERE id = ? AND EXISTS (SELECT 1 FROM emoji_request WHERE id = ?)
      `)
        .bind(now, data.draftId, id),
    ]);

    return inserted.meta.changes > 0 ? id : null;
  }

  /**
   * 審査中の申請を承認済みにし、元の下書きを削除します。
   * 下書きの条件に「申請が審査中」を含めるため、下書きの削除を先に実行します。
   * @param name 登録した絵文字の名前。申請時の名前から変更した場合は、申請の名前も書き換えます。
   * @returns 申請を更新できた場合は true。処理済みだった場合は false
   */
  async approve(db: D1Database, id: string, processerId: string, name: string) {
    const [, updated] = await db.batch([
      db.prepare(`
        DELETE FROM emoji_request_draft
          WHERE state = 'submitted' AND id = (SELECT draft_id FROM emoji_request WHERE id = ? AND status = 'pending')
      `)
        .bind(id),
      db.prepare(`
        UPDATE emoji_request SET status = 'approved', name = ?, processer_id = ?, processed_at = ?
          WHERE id = ? AND status = 'pending'
      `)
        .bind(name, processerId, Date.now(), id),
    ]);

    return updated.meta.changes > 0;
  }

  /**
   * 審査中の申請を却下し、元の下書きを再申請の状態に戻します。確認チェックはリセットします。
   * 下書きの条件に「申請が審査中」を含めるため、下書きの更新を先に実行します。
   * @returns 申請を更新できた場合は true。処理済みだった場合は false
   */
  async reject(db: D1Database, id: string, processerId: string, staffComment: string) {
    const now = Date.now();
    const resetChecks = DRAFT_CHECK_KEYS.map(key => `'$.${key}', json('false')`).join(', ');

    const [, updated] = await db.batch([
      db.prepare(`
        UPDATE emoji_request_draft SET state = 'resubmit', form_data = json_set(form_data, ${resetChecks}), revision = revision + 1, updated_at = ?
          WHERE state = 'submitted' AND id = (SELECT draft_id FROM emoji_request WHERE id = ? AND status = 'pending')
      `)
        .bind(now, id),
      db.prepare(`
        UPDATE emoji_request SET status = 'rejected', staff_comment = ?, processer_id = ?, processed_at = ?
          WHERE id = ? AND status = 'pending'
      `)
        .bind(staffComment, processerId, now, id),
    ]);

    return updated.meta.changes > 0;
  }

  async existsByImageKey(db: D1Database, imageKey: string) {
    const row = await db.prepare('SELECT 1 FROM emoji_request WHERE image_key = ? LIMIT 1')
      .bind(imageKey)
      .first();
    return row !== null;
  }

  async readById(db: D1Database, id: string) {
    return db.prepare(`
			SELECT e.*, u1.username, u2.username as processer_name FROM emoji_request e
				LEFT JOIN user u1 on e.user_id = u1.id
				LEFT JOIN user u2 on e.processer_id = u2.id
				WHERE e.id = ? LIMIT 1
		`)
      .bind(id)
      .first<EmojiRequestWithUserName>();
  }

  async readAll(db: D1Database) {
    return db.prepare(`
			SELECT e.*, u1.username, u2.username as processer_name FROM emoji_request e
				LEFT JOIN user u1 on e.user_id = u1.id
				LEFT JOIN user u2 on e.processer_id = u2.id
				ORDER BY e.created_at DESC NULLS LAST
		`)
      .all<EmojiRequestWithUserName>()
      .then(e => e.results);
  }

  async readAllByUserId(db: D1Database, userId: string) {
    return db.prepare(`
			SELECT e.*, u1.username, u2.username as processer_name FROM emoji_request e
				LEFT JOIN user u1 on e.user_id = u1.id
				LEFT JOIN user u2 on e.processer_id = u2.id
				WHERE e.user_id = ? ORDER BY e.created_at DESC NULLS LAST
		`)
      .bind(userId)
      .all<EmojiRequestWithUserName>()
      .then(e => e.results);
  }

  async readAllByUserIdWithPagination(db: D1Database, userId: string, page: number, perPage: number) {
    const offset = (page - 1) * perPage;
    return db.prepare(`
   SELECT e.*, u1.username, u2.username as processer_name FROM emoji_request e
    LEFT JOIN user u1 on e.user_id = u1.id
    LEFT JOIN user u2 on e.processer_id = u2.id
    WHERE e.user_id = ?
    ORDER BY e.created_at DESC NULLS LAST
    LIMIT ? OFFSET ?
  `)
      .bind(userId, perPage, offset)
      .all<EmojiRequestWithUserName>()
      .then(e => e.results);
  }

  async readAllWithPagination(db: D1Database, page: number, perPage: number) {
    const offset = (page - 1) * perPage;
    return db.prepare(`
   SELECT e.*, u1.username, u2.username as processer_name FROM emoji_request e
    LEFT JOIN user u1 on e.user_id = u1.id
    LEFT JOIN user u2 on e.processer_id = u2.id
    ORDER BY e.created_at DESC NULLS LAST
    LIMIT ? OFFSET ?
  `)
      .bind(perPage, offset)
      .all<EmojiRequestWithUserName>()
      .then(e => e.results);
  }

  async readAllByUserIdAndCreatedYearAndCreatedMonth(db: D1Database, userId: string, createdYear: number, createdMonth: number) {
    return db.prepare(`
			SELECT e.*, u1.username, u2.username as processer_name FROM emoji_request e
				LEFT JOIN user u1 on e.user_id = u1.id
				LEFT JOIN user u2 on e.processer_id = u2.id
    		WHERE e.user_id = ? AND e.created_year = ? AND e.created_month = ? ORDER BY e.created_at DESC NULLS LAST'
			`)
      .bind(userId, createdYear, createdMonth)
      .all<EmojiRequestWithUserName>()
      .then(e => e.results);
  }

  async readAllByUserIdAndStatus(db: D1Database, userId: string, status: EmojiRequest['status']) {
    return db.prepare(`
			SELECT e.*, u1.username, u2.username as processer_name FROM emoji_request e
				LEFT JOIN user u1 on e.user_id = u1.id
				LEFT JOIN user u2 on e.processer_id = u2.id
				WHERE e.user_id = ? AND e.status = ? ORDER BY e.created_at DESC NULLS LAST
		`)
      .bind(userId, status)
      .all<EmojiRequestWithUserName>()
      .then(e => e.results);
  }

  async readAllByStatus(db: D1Database, status: EmojiRequest['status']) {
    return db.prepare(`
			SELECT e.*, u1.username, u2.username as processer_name FROM emoji_request e
				LEFT JOIN user u1 on e.user_id = u1.id
				LEFT JOIN user u2 on e.processer_id = u2.id
				WHERE e.status = ? ORDER BY e.created_at DESC NULLS LAST'
		`)
      .bind(status)
      .all<EmojiRequestWithUserName>()
      .then(e => e.results);
  }

  async readAllPendings(db: D1Database) {
    return db.prepare(`
			SELECT e.*, u1.username, u2.username as processer_name FROM emoji_request e
				LEFT JOIN user u1 on e.user_id = u1.id
				LEFT JOIN user u2 on e.processer_id = u2.id
				WHERE e.status = 'pending' ORDER BY e.created_at DESC NULLS LAST
		`)
      .all<EmojiRequestWithUserName>()
      .then(e => e.results);
  }

  async countPendings(db: D1Database) {
    return db.prepare('SELECT COUNT(*) as count FROM emoji_request WHERE status = \'pending\'')
      .first<{count: number}>()
      .then(it => it?.count ?? 0);
  }

  async countByUserIdAndCreatedYearAndCreatedMonthWithoutRejected(db: D1Database, userId: string, createdYear: number, createdMonth: number) {
    return db.prepare('SELECT COUNT(*) as count FROM emoji_request WHERE user_id = ? AND created_year = ? AND created_month = ? AND status <> \'rejected\'')
      .bind(userId, createdYear, createdMonth)
      .first<{count: number}>()
      .then(it => it?.count ?? null);
  }

  async delete(db: D1Database, id: string) {
    return db.prepare('DELETE FROM emoji_request WHERE id = ?')
      .bind(id)
      .run();
  }

  toDto(r: EmojiRequestWithUserName, c: Context) {
    return {
      id: r.id,
      name: r.name,
      url: new URL(c.req.url).origin + '/uploaded/' + r.image_key,
      status: r.status,
      comment: r.comment,
      staffComment: r.staff_comment,
      createdYear: r.created_year,
      createdMonth: r.created_month,
      userId: r.user_id,
      username: r.username,
      createdAt: r.created_at,
    };
  }

  toAdminDto(r: EmojiRequestWithUserName, c: Context) {
    return {
      ...this.toDto(r, c),
      processerId: r.processer_id,
      processedAt: r.processed_at,
      processerName: r.processer_name,
    };
  }
}
