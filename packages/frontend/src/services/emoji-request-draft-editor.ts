import type { EmojiRequestDraft, EmojiRequestDraftFormData } from '@/types/emoji-request-draft';
import type { QueryClient } from '@tanstack/react-query';

import { ApiError, api } from '@/services/api';

const SAVE_DEBOUNCE_MS = 800;

export const emojiRequestDraftsQueryKey = (token: string | null) => ['emojiRequestDrafts', token];
export const emojiRequestDraftQueryKey = (token: string | null, id: string) => ['emojiRequestDraft', token, id];

/**
 * 保存できなくなった理由。
 * - submitted: 別の画面で申請された
 * - notFound: 承認または削除された
 * - changed: 別の画面で内容が変更された
 */
export type DraftConflict = 'submitted' | 'notFound' | 'changed';

export interface DraftEditorSnapshot {
  /** サーバーにある下書き。入力内容は formData を参照する */
  draft: EmojiRequestDraft;
  /** 編集中の内容 */
  formData: EmojiRequestDraftFormData;
  saveStatus: 'saved' | 'saving' | 'error';
  conflict: DraftConflict | null;
  /** サーバーの内容で置き換えるたびに増える。フォームを作り直すために使う */
  generation: number;
}

/**
 * 1 つの下書きの、編集中の内容と保存の待ち行列を管理します。
 * 画面をまたいで同じインスタンスを使い、サーバーへのリクエストは 1 件ずつ順番に送ります。
 */
export class EmojiRequestDraftEditor {
  private snapshot: DraftEditorSnapshot;
  private listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private isDirty = false;
  private isSaving = false;
  private hasSaveError = false;
  private isDiscarded = false;

  constructor(
    private readonly token: string | null,
    private readonly queryClient: QueryClient,
    draft: EmojiRequestDraft,
  ) {
    this.snapshot = { draft, formData: draft.formData, saveStatus: 'saved', conflict: null, generation: 0 };
  }

  getSnapshot = () => this.snapshot;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  hasUnsaved() {
    return !this.isDiscarded && !this.snapshot.conflict && (this.isDirty || this.isSaving);
  }

  /**
   * 入力内容を更新し、少し待ってから保存します。
   */
  update(patch: Partial<EmojiRequestDraftFormData>) {
    if (this.isDiscarded || this.snapshot.conflict) return;

    const current = this.snapshot.formData;
    const keys = Object.keys(patch) as (keyof EmojiRequestDraftFormData)[];
    if (keys.every(key => current[key] === patch[key])) return;

    this.isDirty = true;
    this.emit({ formData: { ...current, ...patch } });

    this.clearTimer();
    this.timer = setTimeout(() => this.flush(), SAVE_DEBOUNCE_MS);
  }

  /**
   * 未保存の内容をすぐに送り、送り終えるのを待ちます。
   * @returns すべて保存できた場合は true
   */
  async flush() {
    this.clearTimer();
    await this.enqueue(() => this.save());
    return !this.isDirty && !this.snapshot.conflict;
  }

  replaceImage(image: Blob) {
    return this.enqueueAfterSave(async () => {
      const draft = await api(this.token).replaceEmojiRequestDraftImage(this.id, image, this.snapshot.draft.revision);
      this.adopt(draft);
    });
  }

  /**
   * 下書きを申請します。
   * @returns 作成した申請の ID
   */
  submit() {
    return this.enqueueAfterSave(async () => {
      const { id } = await api(this.token).submitEmojiRequestDraft(this.id, this.snapshot.draft.revision);
      return id;
    });
  }

  /**
   * 競合の後に、サーバーの内容を読み込んで編集を再開します。
   */
  resume() {
    return this.enqueue(async () => {
      const draft = await this.fetchLatest();
      if (!draft) return;
      if (draft.state === 'submitted') {
        this.emit({ draft, conflict: 'submitted' });
      } else {
        this.adopt(draft);
      }
    });
  }

  /**
   * 取得し直した内容が新しく、未保存の内容がなければ反映します。
   */
  syncFromServer(draft: EmojiRequestDraft) {
    if (this.isDirty || this.isSaving || this.snapshot.conflict) return;
    if (draft.revision > this.snapshot.draft.revision) {
      this.adopt(draft);
    }
  }

  discard() {
    this.isDiscarded = true;
    this.clearTimer();
    editors.delete(editorKey(this.token, this.id));
  }

  private get id() {
    return this.snapshot.draft.id;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private enqueueAfterSave<T>(task: () => Promise<T>) {
    this.clearTimer();
    return this.enqueue(async () => {
      await this.save();
      if (this.isDirty || this.snapshot.conflict) {
        throw new Error('入力内容を保存できませんでした。');
      }
      try {
        return await task();
      } catch (e) {
        if (isConflictError(e)) await this.handleConflict();
        throw e;
      }
    });
  }

  private async save() {
    if (this.isDiscarded || this.snapshot.conflict || !this.isDirty) return;

    const { formData, draft } = this.snapshot;
    this.isDirty = false;
    this.isSaving = true;
    this.emit({});

    try {
      const { revision } = await api(this.token).saveEmojiRequestDraft(this.id, formData, draft.revision);
      this.hasSaveError = false;
      const saved = { ...this.snapshot.draft, formData, revision, updatedAt: Date.now() };
      this.writeCache(saved);
      this.emit({ draft: saved });
    } catch (e) {
      this.isDirty = true;
      if (isConflictError(e)) {
        await this.handleConflict();
      } else {
        this.hasSaveError = true;
        console.error(e);
      }
    } finally {
      this.isSaving = false;
      this.emit({});
    }
  }

  private async handleConflict() {
    this.clearTimer();
    try {
      const draft = await this.fetchLatest();
      if (draft) {
        this.emit({ draft, conflict: draft.state === 'submitted' ? 'submitted' : 'changed' });
      }
    } catch (e) {
      console.error(e);
      this.emit({ conflict: 'changed' });
    }
  }

  /**
   * サーバーから下書きを取得します。見つからない場合は競合の状態にして null を返します。
   */
  private async fetchLatest() {
    try {
      const draft = await api(this.token).getEmojiRequestDraft(this.id);
      this.writeCache(draft);
      return draft;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        this.emit({ conflict: 'notFound' });
        return null;
      }
      throw e;
    }
  }

  /** 編集中の内容を、サーバーの内容で置き換える */
  private adopt(draft: EmojiRequestDraft) {
    this.clearTimer();
    this.isDirty = false;
    this.hasSaveError = false;
    this.writeCache(draft);
    this.emit({ draft, formData: draft.formData, conflict: null, generation: this.snapshot.generation + 1 });
  }

  private writeCache(draft: EmojiRequestDraft) {
    this.queryClient.setQueryData(emojiRequestDraftQueryKey(this.token, draft.id), draft);
    this.queryClient.invalidateQueries({ queryKey: emojiRequestDraftsQueryKey(this.token) });
  }

  private clearTimer() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private emit(patch: Partial<DraftEditorSnapshot>) {
    const saveStatus = this.hasSaveError ? 'error' : this.isDirty || this.isSaving ? 'saving' : 'saved';
    this.snapshot = { ...this.snapshot, ...patch, saveStatus };
    this.listeners.forEach(listener => listener());
  }
}

const isConflictError = (e: unknown) => e instanceof ApiError && (e.status === 409 || e.status === 404);

const editors = new Map<string, EmojiRequestDraftEditor>();
const editorKey = (token: string | null, id: string) => `${token}:${id}`;

export const findDraftEditor = (token: string | null, id: string) => editors.get(editorKey(token, id));

export const createDraftEditor = (token: string | null, queryClient: QueryClient, draft: EmojiRequestDraft) => {
  const editor = new EmojiRequestDraftEditor(token, queryClient, draft);
  editors.set(editorKey(token, draft.id), editor);
  return editor;
};

// 未保存の内容がある場合だけ、離脱の警告を出す
window.addEventListener('beforeunload', (e) => {
  if ([...editors.values()].some(editor => editor.hasUnsaved())) {
    e.preventDefault();
  }
});
