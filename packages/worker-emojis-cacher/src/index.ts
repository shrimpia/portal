/** 外向きの fetch に付ける User-Agent。packages/backend/src/const.ts と同じ値にする */
const USER_AGENT = 'shrimpia-portal-backend/1.0 (https://portal-api.shrimpia.network)';

export interface Env {
	KV: KVNamespace;
}

export default {
	async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
		console.log(`${event.cron} が発火しました。`);

		const res = await fetch('https://mk.shrimpia.network/api/emojis', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'User-Agent': USER_AGENT,
			},
			body: '{}',
		});

		if (!res.ok) {
			console.error('Misskeyへのリクエストに失敗しました。処理を中断します。');
			return;
		}

		const { emojis } = await res.json() as {emojis: []};

		await env.KV.put('emojis', JSON.stringify(emojis));
		console.info('絵文字キャッシュを更新しました。');
	},
};
