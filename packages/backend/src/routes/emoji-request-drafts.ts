import { Hono } from 'hono';
import { z } from 'zod';

import { Bucket, EmojiRequestDrafts, EmojiRequests } from '../db/repository';
import { sessionGuard } from '../middlewares/session-guard';
import { deleteImageIfUnreferenced, validateEmojiImage } from '../services/emoji-image';
import { buildEmojiRequestComment, createEmptyDraftFormData, draftFormDataSchema, resetDraftChecks, submittableFormDataSchema } from '../services/emoji-request-draft-form';
import { send400, send404, sendDraftConflictError, sendFailedToGetMisskeyUserError } from '../services/error';
import { getEmojiRequestQuota, getUnsubmittedDraftLimit } from '../services/get-remaining-request-limit';
import { isDuplicatedEmojiName } from '../services/is-duplicated-emoji-name';
import { getMisskeyUser } from '../services/misskey-api';

import type { EmojiRequestDraft } from '../db/models/emoji-request-draft';
import type { PortalEnv } from '../env';
import type { Context } from 'hono';

const NOT_ELIGIBLE_MESSAGE = '絵文字を申請できる権限がありません';
const DRAFT_LIMIT_MESSAGE = '未申請の下書きが上限に達しています';
const QUOTA_EXCEEDED_MESSAGE = 'リクエスト利用可能枠がもうありません';
/** フロントエンドは、このメッセージで名前の重複を判別する */
const DUPLICATED_NAME_MESSAGE = 'Duplicated emoji name';

const revisionSchema = z.number().int();
const updateBodySchema = z.object({ formData: draftFormDataSchema, revision: revisionSchema }).strict();
const submitBodySchema = z.object({ revision: revisionSchema }).strict();
const initialNameSchema = draftFormDataSchema.shape.name;

const app = new Hono<PortalEnv>();

const readJson = (c: Context) => c.req.json().catch(() => null);

const isEditable = (draft: EmojiRequestDraft, revision: number) => draft.revision === revision && draft.state !== 'submitted';

const respondDraft = async (c: Context<PortalEnv>, id: string) => {
  const draft = await EmojiRequestDrafts.readById(c.env.DB, id, c.portalUser!.id);
  if (!draft) return send404(c);
  return c.json(EmojiRequestDrafts.toDto(draft, c));
};

/**
 * 条件付きの書き込みに失敗した理由に応じて、404 か 409 を返す
 */
const respondWriteFailure = async (c: Context<PortalEnv>, id: string) => {
  const draft = await EmojiRequestDrafts.readById(c.env.DB, id, c.portalUser!.id);
  return draft ? sendDraftConflictError(c) : send404(c);
};

/**
 * 自分の下書き一覧と、作成の可否を取得する
 */
app.get('/', sessionGuard, async (c) => {
  const user = await getMisskeyUser(c.portalUser!.misskey_token);
  if (!user) {
    return sendFailedToGetMisskeyUserError(c);
  }

  const drafts = await EmojiRequestDrafts.readAllByUserId(c.env.DB, c.portalUser!.id);

  return c.json({
    drafts: drafts.map(d => EmojiRequestDrafts.toDto(d, c)),
    canCreate: getEmojiRequestQuota(user) >= 1,
    unsubmittedLimit: getUnsubmittedDraftLimit(user),
  });
});

/**
 * 画像をアップロードして下書きを作成する
 */
app.post('/', sessionGuard, async (c) => {
  const user = await getMisskeyUser(c.portalUser!.misskey_token);
  if (!user) {
    return sendFailedToGetMisskeyUserError(c);
  }

  if (getEmojiRequestQuota(user) < 1) {
    return send400(c, NOT_ELIGIBLE_MESSAGE);
  }

  const { image, name } = await c.req.parseBody();

  const parsedName = initialNameSchema.safeParse(name);
  if (!parsedName.success) {
    return send400(c, 'invalid param: name');
  }
  const validatedImage = await validateEmojiImage(image);
  if (!validatedImage.ok) {
    return send400(c, validatedImage.message);
  }

  // 上限に達している場合は画像を保存しない。同時リクエストに対する判定は createWithinLimit で行う
  const unsubmittedLimit = getUnsubmittedDraftLimit(user);
  if (await EmojiRequestDrafts.countUnsubmittedByUserId(c.env.DB, c.portalUser!.id) >= unsubmittedLimit) {
    return send400(c, DRAFT_LIMIT_MESSAGE);
  }

  // 画像のない下書きが一覧に出ないように、アップロードを先に行う
  const imageKey = await Bucket.upload(c.env.BUCKET, validatedImage.data, validatedImage.type);

  let id: string | null = null;
  try {
    id = await EmojiRequestDrafts.createWithinLimit(c.env.DB, {
      userId: c.portalUser!.id,
      imageKey,
      formData: createEmptyDraftFormData(parsedName.data),
      createdAt: new Date(),
    }, unsubmittedLimit);
  } finally {
    if (!id) {
      await Bucket.delete(c.env.BUCKET, imageKey);
    }
  }

  if (!id) {
    return send400(c, DRAFT_LIMIT_MESSAGE);
  }

  return respondDraft(c, id);
});

app.get('/:id', sessionGuard, (c) => respondDraft(c, c.req.param('id')));

/**
 * 下書きの入力内容を保存する（自動保存）
 */
app.post('/:id', sessionGuard, async (c) => {
  const body = updateBodySchema.safeParse(await readJson(c));
  if (!body.success) {
    return send400(c, body.error.message);
  }

  const id = c.req.param('id');
  const { formData, revision } = body.data;
  if (!await EmojiRequestDrafts.updateFormData(c.env.DB, id, c.portalUser!.id, revision, formData)) {
    return respondWriteFailure(c, id);
  }

  return c.json({ revision: revision + 1 });
});

/**
 * 下書きの画像を差し替え、確認チェックをリセットする
 */
app.post('/:id/image', sessionGuard, async (c) => {
  const { image, revision: rawRevision } = await c.req.parseBody();
  const revision = revisionSchema.safeParse(Number(rawRevision));
  if (typeof rawRevision !== 'string' || !revision.success) {
    return send400(c, 'invalid param: revision');
  }
  const validatedImage = await validateEmojiImage(image);
  if (!validatedImage.ok) {
    return send400(c, validatedImage.message);
  }

  const id = c.req.param('id');
  const draft = await EmojiRequestDrafts.readById(c.env.DB, id, c.portalUser!.id);
  if (!draft) {
    return send404(c);
  }
  if (!isEditable(draft, revision.data)) {
    return sendDraftConflictError(c);
  }

  // 申請と画像を共有しているので、上書きせずに新しいキーで保存する
  const imageKey = await Bucket.upload(c.env.BUCKET, validatedImage.data, validatedImage.type);

  let updated = false;
  try {
    const formData = resetDraftChecks(EmojiRequestDrafts.parseFormData(draft));
    updated = await EmojiRequestDrafts.updateImage(c.env.DB, id, c.portalUser!.id, revision.data, imageKey, formData);
  } finally {
    if (!updated) {
      await Bucket.delete(c.env.BUCKET, imageKey);
    }
  }

  if (!updated) {
    return respondWriteFailure(c, id);
  }

  await deleteImageIfUnreferenced(c.env.DB, c.env.BUCKET, draft.image_key);

  return respondDraft(c, id);
});

/**
 * 下書きを削除する
 */
app.delete('/:id', sessionGuard, async (c) => {
  const id = c.req.param('id');
  const imageKey = await EmojiRequestDrafts.deleteUnlessSubmitted(c.env.DB, id, c.portalUser!.id);
  if (imageKey === null) {
    return respondWriteFailure(c, id);
  }

  await deleteImageIfUnreferenced(c.env.DB, c.env.BUCKET, imageKey);

  return c.json({ ok: true });
});

/**
 * 下書きから絵文字を申請する
 */
app.post('/:id/submit', sessionGuard, async (c) => {
  const body = submitBodySchema.safeParse(await readJson(c));
  if (!body.success) {
    return send400(c, body.error.message);
  }
  const { revision } = body.data;

  const id = c.req.param('id');
  const draft = await EmojiRequestDrafts.readById(c.env.DB, id, c.portalUser!.id);
  if (!draft) {
    return send404(c);
  }
  if (!isEditable(draft, revision)) {
    return sendDraftConflictError(c);
  }

  const formData = submittableFormDataSchema.safeParse(EmojiRequestDrafts.parseFormData(draft));
  if (!formData.success) {
    return send400(c, '入力内容に不備があります: ' + formData.error.issues.map(i => i.path.join('.')).join(', '));
  }

  const user = await getMisskeyUser(c.portalUser!.misskey_token);
  if (!user) {
    return sendFailedToGetMisskeyUserError(c);
  }
  const quota = getEmojiRequestQuota(user);
  if (quota < 1) {
    return send400(c, QUOTA_EXCEEDED_MESSAGE);
  }
  if (await isDuplicatedEmojiName(formData.data.name, c.env.KV, c.env.DB)) {
    return send400(c, DUPLICATED_NAME_MESSAGE);
  }

  const createdAt = new Date();
  const requestId = await EmojiRequests.createFromDraft(c.env.DB, {
    draftId: id,
    userId: c.portalUser!.id,
    revision,
    name: formData.data.name,
    comment: buildEmojiRequestComment(formData.data),
    createdAt,
  }, quota);

  if (!requestId) {
    // 読み直して、追加できなかった理由を判別する
    const current = await EmojiRequestDrafts.readById(c.env.DB, id, c.portalUser!.id);
    if (!current) return send404(c);
    if (!isEditable(current, revision)) return sendDraftConflictError(c);

    const count = await EmojiRequests.countByUserIdAndCreatedYearAndCreatedMonthWithoutRejected(c.env.DB, c.portalUser!.id, createdAt.getUTCFullYear(), createdAt.getUTCMonth() + 1);
    return send400(c, (count ?? 0) >= quota ? QUOTA_EXCEEDED_MESSAGE : DUPLICATED_NAME_MESSAGE);
  }

  return c.json({ id: requestId });
});

export default app;
