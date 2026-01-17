import type { User, Feed, FeedSettings, CategorySettings, CurationResult, PendingDelivery } from '../types';
import { FeedlySyncService } from './feedly';
import { CurationEngine } from './curation';

const BOCCO_API_BASE = 'https://platform-api.bocco.me';

/**
 * Get current date string in JST (YYYY-MM-DD format)
 */
function getJSTDateString(): string {
  const now = new Date();
  const jstOffset = 9 * 60 * 60 * 1000; // JST is UTC+9
  const jstDate = new Date(now.getTime() + jstOffset);
  return jstDate.toISOString().split('T')[0];
}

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
    const today = getJSTDateString();

    const status = await this.db
      .prepare('SELECT delivered FROM daily_delivery_status WHERE user_id = ? AND delivery_date = ?')
      .bind(userId, today)
      .first<{ delivered: number }>();

    return status?.delivered === 1;
  }

  async markDeliveredToday(userId: string): Promise<void> {
    const today = getJSTDateString();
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
    // Check if there are pending deliveries first
    const hasPending = await this.hasPendingDeliveries(userId);
    if (hasPending) {
      console.log('Found pending deliveries, sending them instead of generating new content');
      await this.sendPendingDeliveries(userId);
      // Return empty array since we used pre-generated content
      return [];
    }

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

  /**
   * Pre-generate delivery content and store it for later instant delivery
   * This should be called by a scheduled job before the delivery window starts
   */
  async preGenerateDelivery(userId: string): Promise<number> {
    const today = getJSTDateString();
    const now = new Date().toISOString();

    // Check if already pre-generated today
    const existing = await this.db
      .prepare('SELECT COUNT(*) as count FROM pending_deliveries WHERE user_id = ? AND delivery_date = ?')
      .bind(userId, today)
      .first<{ count: number }>();

    if (existing && existing.count > 0) {
      console.log('Already pre-generated for today, skipping...');
      return 0;
    }

    // Get user settings
    const user = await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<User>();

    if (!user) {
      throw new Error('User not found');
    }

    if (!user.feedly_access_token) {
      throw new Error('Feedly not configured');
    }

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
    const allEntries = await this.feedlyService.fetchEntries(userId, 100);

    // Filter out already delivered articles
    const deliveredArticles = await this.db
      .prepare('SELECT article_id FROM delivered_articles WHERE user_id = ?')
      .bind(userId)
      .all<{ article_id: string }>();
    const deliveredIds = new Set(deliveredArticles.results.map((a) => a.article_id));

    const entries = allEntries.filter((e) => !deliveredIds.has(e.id));
    console.log(`Filtered ${allEntries.length - entries.length} already delivered articles`);

    if (entries.length === 0) {
      // Store a "no news" pending delivery
      await this.db
        .prepare(
          `INSERT INTO pending_deliveries (user_id, delivery_date, category, article_count, message_text, generated_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .bind(userId, today, '__greeting__', 0, 'おはようございます！今日は新しいニュースがありませんでした。', now)
        .run();
      return 1;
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

    let count = 0;

    // Store greeting message
    await this.db
      .prepare(
        `INSERT INTO pending_deliveries (user_id, delivery_date, category, article_count, message_text, generated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(userId, today, '__greeting__', 0, 'おはようございます！今日のニュースをお届けします。', now)
      .run();
    count++;

    // Generate and store summary for each category
    for (const [category, articles] of selectedByCategory) {
      if (articles.length === 0) continue;

      // Generate summary
      const summary = await this.curationEngine.generateSummary(category, articles);

      // Message is the summary only (no URLs)
      const message = summary.length > 250 ? summary.slice(0, 247) + '...' : summary;

      // Collect article IDs for later tracking
      const articleIds = JSON.stringify(articles.map((a) => ({
        id: a.id,
        fingerprint: a.fingerprint,
        title: a.title,
      })));

      // Store pending delivery with article IDs
      await this.db
        .prepare(
          `INSERT INTO pending_deliveries (user_id, delivery_date, category, article_count, message_text, article_ids, generated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(userId, today, category, articles.length, message, articleIds, now)
        .run();
      count++;
    }

    console.log(`Pre-generated ${count} pending deliveries for ${today}`);
    return count;
  }

  /**
   * Get pending deliveries for today that haven't been sent yet
   */
  async getPendingDeliveries(userId: string): Promise<PendingDelivery[]> {
    const today = getJSTDateString();

    const result = await this.db
      .prepare(
        `SELECT * FROM pending_deliveries
         WHERE user_id = ? AND delivery_date = ? AND delivered = 0
         ORDER BY id ASC`
      )
      .bind(userId, today)
      .all<PendingDelivery>();

    return result.results;
  }

  /**
   * Send pre-generated pending deliveries instantly (no OpenAI calls)
   */
  async sendPendingDeliveries(userId: string): Promise<number> {
    const user = await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<User>();

    if (!user) {
      throw new Error('User not found');
    }

    if (!user.bocco_access_token || !user.bocco_room_id) {
      throw new Error('BOCCO emo not configured');
    }

    // Ensure we have a valid access token (refresh if needed)
    const accessToken = await this.ensureValidAccessToken(user);

    // Get pending deliveries
    const pending = await this.getPendingDeliveries(userId);

    if (pending.length === 0) {
      console.log('No pending deliveries to send');
      return 0;
    }

    const now = new Date().toISOString();
    let sentCount = 0;
    const allArticleIds: string[] = [];
    const allArticleInfo: Array<{ id: string; fingerprint?: string; title: string }> = [];

    for (const delivery of pending) {
      // Send message to BOCCO emo
      await this.sendMessage(user.bocco_room_id, accessToken, delivery.message_text);

      // Mark as delivered
      await this.db
        .prepare('UPDATE pending_deliveries SET delivered = 1, delivered_at = ? WHERE id = ?')
        .bind(now, delivery.id)
        .run();

      // Log delivery (skip greeting messages)
      if (delivery.category !== '__greeting__') {
        await this.db
          .prepare(
            `INSERT INTO delivery_logs (user_id, delivered_at, category, article_count, message_text, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .bind(userId, now, delivery.category, delivery.article_count, delivery.message_text, now)
          .run();

        // Collect article IDs for tracking
        if (delivery.article_ids) {
          try {
            const articles = JSON.parse(delivery.article_ids) as Array<{ id: string; fingerprint?: string; title: string }>;
            for (const article of articles) {
              allArticleIds.push(article.id);
              allArticleInfo.push(article);
            }
          } catch (e) {
            console.error('Failed to parse article_ids:', e);
          }
        }
      }

      sentCount++;

      // Small delay between messages
      if (sentCount < pending.length) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    // Record delivered articles to prevent duplicates
    for (const article of allArticleInfo) {
      await this.db
        .prepare(
          `INSERT OR IGNORE INTO delivered_articles (user_id, article_id, fingerprint, title, delivered_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(userId, article.id, article.fingerprint ?? null, article.title, now)
        .run();
    }

    // Mark articles as read in Feedly if enabled
    if (user.mark_feedly_read && allArticleIds.length > 0) {
      try {
        await this.feedlyService.markAsRead(userId, allArticleIds);
        console.log(`Marked ${allArticleIds.length} articles as read in Feedly`);
      } catch (e) {
        console.error('Failed to mark articles as read in Feedly:', e);
      }
    }

    // Mark as delivered today
    await this.markDeliveredToday(userId);

    console.log(`Sent ${sentCount} pending deliveries`);
    return sentCount;
  }

  /**
   * Check if there are pending deliveries ready to send
   */
  async hasPendingDeliveries(userId: string): Promise<boolean> {
    const pending = await this.getPendingDeliveries(userId);
    return pending.length > 0;
  }
}
