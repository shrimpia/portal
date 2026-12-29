import type { PortalEnv } from '../../env';
import type { Context } from 'hono';

/**
 * ロールを変更する処理を、クライアントが切断しても最後まで実行する。途中で止まると、変更後の再確認が抜ける
 */
export const runUntilSettled = <T>(c: Context<PortalEnv>, promise: Promise<T>) => {
  c.executionCtx.waitUntil(promise.catch(() => {}));
  return promise;
};
