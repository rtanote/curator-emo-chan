import type { User, Feed, FeedSettings, CategorySettings, CurationResult } from '../types';
import { FeedlySyncService } from './feedly';
import { CurationEngine } from './curation';

const BOCCO_API_BASE = 'https://platform-api.bocco.me';

export class BoccoDeliveryService {
  private feedlyService: FeedlySyncService;
  private curationEngine: CurationEngine;

  constructor(
    private db: D1Database,
    openaiApiKey: string
  ) {
    this.feedlyService = new FeedlySyncService(db);
    this.curationEngine = new CurationEngine(openaiApiKey);
  }

  /**
   * Send text message to BOCCO emo using Platform API
   * API docs: https://platform-api.bocco.me/dashboard/api-docs#post-/v1/rooms/-room_uuid-/messages/text
   */
  async sendMessage(roomId: string, accessToken: string, text: string): Promise<void> {
    const response = await fetch(`${BOCCO_API_BASE}/v1/rooms/${roomId}/messages/text`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ text }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`BOCCO API error: ${response.status} - ${errorText}`);
    }
  }

  /**
   * Get list of rooms from BOCCO emo Platform API
   * API docs: https://platform-api.bocco.me/dashboard/api-docs#get-/v1/rooms
   */
  async getRooms(accessToken: string): Promise<{ uuid: string; name: string }[]> {
    const response = await fetch(`${BOCCO_API_BASE}/v1/rooms`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`BOCCO API error: ${response.status} - ${errorText}`);
    }

    const data = (await response.json()) as { rooms: { uuid: string; name: string }[] };
    return data.rooms;
  }

  /**
   * Refresh access token using refresh token
   * API docs: https://platform-api.bocco.me/dashboard/api-docs#post-/oauth/token/refresh
   */
  async refreshAccessToken(
    refreshToken: string
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const response = await fetch(`${BOCCO_API_BASE}/oauth/token/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`BOCCO token refresh error: ${response.status} - ${errorText}`);
    }

    const data = (await response.json()) as { access_token: string; refresh_token: string };
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
    };
  }

  async isDeliveredToday(userId: string): Promise<boolean> {
    const today = new Date().toISOString().split('T')[0];

    const status = await this.db
      .prepare('SELECT delivered FROM daily_delivery_status WHERE user_id = ? AND delivery_date = ?')
      .bind(userId, today)
      .first<{ delivered: number }>();

    return status?.delivered === 1;
  }

  async markDeliveredToday(userId: string): Promise<void> {
    const today = new Date().toISOString().split('T')[0];
    const now = new Date().toISOString();

    await this.db
      .prepare(
        `INSERT INTO daily_delivery_status (user_id, delivery_date, delivered, delivered_at)
         VALUES (?, ?, 1, ?)
         ON CONFLICT(user_id, delivery_date) DO UPDATE SET
           delivered = 1,
           delivered_at = excluded.delivered_at`
      )
      .bind(userId, today, now)
      .run();
  }

  /**
   * Ensure access token is valid, refresh if expired
   */
  private async ensureValidAccessToken(user: User): Promise<string> {
    if (!user.bocco_refresh_token) {
      return user.bocco_access_token!;
    }

    // Try to use current access token first by making a test request
    try {
      await fetch(`${BOCCO_API_BASE}/v1/rooms`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${user.bocco_access_token}`,
        },
      }).then((res) => {
        if (!res.ok) throw new Error('Token expired');
      });
      return user.bocco_access_token!;
    } catch {
      // Token expired, refresh it
      console.log('Access token expired, refreshing...');
    }

    // Refresh the token
    const { accessToken, refreshToken } = await this.refreshAccessToken(user.bocco_refresh_token);

    // Update tokens in database
    await this.db
      .prepare(
        `UPDATE users SET bocco_access_token = ?, bocco_refresh_token = ?, updated_at = ? WHERE id = ?`
      )
      .bind(accessToken, refreshToken, new Date().toISOString(), user.id)
      .run();

    console.log('Access token refreshed successfully');
    return accessToken;
  }

  async executeDelivery(userId: string): Promise<CurationResult[]> {
    // Get user settings
    const user = await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<User>();

    if (!user) {
      throw new Error('User not found');
    }

    if (!user.bocco_access_token || !user.bocco_room_id) {
      throw new Error('BOCCO emo not configured');
    }

    // Ensure we have a valid access token (refresh if needed)
    const accessToken = await this.ensureValidAccessToken(user);

    // Get feeds with settings
    const feedsResult = await this.db
      .prepare(
        `SELECT f.*, fs.priority, fs.always_deliver, fs.enabled
         FROM feeds f
         LEFT JOIN feed_settings fs ON f.id = fs.feed_id
         WHERE f.user_id = ? AND (fs.enabled IS NULL OR fs.enabled = 1)`
      )
      .bind(userId)
      .all<Feed & Partial<FeedSettings>>();

    const feeds = feedsResult.results;

    // Get category settings
    const categorySettingsResult = await this.db
      .prepare('SELECT * FROM category_settings WHERE user_id = ?')
      .bind(userId)
      .all<CategorySettings>();

    const categorySettings = new Map(categorySettingsResult.results.map((cs) => [cs.category, cs]));

    // Get always deliver feed IDs
    const alwaysDeliverFeedIds = new Set(
      feeds.filter((f) => f.always_deliver === 1).map((f) => f.id)
    );

    // Fetch entries from Feedly
    const entries = await this.feedlyService.fetchEntries(userId, 100);

    if (entries.length === 0) {
      // Send "no news" message
      await this.sendMessage(
        user.bocco_room_id,
        accessToken,
        'おはようございます！今日は新しいニュースがありませんでした。'
      );
      return [];
    }

    // Score articles
    const scoredEntries = await this.curationEngine.scoreArticles(
      entries,
      feeds,
      alwaysDeliverFeedIds
    );

    // Select top articles per category
    const selectedByCategory = this.curationEngine.selectTopArticles(
      scoredEntries,
      categorySettings
    );

    const results: CurationResult[] = [];
    const now = new Date().toISOString();

    // Send greeting message
    await this.sendMessage(
      user.bocco_room_id,
      accessToken,
      'おはようございます！今日のニュースをお届けします。'
    );

    // Generate and send summary for each category
    for (const [category, articles] of selectedByCategory) {
      if (articles.length === 0) continue;

      // Generate summary
      const summary = await this.curationEngine.generateSummary(category, articles);

      // Message is the summary only (no URLs)
      const message = summary.length > 250 ? summary.slice(0, 247) + '...' : summary;

      // Note: Short URLs are stored for reference but not included in the message
      const shortUrls: string[] = [];

      // Send message to BOCCO emo
      await this.sendMessage(user.bocco_room_id, accessToken, message);

      // Log delivery
      await this.db
        .prepare(
          `INSERT INTO delivery_logs (user_id, delivered_at, category, article_count, message_text, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .bind(userId, now, category, articles.length, message, now)
        .run();

      results.push({
        category,
        articles,
        summary,
        shortUrls,
      });

      // Small delay between messages
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    // Mark as delivered today
    await this.markDeliveredToday(userId);

    return results;
  }
}
