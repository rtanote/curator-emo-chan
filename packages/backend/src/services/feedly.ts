import type { FeedlySubscription, FeedlyEntry, User } from '../types';

const FEEDLY_BASE_URL = 'https://cloud.feedly.com/v3';

export class FeedlySyncService {
  constructor(private db: D1Database) {}

  async getAccessToken(userId: string): Promise<string> {
    const user = await this.db.prepare('SELECT feedly_access_token FROM users WHERE id = ?')
      .bind(userId)
      .first<User>();

    if (!user?.feedly_access_token) {
      throw new Error('Feedly not connected');
    }

    return user.feedly_access_token;
  }

  async syncSubscriptions(userId: string): Promise<{ added: number; updated: number; removed: number }> {
    const accessToken = await this.getAccessToken(userId);

    // Fetch subscriptions from Feedly
    const response = await fetch(`${FEEDLY_BASE_URL}/subscriptions`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Feedly API error: ${response.status}`);
    }

    const subscriptions: FeedlySubscription[] = await response.json();

    // Get existing feeds
    const existingFeeds = await this.db
      .prepare('SELECT id FROM feeds WHERE user_id = ?')
      .bind(userId)
      .all<{ id: string }>();

    const existingFeedIds = new Set(existingFeeds.results.map((f) => f.id));
    const newFeedIds = new Set(subscriptions.map((s) => s.id));

    const now = new Date().toISOString();
    let added = 0;
    let updated = 0;
    let removed = 0;

    // Upsert subscriptions
    for (const sub of subscriptions) {
      const category = sub.categories?.[0]?.label ?? null;
      const categoryId = sub.categories?.[0]?.id ?? null;

      if (existingFeedIds.has(sub.id)) {
        // Update existing feed
        await this.db
          .prepare(
            `UPDATE feeds SET title = ?, url = ?, category = ?, feedly_category_id = ?, updated_at = ?
             WHERE id = ? AND user_id = ?`
          )
          .bind(sub.title, sub.website ?? null, category, categoryId, now, sub.id, userId)
          .run();
        updated++;
      } else {
        // Insert new feed
        await this.db
          .prepare(
            `INSERT INTO feeds (id, user_id, title, url, category, feedly_category_id, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(sub.id, userId, sub.title, sub.website ?? null, category, categoryId, now, now)
          .run();

        // Create default settings
        await this.db
          .prepare(
            `INSERT INTO feed_settings (feed_id, user_id, priority, always_deliver, enabled, created_at, updated_at)
             VALUES (?, ?, 'normal', 0, 1, ?, ?)`
          )
          .bind(sub.id, userId, now, now)
          .run();

        added++;
      }
    }

    // Remove feeds no longer in Feedly
    for (const existingId of existingFeedIds) {
      if (!newFeedIds.has(existingId)) {
        await this.db.prepare('DELETE FROM feed_settings WHERE feed_id = ?').bind(existingId).run();
        await this.db.prepare('DELETE FROM feeds WHERE id = ?').bind(existingId).run();
        removed++;
      }
    }

    return { added, updated, removed };
  }

  async fetchEntries(userId: string, count: number = 100): Promise<FeedlyEntry[]> {
    const accessToken = await this.getAccessToken(userId);

    // Get user's Feedly ID for the stream
    const user = await this.db.prepare('SELECT feedly_user_id FROM users WHERE id = ?')
      .bind(userId)
      .first<User>();

    if (!user?.feedly_user_id) {
      throw new Error('Feedly user ID not found');
    }

    // Fetch from "all" stream (all subscriptions)
    const streamId = encodeURIComponent(`user/${user.feedly_user_id}/category/global.all`);
    const response = await fetch(
      `${FEEDLY_BASE_URL}/streams/contents?streamId=${streamId}&count=${count}&unreadOnly=true`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error(`Feedly API error: ${response.status}`);
    }

    const data: { items: FeedlyEntry[] } = await response.json();
    return data.items ?? [];
  }

  /**
   * Mark entries as read in Feedly
   * API: POST /v3/markers
   */
  async markAsRead(userId: string, entryIds: string[]): Promise<void> {
    if (entryIds.length === 0) return;

    const accessToken = await this.getAccessToken(userId);

    const response = await fetch(`${FEEDLY_BASE_URL}/markers`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'markAsRead',
        type: 'entries',
        entryIds: entryIds,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`Feedly markAsRead error: ${response.status} - ${errorText}`);
      throw new Error(`Feedly markAsRead error: ${response.status}`);
    }
  }
}
