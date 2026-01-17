-- BOCCO emo News Curator Database Schema

-- Users table
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  feedly_access_token TEXT,
  feedly_refresh_token TEXT,
  feedly_user_id TEXT,
  bocco_access_token TEXT,
  bocco_refresh_token TEXT,
  bocco_room_id TEXT,
  delivery_start_hour INTEGER DEFAULT 6,
  delivery_end_hour INTEGER DEFAULT 9,
  mark_feedly_read INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Feeds table
CREATE TABLE IF NOT EXISTS feeds (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT,
  category TEXT,
  feedly_category_id TEXT,
  last_synced_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Feed settings table
CREATE TABLE IF NOT EXISTS feed_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  feed_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  priority TEXT DEFAULT 'normal',
  always_deliver INTEGER DEFAULT 0,
  enabled INTEGER DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (feed_id) REFERENCES feeds(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Category settings table
CREATE TABLE IF NOT EXISTS category_settings (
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

-- Short URLs table
CREATE TABLE IF NOT EXISTS short_urls (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  original_url TEXT NOT NULL,
  click_count INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Delivery logs table
CREATE TABLE IF NOT EXISTS delivery_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  delivered_at TEXT NOT NULL,
  category TEXT,
  article_count INTEGER,
  message_text TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Daily delivery status table
CREATE TABLE IF NOT EXISTS daily_delivery_status (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  delivery_date TEXT NOT NULL,
  delivered INTEGER DEFAULT 0,
  delivered_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id),
  UNIQUE(user_id, delivery_date)
);

-- Pending deliveries table (pre-generated content waiting for radar trigger)
CREATE TABLE IF NOT EXISTS pending_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  delivery_date TEXT NOT NULL,
  category TEXT NOT NULL,
  article_count INTEGER NOT NULL,
  message_text TEXT NOT NULL,
  article_ids TEXT,
  generated_at TEXT NOT NULL,
  delivered INTEGER DEFAULT 0,
  delivered_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Delivered articles table (for duplicate check)
CREATE TABLE IF NOT EXISTS delivered_articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  article_id TEXT NOT NULL,
  fingerprint TEXT,
  title TEXT,
  delivered_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id),
  UNIQUE(user_id, article_id)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_feeds_user_id ON feeds(user_id);
CREATE INDEX IF NOT EXISTS idx_feeds_category ON feeds(category);
CREATE INDEX IF NOT EXISTS idx_feed_settings_feed_id ON feed_settings(feed_id);
CREATE INDEX IF NOT EXISTS idx_category_settings_user_category ON category_settings(user_id, category);
CREATE INDEX IF NOT EXISTS idx_short_urls_user_id ON short_urls(user_id);
CREATE INDEX IF NOT EXISTS idx_delivery_logs_user_id ON delivery_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_delivery_logs_delivered_at ON delivery_logs(delivered_at);
CREATE INDEX IF NOT EXISTS idx_daily_delivery_status_user_date ON daily_delivery_status(user_id, delivery_date);
CREATE INDEX IF NOT EXISTS idx_pending_deliveries_user_date ON pending_deliveries(user_id, delivery_date);
CREATE INDEX IF NOT EXISTS idx_pending_deliveries_delivered ON pending_deliveries(delivered);
CREATE INDEX IF NOT EXISTS idx_delivered_articles_user_id ON delivered_articles(user_id);
CREATE INDEX IF NOT EXISTS idx_delivered_articles_article_id ON delivered_articles(user_id, article_id);

-- Insert default user for prototype
INSERT OR IGNORE INTO users (id, created_at, updated_at) VALUES ('default', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
