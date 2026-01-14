# BOCCO emo News Curator - Technical Design

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        Admin Panel                               │
│                    (Next.js on Vercel)                          │
└─────────────────────┬───────────────────────────────────────────┘
                      │ REST API
┌─────────────────────▼───────────────────────────────────────────┐
│                     Backend API                                  │
│              (Cloudflare Workers + Hono)                        │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐            │
│  │ Feedly  │  │Curation │  │  URL    │  │ BOCCO   │            │
│  │ Sync    │  │ Engine  │  │Shortener│  │   emo   │            │
│  └────┬────┘  └────┬────┘  └────┬────┘  └────┬────┘            │
└───────┼────────────┼────────────┼────────────┼──────────────────┘
        │            │            │            │
┌───────▼────────────▼────────────▼────────────┼──────────────────┐
│                  Cloudflare D1                │                  │
│              (SQLite-based DB)                │                  │
└───────────────────────────────────────────────┼──────────────────┘
                                                │
        ┌───────────────┐              ┌────────▼────────┐
        │  Feedly API   │              │  BOCCO emo      │
        └───────────────┘              │  Platform API   │
                                       └────────┬────────┘
        ┌───────────────┐                       │
        │  OpenAI API   │              ┌────────▼────────┐
        │  (LLM)        │              │   BOCCO emo     │
        └───────────────┘              │   (Device)      │
                                       └─────────────────┘
```

## Prototype Configuration (Raspberry Pi)

During development and validation, all components run on a Raspberry Pi.

```
Raspberry Pi
├── Backend API (Node.js + Hono)
├── Frontend (Next.js)
├── SQLite (local file)
└── Cron Job (daily reset)
```

## Database Schema

### Table: users

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  feedly_access_token TEXT,
  feedly_refresh_token TEXT,
  feedly_user_id TEXT,
  bocco_api_key TEXT,
  bocco_room_id TEXT,
  delivery_start_hour INTEGER DEFAULT 6,
  delivery_end_hour INTEGER DEFAULT 9,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
```

### Table: feeds

```sql
CREATE TABLE feeds (
  id TEXT PRIMARY KEY,           -- Feedly feed ID
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT,
  category TEXT,                 -- Category name
  feedly_category_id TEXT,
  last_synced_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
```

### Table: feed_settings

```sql
CREATE TABLE feed_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  feed_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  priority TEXT DEFAULT 'normal', -- high, normal, low
  always_deliver INTEGER DEFAULT 0,
  enabled INTEGER DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (feed_id) REFERENCES feeds(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);
```

### Table: category_settings

```sql
CREATE TABLE category_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL,
  max_articles INTEGER DEFAULT 3,
  enabled INTEGER DEFAULT 1,
  display_order INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  UNIQUE(user_id, category)
);
```

### Table: short_urls

```sql
CREATE TABLE short_urls (
  id TEXT PRIMARY KEY,           -- Short code (e.g., abc123)
  user_id TEXT NOT NULL,
  original_url TEXT NOT NULL,
  click_count INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
```

### Table: delivery_logs

```sql
CREATE TABLE delivery_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  delivered_at TEXT NOT NULL,
  category TEXT,
  article_count INTEGER,
  message_text TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
```

### Table: daily_delivery_status

```sql
CREATE TABLE daily_delivery_status (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  delivery_date TEXT NOT NULL,   -- YYYY-MM-DD
  delivered INTEGER DEFAULT 0,
  delivered_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id),
  UNIQUE(user_id, delivery_date)
);
```

## API Design

### Authentication & User

```
GET  /api/auth/feedly          - Start Feedly OAuth flow
GET  /api/auth/feedly/callback - Feedly OAuth callback
GET  /api/user/settings        - Get user settings
PUT  /api/user/settings        - Update user settings
```

### Feed Management

```
GET  /api/feeds                - List all feeds
POST /api/feeds/sync           - Sync with Feedly
GET  /api/feeds/:id/settings   - Get feed settings
PUT  /api/feeds/:id/settings   - Update feed settings
```

### Category Management

```
GET  /api/categories           - List all categories
PUT  /api/categories/:name     - Update category settings
```

### Delivery

```
POST /api/delivery/trigger     - Manual delivery trigger
GET  /api/delivery/history     - Get delivery history
POST /api/webhook/bocco/radar  - BOCCO radar webhook receiver
```

### URL Shortener

```
GET  /r/:code                  - Short URL redirect
```

## Component Design

### Feedly Sync Service

```typescript
interface FeedlySyncService {
  // Generate OAuth authorization URL
  getAuthUrl(): string;
  
  // Exchange authorization code for access token
  exchangeCode(code: string): Promise<TokenResponse>;
  
  // Fetch and sync subscription list
  syncSubscriptions(userId: string): Promise<Feed[]>;
  
  // Fetch entries (unread or latest)
  fetchEntries(userId: string, count?: number): Promise<Entry[]>;
}
```

### Curation Engine

```typescript
interface CurationEngine {
  // Score articles by relevance
  scoreArticles(entries: Entry[], settings: FeedSettings[]): Promise<ScoredEntry[]>;
  
  // Select top articles per category
  selectTopArticles(
    scoredEntries: ScoredEntry[],
    categorySettings: CategorySettings[]
  ): Map<string, Entry[]>;
  
  // Generate voice-friendly summary
  generateSummary(
    category: string,
    articles: Entry[]
  ): Promise<string>;
}
```

### URL Shortener

```typescript
interface UrlShortener {
  // Generate short URL
  shorten(userId: string, url: string): Promise<string>;
  
  // Resolve short URL (with click tracking)
  resolve(code: string): Promise<string | null>;
}
```

### BOCCO emo Delivery Service

```typescript
interface BoccoDeliveryService {
  // Send message to room
  sendMessage(
    roomId: string,
    apiKey: string,
    text: string,
    urls: string[]
  ): Promise<void>;
  
  // Execute delivery for all categories
  executeDelivery(userId: string): Promise<DeliveryResult>;
  
  // Check if already delivered today
  isDeliveredToday(userId: string): Promise<boolean>;
  
  // Handle radar detection event
  handleRadarEvent(
    userId: string,
    timestamp: Date
  ): Promise<void>;
}
```

## LLM Prompt Design

### Relevance Scoring

```
You are a news curator.
Score the following articles by relevance on a scale of 1-10.

User Profile:
- Priority feeds: {always_deliver_feeds}
- Interest categories: {categories}

Articles:
{articles}

Output as JSON:
[{"id": "...", "score": 8, "reason": "..."}]
```

### Summary Generation

```
You are a scriptwriter for BOCCO emo voice messages.
Summarize the following articles in a voice-friendly format.

Constraints:
- Maximum 250 characters
- Conversational, natural speech style
- Key points only
- Number items based on article count (e.g., "First...", "Second...")

Category: {category}
Articles:
{articles}
```

## External API Integration

### Feedly API

- Base URL: `https://cloud.feedly.com/v3`
- Authentication: OAuth 2.0 Bearer Token
- Key endpoints:
  - `GET /subscriptions` - List subscriptions
  - `GET /categories` - List categories
  - `GET /streams/contents` - Fetch entries

### BOCCO emo Platform API

- Authentication: API Key
- Key endpoints:
  - `POST /rooms/{room_id}/messages` - Send message
- Webhook: Radar sensor detection events

### OpenAI API

- Model: `gpt-4o-mini` (cost-efficient)
- Usage: Scoring, summary generation

## Directory Structure

```
bocco-news-curator/
├── specs/
│   ├── requirements.md
│   ├── design.md
│   └── tasks.md
├── packages/
│   ├── backend/              # Cloudflare Workers (Hono)
│   │   ├── src/
│   │   │   ├── index.ts
│   │   │   ├── routes/
│   │   │   ├── services/
│   │   │   │   ├── feedly.ts
│   │   │   │   ├── curation.ts
│   │   │   │   ├── shortener.ts
│   │   │   │   └── bocco.ts
│   │   │   └── db/
│   │   │       └── schema.sql
│   │   ├── wrangler.toml
│   │   └── package.json
│   └── frontend/             # Next.js (Vercel)
│       ├── src/
│       │   ├── app/
│       │   │   ├── page.tsx
│       │   │   ├── feeds/
│       │   │   ├── categories/
│       │   │   ├── settings/
│       │   │   └── history/
│       │   └── components/
│       ├── next.config.js
│       └── package.json
├── docker-compose.yml        # Local development
└── README.md
```

## Environment Variables

```env
# Feedly
FEEDLY_CLIENT_ID=
FEEDLY_CLIENT_SECRET=
FEEDLY_REDIRECT_URI=

# OpenAI
OPENAI_API_KEY=

# BOCCO emo
BOCCO_WEBHOOK_SECRET=

# App
APP_BASE_URL=
SHORT_URL_DOMAIN=
```
