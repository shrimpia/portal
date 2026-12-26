import type { Env } from 'hono';

export interface PortalEnv extends Env {
	Bindings: {
		DB: D1Database;
		BUCKET: R2Bucket;
		KV: KVNamespace;
		DISCORD_WEBHOOK_URL: string;
		/** ポータルアカウントのトークン。絵文字のアップロードや、日次の絵文字告知ノートの投稿（write:notes）に使う */
		MISSKEY_ADMIN_TOKEN: string;
		DEV: boolean;
		MINECRAFT_SERVER_ACCEPTING_KEY: string;
		/** Discord アカウント連携に使うアプリケーションの ID */
		DISCORD_CLIENT_ID: string;
		DISCORD_CLIENT_SECRET: string;
		DISCORD_BOT_TOKEN: string;
		/** 連携したユーザーにロールを付与する Discord サーバーの ID */
		DISCORD_GUILD_ID: string;
		/** 連携したユーザーに付与するロールの ID */
		DISCORD_LINKED_ROLE_ID: string;
		/** Discord の認可画面から戻る、ポータルの URL */
		DISCORD_REDIRECT_URI: string;
	};
}
