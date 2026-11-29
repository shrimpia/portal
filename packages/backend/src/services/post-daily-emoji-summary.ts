import { callMisskeyApi } from './misskey-api';
import { parseAidTime } from './parse-aid';

import type { PortalEnv } from '../env';

const DAY_MS = 24 * 60 * 60 * 1000;
/** admin/emoji/list の1ページあたりの取得件数（Misskey側の上限） */
const EMOJI_LIST_LIMIT = 100;
/** 投稿本文に列挙する絵文字の最大数 */
const MAX_LISTED_EMOJIS = 10;

/**
 * 絵文字名の一覧から投稿本文を組み立てる。各絵文字は「:name: `:name:`」の形式で1行ずつ列挙する。
 * 列挙するのは先頭の MAX_LISTED_EMOJIS 件までで、残りは「その他○件」にまとめる。
 */
export const buildDailyEmojiSummaryText = (names: string[]) => {
  const lines = [
    `本日は${names.length}件の絵文字が登録されました！`,
    ...names.slice(0, MAX_LISTED_EMOJIS).map((n) => `:${n}: \`:${n}:\``),
  ];
  if (names.length > MAX_LISTED_EMOJIS) {
    lines.push(`その他${names.length - MAX_LISTED_EMOJIS}件`);
  }
  return lines.join('\n');
};

/**
 * Misskey に登録された絵文字のうち、作成時刻が [from, to) の範囲にあるものの名前を、登録が古い順に返す。
 * 絵文字の ID（aid）から作成時刻を求めるため、ポータル経由かどうかを問わず管理画面から追加されたものも対象になる。
 */
const readEmojiNamesCreatedBetween = async (env: PortalEnv['Bindings'], from: number, to: number) => {
  const names: string[] = [];
  let untilId: string | undefined;
  for (;;) {
    // admin/emoji/list は ID の降順（新しい順）で返る
    const page = await callMisskeyApi<{id: string, name: string}[]>('admin/emoji/list', {
      i: env.MISSKEY_ADMIN_TOKEN,
      limit: EMOJI_LIST_LIMIT,
      ...(untilId ? { untilId } : {}),
    });
    for (const emoji of page) {
      const createdAt = parseAidTime(emoji.id);
      if (createdAt < from) return names.reverse();
      if (createdAt < to) names.push(emoji.name);
    }
    if (page.length < EMOJI_LIST_LIMIT) return names.reverse();
    untilId = page[page.length - 1].id;
  }
};

/**
 * 直近24時間（scheduledTime の24時間前〜scheduledTime）に Misskey へ登録された絵文字を、ポータル公式アカウントで投稿する。
 * 該当がなければ何もしない。
 *
 * 注意: 投稿に失敗した場合、Cron は再実行されず、次回の集計期間は今回分を含まないため、
 * その日の分は投稿されない（頻度が低いため許容）。
 */
export const postDailyEmojiSummary = async (env: PortalEnv['Bindings'], scheduledTime: number) => {
  const names = await readEmojiNamesCreatedBetween(env, scheduledTime - DAY_MS, scheduledTime);
  if (names.length === 0) {
    console.info('登録された絵文字がないため、投稿しません。');
    return;
  }

  await callMisskeyApi('notes/create', {
    i: env.MISSKEY_ADMIN_TOKEN,
    text: buildDailyEmojiSummaryText(names),
    visibility: 'public',
  });
};
