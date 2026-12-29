# Discordアカウント連携機能 - 仕様書
_作成日: 2026/12/26_

## 概要
シュリンピアポータルのアカウント（Misskeyアカウント）とDiscordアカウントを紐づける機能の仕様を定義します。
連携したユーザーには、指定したDiscordサーバーで、指定したロールを付与します。特定のチャンネルを、連携済みのユーザーだけが利用できるようにすることを想定しています。

## 機能要件
### 1. 連携
- ユーザーは、ポータルの設定画面から自分のDiscordアカウントを連携できる。
- 本人確認にはDiscordのOAuth2（Authorization Code Grant）を使う。スコープは `identify` のみとし、取得したアクセストークンは保存しない。
- 1つのMisskeyアカウントに、Discordアカウントを5個まで連携できる（`DISCORD_ACCOUNT_MAX`）。上限は、他人のDiscordアカウントにロールを配ることを防ぐために設ける。解除処理中のアカウントも数に含む。
- 1つのDiscordアカウントを、複数のポータルアカウントと連携することはできない。
- 連携が完了したら、Discordサーバーのメンバーであれば、すぐにロールを付与する。
- Discordサーバーに参加していなくても連携できる。その場合は、設定画面に招待リンクを表示する。
- サーバーのルール同意などのオンボーディングは、この機能では扱わない。

### 2. ロールの再付与
- 連携済みなのにロールが付いていないユーザーは、設定画面からロールを付け直せる。
- 日次チェックでも、連携済みでロールが付いていないメンバーにロールを付与する。

### 3. 手動での連携解除
- ユーザーは、設定画面からDiscordアカウントごとに連携を解除できる。解除するとロールも外れる。
- 管理者は、管理画面（`/admin/discord-accounts`）で全ユーザーの連携を検索し、解除できる。解除の流れは、ユーザー自身が解除する場合と同じ。

### 4. 自動での連携解除
- 毎日 04:00 (JST) に、連携済みユーザーのMisskeyアカウントを確認する。
- 次のいずれかに当てはまる場合は、そのMisskeyアカウントのすべての連携を解除し、ロールを外す。
  - Misskeyアカウントが見つからない（消失）
  - Misskeyアカウントが凍結されている
- Discordサーバーからの脱退やBANでは、連携を解除しない。

### 5. 対象外
- ポータルを通さずに手動でロールを付けられたメンバーには、何もしない。

## 解除の流れ
ロールを外せないまま連携の記録だけが消えることを防ぐため、次の順で処理します。

1. `status` を `unlinking` に変更する
2. Discordのロールを外す（サーバーのメンバーでなければ、外れているものとして扱う）
3. レコードを削除する

2で失敗した場合はレコードが `unlinking` のまま残り、次の日次チェックで再試行します。ユーザーが設定画面から再試行することもできます。

解除処理中のDiscordアカウントは、改めて連携できます。このとき、古いレコードは新しい連携で置き換えます。

### 処理が同時に行われた場合
連携、解除、日次チェックが重なると、古い状態に基づいてロールを変更してしまうことがあります。連携の記録がないままロールだけが残ると、日次チェックでも外せません。
これを防ぐため、ロールを変更したら必ず連携の状態を読み直し、変わっていればロールを合わせ直します。

それでもロールが残ったおそれがある場合は、`DISCORD_WEBHOOK_URL` のチャンネルに通知します。対象のDiscordユーザーIDはWorkersのログに記録されるので、運営が手動でロールを外してください。

## 日次チェック
1. **Misskeyアカウントの確認**: `users/show` に `userIds` を100件ずつ渡して問い合わせる。結果に含まれないユーザーを消失、`isSuspended` が `true` のユーザーを凍結と判定し、`unlinking` に変更する。
2. **解除処理**: `unlinking` のレコードについて、ロールを外して削除する。
3. **ロールの付与**: Discordサーバーのメンバー一覧を取得し、連携済みでロールが付いていないメンバーに付与する。

### 誤って解除しないための仕組み
- 判定には、ポータルアカウントのトークン（`MISSKEY_ADMIN_TOKEN`）を使う。ユーザー本人のトークンでは、トークンの失効や一時的な障害と、消失や凍結を区別できない。
- 問い合わせに1回でも失敗したら、その日は自動解除をしない。
- 消失と判定したユーザーが「5人」と「連携済みユーザーの10%」の大きい方を超えたら、異常とみなして、消失による自動解除をしない。人数はMisskeyアカウントの数で数える。
  - 凍結はMisskeyが明示的に返した状態なので、人数にかかわらず解除する。
  - 実際に多くのアカウントが消失した場合は、翌日以降も見送りが続く。異常でないことを確認したうえで、管理者がポータルのデバッグページ（`/admin/debug`）から上限なしで強制実行する。
- 自動解除を見送ったときや、ロールの操作に失敗したときは、`DISCORD_WEBHOOK_URL` のチャンネルに件数を通知する。ユーザー名などは含めない。

### ポータルアカウントの権限
凍結されたユーザーが `users/show` の結果に含まれるのは、ポータルアカウントがモデレーターの場合だけです。モデレーターでない場合、凍結されたユーザーは「消失」と判定され、上記の人数の上限にも数えられます。機能を有効にする前に、ポータルアカウントがモデレーターであることを確認してください。

## テーブル定義
### discord_accounts
| カラム名 | データ型 | 制約 | 説明 |
|---|---|---|---|
| discord_user_id | TEXT | PRIMARY KEY | DiscordのユーザーID |
| user_id | TEXT | NOT NULL, REFERENCES user(id) ON DELETE RESTRICT | ポータルのユーザーID |
| misskey_user_id | TEXT | NOT NULL | MisskeyのユーザーID。日次チェックに使う |
| discord_username | TEXT | NOT NULL | 連携した時点のDiscordのユーザー名。表示用 |
| status | TEXT | NOT NULL | `linked`（連携済み）、`unlinking`（解除処理中） |
| created_at | INT | NOT NULL | 作成日時（UNIX timestamp） |
| updated_at | INT | NOT NULL | 更新日時（UNIX timestamp） |

ロールが付いているかどうかは保存しません。サーバーからの脱退や手動での剥奪で実態とずれるため、必要になるたびにDiscordへ問い合わせます。

設定画面の表示では、問い合わせを減らすために、結果が「付与済み」だった場合だけCloudflareのCache APIに60秒間保存します。未付与やサーバー未参加は、ユーザーの操作ですぐに変わるため保存しません。ロールの操作と日次チェックでは、このキャッシュを使いません。
そのため、運営が手動でロールを外した直後は、最大で60秒ほど「付与済み」と表示されることがあります。

## APIエンドポイント
すべてアカウント認証が必要です。

- `GET /discord/accounts`: 連携の一覧を取得する
  - `available`: 機能が利用できるか。環境変数が揃っていない場合は `false`
  - `limit`: 連携できるDiscordアカウントの数
  - `accounts`: 連携の一覧
    - `id`: DiscordのユーザーID
    - `username`: Discordのユーザー名
    - `status`: `linked` / `unlinking`
    - `role`: `granted`（付与済み）/ `missing`（未付与）/ `not-member`（サーバー未参加）/ `unknown`（取得失敗、または解除処理中）
- `POST /discord/authorize`: Discordの認可画面のURLと `state` を発行する
- `POST /discord/link`: 認可コードを渡して連携する
- `POST /discord/accounts/{id}/sync`: ロールを付け直す
- `DELETE /discord/accounts/{id}`: 連携を解除する
- `GET /admin/discord-accounts`: 全ユーザーの連携の一覧を取得する（管理者のみ）
- `DELETE /admin/discord-accounts/{id}`: 指定した連携を解除する（管理者のみ）。解除を完了できず、解除処理中のまま残った場合は `completed` が `false` になる
- `POST /admin/debug-trigger/discord-account-check`: 消失の人数の上限を無視して、日次チェックを実行する（管理者のみ）

`state` は、フロントエンドが `sessionStorage` に保存し、Discordから戻ったときに照合します。照合しないと、第三者のDiscordアカウントを自分のアカウントに連携させられるおそれがあります。

## 環境変数
| 名前 | 設定先 | 説明 |
|---|---|---|
| DISCORD_CLIENT_ID | wrangler.toml | DiscordアプリケーションのID |
| DISCORD_GUILD_ID | wrangler.toml | 対象のDiscordサーバーのID |
| DISCORD_LINKED_ROLE_ID | wrangler.toml | 付与するロールのID |
| DISCORD_REDIRECT_URI | wrangler.toml | 認可後に戻るURL |
| DISCORD_CLIENT_SECRET | Secret | Discordアプリケーションのクライアントシークレット |
| DISCORD_BOT_TOKEN | Secret | Botのトークン |

1つでも空の場合、この機能は無効になります。設定画面には表示されず、日次チェックも何もしません。

## 導入手順
1. Discord Developer Portalでアプリケーションを作成し、Botの設定で「Server Members Intent」を有効にする（メンバー一覧の取得に必要）
2. OAuth2の設定で、リダイレクトURLに `https://portal.shrimpia.network/discord-auth` を登録する
3. Botに「ロールの管理」権限を付けて、対象のサーバーに招待する
4. サーバーのロール設定で、Botのロールを対象のロールのすぐ上に置く。Botは自分より下にあるロールしか操作できない。トークンが漏れたときの被害を抑えるため、モデレーター用のロールより下に置くこと
5. `packages/backend/wrangler.toml` の `[vars]` にIDを設定する
6. `packages/backend` で `wrangler secret put DISCORD_CLIENT_SECRET` と `wrangler secret put DISCORD_BOT_TOKEN` を実行する
7. `pnpm migrate:run:production` でマイグレーションを適用してから、デプロイする

### 開発環境
テスト用のサーバーとアプリケーションを用意し、`packages/backend/.dev.vars` で上記の環境変数をすべて上書きします。`DISCORD_REDIRECT_URI` は `http://localhost:5173/discord-auth` とし、Discord Developer PortalにもリダイレクトURLとして登録してください。
