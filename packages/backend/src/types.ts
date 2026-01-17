// Database types
export interface User {
  id: string;
  feedly_access_token: string | null;
  feedly_refresh_token: string | null;
  feedly_user_id: string | null;
  bocco_access_token: string | null;
  bocco_refresh_token: string | null;
  bocco_room_id: string | null;
  delivery_start_hour: number;
  delivery_end_hour: number;
  mark_feedly_read: number;
  created_at: string;
  updated_at: string;
}

export interface Feed {
  id: string;
  user_id: string;
  title: string;
  url: string | null;
  category: string | null;
  feedly_category_id: string | null;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FeedSettings {
  id: number;
  feed_id: string;
  user_id: string;
  priority: 'high' | 'normal' | 'low';
  always_deliver: number;
  enabled: number;
  created_at: string;
  updated_at: string;
}

export interface CategorySettings {
  id: number;
  user_id: string;
  category: string;
  max_articles: number;
  enabled: number;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface ShortUrl {
  id: string;
  user_id: string;
  original_url: string;
  click_count: number;
  created_at: string;
}

export interface DeliveryLog {
  id: number;
  user_id: string;
  delivered_at: string;
  category: string | null;
  article_count: number | null;
  message_text: string | null;
  created_at: string;
}

export interface DailyDeliveryStatus {
  id: number;
  user_id: string;
  delivery_date: string;
  delivered: number;
  delivered_at: string | null;
}

export interface PendingDelivery {
  id: number;
  user_id: string;
  delivery_date: string;
  category: string;
  article_count: number;
  message_text: string;
  article_ids: string | null;
  generated_at: string;
  delivered: number;
  delivered_at: string | null;
}

// Feedly types
export interface FeedlySubscription {
  id: string;
  title: string;
  website?: string;
  categories?: FeedlyCategory[];
}

export interface FeedlyCategory {
  id: string;
  label: string;
}

export interface FeedlyEntry {
  id: string;
  fingerprint?: string;
  title: string;
  content?: { content: string };
  summary?: { content: string };
  origin?: { title: string; streamId: string };
  alternate?: { href: string }[];
  published: number;
  updated?: number;
}

// Curation types
export interface ScoredEntry extends FeedlyEntry {
  score: number;
  reason: string;
  feedId: string;
  category: string;
}

export interface CurationResult {
  category: string;
  articles: ScoredEntry[];
  summary: string;
  shortUrls: string[];
}

// BOCCO emo types
export interface BoccoMessage {
  text: string;
  urls?: string[];
}

// BOCCO Platform API Webhook payload
// https://platform-api.bocco.me/dashboard/api-docs
export interface BoccoWebhookPayload {
  request_id: string;
  uuid: string; // Room UUID
  serial_number: string;
  nickname: string;
  timestamp: number;
  event: string;
  data: {
    radar?: {
      begin: boolean;
      end: boolean;
      near_begin: boolean;
      near_end: boolean;
    };
  };
}
