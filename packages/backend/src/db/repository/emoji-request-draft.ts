import type { EmojiRequestDraftFormData } from '../../services/emoji-request-draft-form';
import type { EmojiRequestDraft } from '../models/emoji-request-draft';
import type { Context } from 'hono';

type EmojiRequestDraftWithLatestRequest = EmojiRequestDraft & {
  latest_request_id: string | null;
  latest_staff_comment: string | null;
};

const selectWithLatestRequest = `
  SELECT d.*, r.id as latest_request_id, r.staff_comment as latest_staff_comment FROM emoji_request_draft d
    LEFT JOIN emoji_request r ON r.id = (
      SELECT id FROM emoji_request WHERE draft_id = d.id ORDER BY created_at DESC LIMIT 1
    )
`;

/**
 * 自分の下書きを操作するリポジトリ。
 * 書き込みの条件（所有者、revision、状態、上限）は、すべて SQL 文に含めます。
 */
export class EmojiRequestDraftRepository {
  async readAllByUserId(db: D1Database, userId: string) {
    return db.prepare(`${selectWithLatestRequest} WHERE d.user_id = ? ORDER BY d.updated_at DESC`)
      .bind(userId)
      .all<EmojiRequestDraftWithLatestRequest>()
      .then(e => e.results);
  }

  async readById(db: D1Database, id: string, userId: string) {
    return db.prepare(`${selectWithLatestRequest} WHERE d.id = ? AND d.user_id = ? LIMIT 1`)
      .bind(id, userId)
      .first<EmojiRequestDraftWithLatestRequest>();
  }

  async countUnsubmittedByUserId(db: D1Database, userId: string) {
    return db.prepare('SELECT COUNT(*) as count FROM emoji_request_draft WHERE user_id = ? AND state = \'unsubmitted\'')
      .bind(userId)
      .first<{count: number}>()
      .then(it => it?.count ?? 0);
  }

  /**
   * 下書きを追加します。未申請の下書きが limit 件以上ある場合は追加しません。
   * @returns 追加したレコードのID。上限に達していた場合は null
   */
  async createWithinLimit(db: D1Database, data: {userId: string, imageKey: string, formData: EmojiRequestDraftFormData, createdAt: Date}, limit: number) {
    const id = crypto.randomUUID();
    const now = data.createdAt.getTime();
    const { meta } = await db.prepare(`
      INSERT INTO emoji_request_draft (id, user_id, state, image_key, form_data, revision, created_at, updated_at)
        SELECT ?, ?, 'unsubmitted', ?, ?, 1, ?, ?
        WHERE (SELECT COUNT(*) FROM emoji_request_draft WHERE user_id = ? AND state = 'unsubmitted') < ?
    `)
      .bind(id, data.userId, data.imageKey, JSON.stringify(data.formData), now, now, data.userId, limit)
      .run();
    return meta.changes > 0 ? id : null;
  }

  /**
   * 入力内容を保存します。
   * @returns 保存できた場合は true。revision か状態が合わない場合は false
   */
  async updateFormData(db: D1Database, id: string, userId: string, revision: number, formData: EmojiRequestDraftFormData) {
    const { meta } = await db.prepare(`
      UPDATE emoji_request_draft SET form_data = ?, revision = revision + 1, updated_at = ?
        WHERE id = ? AND user_id = ? AND revision = ? AND state IN ('unsubmitted', 'resubmit')
    `)
      .bind(JSON.stringify(formData), Date.now(), id, userId, revision)
      .run();
    return meta.changes > 0;
  }

  /**
   * 画像と入力内容を差し替えます。条件は updateFormData と同じです。
   */
  async updateImage(db: D1Database, id: string, userId: string, revision: number, imageKey: string, formData: EmojiRequestDraftFormData) {
    const { meta } = await db.prepare(`
      UPDATE emoji_request_draft SET image_key = ?, form_data = ?, revision = revision + 1, updated_at = ?
        WHERE id = ? AND user_id = ? AND revision = ? AND state IN ('unsubmitted', 'resubmit')
    `)
      .bind(imageKey, JSON.stringify(formData), Date.now(), id, userId, revision)
      .run();
    return meta.changes > 0;
  }

  /**
   * 申請済みでない下書きを削除します。
   * @returns 削除した下書きの画像のキー。削除できなかった場合は null
   */
  async deleteUnlessSubmitted(db: D1Database, id: string, userId: string) {
    const row = await db.prepare(`
      DELETE FROM emoji_request_draft WHERE id = ? AND user_id = ? AND state <> 'submitted'
        RETURNING image_key
    `)
      .bind(id, userId)
      .first<{image_key: string}>();
    return row?.image_key ?? null;
  }

  parseFormData(draft: EmojiRequestDraft) {
    return JSON.parse(draft.form_data) as EmojiRequestDraftFormData;
  }

  toDto(d: EmojiRequestDraftWithLatestRequest, c: Context) {
    return {
      id: d.id,
      state: d.state,
      imageUrl: new URL(c.req.url).origin + '/uploaded/' + d.image_key,
      formData: this.parseFormData(d),
      revision: d.revision,
      createdAt: d.created_at,
      updatedAt: d.updated_at,
      latestRequest: d.latest_request_id === null ? null : {
        id: d.latest_request_id,
        staffComment: d.latest_staff_comment ?? '',
      },
    };
  }
}
