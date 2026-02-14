# BOCCO emo News Curator

FeedlyのRSSフィードからニュースをキュレーションし、BOCCO emoのレーダーセンサー検知時に音声で配信するシステム。

## 概要

- **バックエンド**: Cloudflare Workers + D1 Database + Hono
- **フロントエンド**: Next.js + Cloudflare Workers (OpenNext)
- **外部サービス**: Feedly API, BOCCO emo Platform API, OpenAI API

## アーキテクチャ

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   Feedly API    │────▶│  Backend Worker  │────▶│   BOCCO emo     │
└─────────────────┘     │  (Cloudflare)    │     │  Platform API   │
                        └────────┬─────────┘     └─────────────────┘
                                 │
                        ┌────────▼─────────┐
                        │   D1 Database    │
                        └────────┬─────────┘
                                 │
┌─────────────────┐     ┌────────▼─────────┐
│   Frontend      │────▶│  Backend Worker  │
│   (Next.js)     │     │  (API)           │
└─────────────────┘     └──────────────────┘
```

## ローカル開発環境のセットアップ

### 前提条件

- Node.js 18+
- npm
- Cloudflare アカウント
- wrangler CLI (`npm install -g wrangler`)

### 1. リポジトリのクローン

```bash
git clone <repository-url>
cd curator-emo-chan
npm install
```

### 2. D1データベースの作成（初回のみ）

```bash
cd packages/backend
npx wrangler d1 create bocco-news-db
```

表示された `database_id` を `packages/backend/wrangler.toml` に設定（`wrangler.toml.example` をコピーして作成）。

### 3. データベースマイグレーション

```bash
cd packages/backend
npx wrangler d1 execute bocco-news-db --local --file=./schema.sql
```

### 4. バックエンドの環境変数設定

`packages/backend/.dev.vars` を作成：

```
OPENAI_API_KEY=sk-...
BOCCO_WEBHOOK_SECRET=<your-webhook-secret>
API_KEY=<your-api-key>
```

### 5. バックエンドの起動

```bash
cd packages/backend
npm run dev
```

バックエンドは `http://localhost:8787` で起動。

### 6. フロントエンドの環境変数設定

`packages/frontend/.env.local` を作成：

```
NEXT_PUBLIC_API_KEY=<your-api-key>
```

### 7. フロントエンドの起動

```bash
cd packages/frontend
npm run dev
```

フロントエンドは `http://localhost:3000` で起動。

## 本番環境へのデプロイ

> **⚠️ セキュリティに関する重要な注意**
>
> Cloudflare Workers にデプロイすると、パブリックなURLが自動生成されます。
> 管理画面（フロントエンド）は **Cloudflare Access** 等を設定して、認証なしでアクセスできないようにしてください。
> API キー認証だけでは、管理画面のURLを知っている人が誰でもアクセスできてしまいます。

### バックエンド

#### 1. wrangler.toml の作成

`packages/backend/wrangler.toml.example` をコピーして `wrangler.toml` を作成し、値を設定：

```bash
cd packages/backend
cp wrangler.toml.example wrangler.toml
# database_id, ALLOWED_ORIGINS を編集
```

#### 2. シークレットの設定

```bash
# OpenAI API Key
npx wrangler secret put OPENAI_API_KEY

# API Key (フロントエンドとの認証用、openssl rand -hex 32 で生成)
npx wrangler secret put API_KEY

# BOCCO Webhook Secret
npx wrangler secret put BOCCO_WEBHOOK_SECRET
```

#### 3. データベースマイグレーション（本番）

```bash
npx wrangler d1 execute bocco-news-db --remote --file=./schema.sql
```

#### 4. デプロイ

```bash
npx wrangler deploy
```

### フロントエンド

#### 1. wrangler.toml の作成

`packages/frontend/wrangler.toml.example` をコピーして `wrangler.toml` を作成し、値を設定：

```bash
cd packages/frontend
cp wrangler.toml.example wrangler.toml
# API_BASE_URL, NEXT_PUBLIC_API_BASE_URL, NEXT_PUBLIC_API_KEY を編集
```

`NEXT_PUBLIC_API_KEY` はバックエンドの `API_KEY` と同じ値を設定してください。

#### 2. ビルドとデプロイ

```bash
npm run build
npm run deploy
```

## BOCCO emo Webhookの設定

1. [BOCCO emo Platform API](https://platform-api.bocco.me/dashboard) にログイン
2. Webhookを登録：
   - URL: `https://<your-backend>.workers.dev/api/webhook/bocco/radar`
   - Secret: `BOCCO_WEBHOOK_SECRET` と同じ値
   - イベント: `radar.detected`

## Cron スケジュール

| 時刻 (JST) | 処理内容 |
|------------|----------|
| 05:55 | 配信コンテンツの事前生成 |
| 23:59 | 日次クリーンアップ（7日以上前のデータ削除） |

## 配信フロー

1. **05:55 JST**: Cronジョブが配信コンテンツを事前生成
2. **06:00-22:00 JST**: 配信時間ウィンドウ
3. **レーダー検知時**: BOCCO emoがWebhookを送信
4. **即座に配信**: 事前生成済みコンテンツをBOCCO emoに送信

## API エンドポイント

### 認証

すべての `/api/*` エンドポイント（Webhook除く）は `X-API-Key` ヘッダーが必要。

### 主要エンドポイント

| メソッド | パス | 説明 |
|----------|------|------|
| GET | `/api/user/settings` | ユーザー設定取得 |
| PUT | `/api/user/settings` | ユーザー設定更新 |
| GET | `/api/feeds` | フィード一覧取得 |
| POST | `/api/feeds/sync` | Feedlyからフィード同期 |
| GET | `/api/categories` | カテゴリ一覧取得 |
| POST | `/api/delivery/trigger` | 手動配信トリガー |
| POST | `/api/delivery/pre-generate` | 配信コンテンツ事前生成 |
| POST | `/api/delivery/reset-today` | 本日の配信状態リセット |
| GET | `/api/delivery/pending` | 事前生成済みコンテンツ取得 |
| POST | `/api/webhook/bocco/radar` | BOCCOレーダーWebhook |

## トラブルシューティング

### 配信されない場合

1. `配信状態` が「配信済み」になっていないか確認
2. 「リセット」ボタンで配信状態をリセット
3. 「事前生成」ボタンでコンテンツを生成
4. レーダーセンサーの前を通過

### Webhookが401エラーになる場合

1. `BOCCO_WEBHOOK_SECRET` が正しく設定されているか確認
2. BOCCO Platform APIのWebhook設定でSecretが一致しているか確認

### 事前生成が失敗する場合

1. Feedlyのアクセストークンが有効か確認
2. OpenAI API Keyが有効か確認
3. `wrangler tail` でログを確認

## ライセンス

MIT
