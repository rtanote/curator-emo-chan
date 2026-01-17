// In production, call backend directly so browser sends Cloudflare Access cookies
// In development, use relative path (proxied via Next.js rewrites)
const API_BASE = typeof window !== 'undefined' && window.location.hostname.includes('workers.dev')
  ? 'https://bocco-news-curator.rtagaya.workers.dev/api'
  : '/api';

// API Key for authentication (injected at build time)
const API_KEY = process.env.NEXT_PUBLIC_API_KEY || '';

export async function fetchApi<T>(
  endpoint: string,
  options?: RequestInit
): Promise<T> {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    credentials: 'include', // Important: send cookies for cross-origin requests
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': API_KEY,
      ...options?.headers,
    },
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(error.error || `API error: ${response.status}`);
  }

  return response.json();
}

// User settings
export async function getUserSettings() {
  return fetchApi<{
    id: string;
    feedlyConnected: boolean;
    feedlyUserId: string | null;
    boccoConfigured: boolean;
    deliveryStartHour: number;
    deliveryEndHour: number;
    markFeedlyRead: boolean;
  }>('/user/settings');
}

export async function updateUserSettings(settings: {
  feedly_user_id?: string;
  feedly_access_token?: string;
  feedly_refresh_token?: string;
  bocco_access_token?: string;
  bocco_refresh_token?: string;
  bocco_room_id?: string;
  delivery_start_hour?: number;
  delivery_end_hour?: number;
  mark_feedly_read?: boolean;
}) {
  return fetchApi<{ success: boolean }>('/user/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}

// Feeds
export interface Feed {
  id: string;
  user_id: string;
  title: string;
  url: string | null;
  category: string | null;
  priority: 'high' | 'normal' | 'low' | null;
  always_deliver: number | null;
  enabled: number | null;
}

export async function getFeeds() {
  return fetchApi<{ feeds: Feed[] }>('/feeds');
}

export async function syncFeeds() {
  return fetchApi<{ success: boolean; added: number; updated: number; removed: number }>(
    '/feeds/sync',
    { method: 'POST' }
  );
}

export async function updateFeedSettings(
  feedId: string,
  settings: {
    priority?: 'high' | 'normal' | 'low';
    always_deliver?: boolean;
    enabled?: boolean;
  }
) {
  return fetchApi<{ success: boolean }>(`/feeds/${encodeURIComponent(feedId)}/settings`, {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}

// Categories
export interface Category {
  category: string;
  feed_count: number;
  max_articles: number | null;
  enabled: number | null;
  display_order: number | null;
}

export async function getCategories() {
  return fetchApi<{ categories: Category[] }>('/categories');
}

export async function updateCategorySettings(
  categoryName: string,
  settings: {
    max_articles?: number;
    enabled?: boolean;
    display_order?: number;
  }
) {
  return fetchApi<{ success: boolean }>(`/categories/${encodeURIComponent(categoryName)}`, {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}

// Delivery
export interface DeliveryLog {
  id: number;
  user_id: string;
  delivered_at: string;
  category: string | null;
  article_count: number | null;
  message_text: string | null;
}

export async function getDeliveryHistory(limit = 20, offset = 0) {
  return fetchApi<{ logs: DeliveryLog[] }>(`/delivery/history?limit=${limit}&offset=${offset}`);
}

export async function triggerDelivery() {
  return fetchApi<{ success: boolean; message: string; results?: unknown }>('/delivery/trigger?sync=true', {
    method: 'POST',
  });
}

// Delivery status
export async function getDeliveryStatus() {
  return fetchApi<{
    date: string;
    delivered: boolean;
    deliveredAt: string | null;
  }>('/delivery/status');
}

// Pending deliveries
export interface PendingDelivery {
  id: number;
  user_id: string;
  delivery_date: string;
  category: string;
  article_count: number;
  message_text: string;
  generated_at: string;
  delivered: number;
  delivered_at: string | null;
}

export async function getPendingDeliveries() {
  return fetchApi<{
    date: string;
    pending: PendingDelivery[];
    count: number;
    undelivered: number;
  }>('/delivery/pending');
}

// Pre-generate delivery content
export async function preGenerateDelivery() {
  return fetchApi<{ success: boolean; message: string; count?: number }>('/delivery/pre-generate?sync=true', {
    method: 'POST',
  });
}

// Reset today's delivery status
export async function resetTodayDelivery() {
  return fetchApi<{ success: boolean; message: string }>('/delivery/reset-today', {
    method: 'POST',
  });
}

// BOCCO rooms
export interface BoccoRoom {
  uuid: string;
  name: string;
}

export async function getBoccoRooms() {
  return fetchApi<{ rooms: BoccoRoom[]; currentRoomId: string | null }>('/user/bocco/rooms');
}
