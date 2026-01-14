import type { User, Feed, FeedSettings, CategorySettings, CurationResult } from '../types';
import { FeedlySyncService } from './feedly';
import { CurationEngine } from './curation';
import { UrlShortener } from './shortener';

const BOCCO_API_BASE = 'https://platform-api.bocco.me/alpha';

export class BoccoDeliveryService {
  private feedlyService: FeedlySyncService;
  private curationEngine: CurationEngine;
  private baseUrl: string;

  constructor(
    private db: D1Database,
    openaiApiKey: string,
    baseUrl: string = 'http://localhost:8787'
  ) {
    this.feedlyService = new FeedlySyncService(db);
    this.curationEngine = new CurationEngine(openaiApiKey);
    this.baseUrl = baseUrl;
  }

  async sendMessage(roomId: string, apiKey: string, text: string): Promise<void> {
    const response = await fetch(`${BOCCO_API_BASE}/rooms/${roomId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        text,
        media: 'text',
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`BOCCO API error: ${response.status} - ${errorText}`);
    }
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

  async executeDelivery(userId: string): Promise<CurationResult[]> {
    // Get user settings
    const user = await this.db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<User>();

    if (!user) {
      throw new Error('User not found');
    }

    if (!user.bocco_api_key || !user.bocco_room_id) {
      throw new Error('BOCCO emo not configured');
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
    const entries = await this.feedlyService.fetchEntries(userId, 100);

    if (entries.length === 0) {
      // Send "no news" message
      await this.sendMessage(
        user.bocco_room_id,
        user.bocco_api_key,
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

    // Create URL shortener
    const shortener = new UrlShortener(this.db, this.baseUrl);

    const results: CurationResult[] = [];
    const now = new Date().toISOString();

    // Send greeting message
    await this.sendMessage(
      user.bocco_room_id,
      user.bocco_api_key,
      'おはようございます！今日のニュースをお届けします。'
    );

    // Generate and send summary for each category
    for (const [category, articles] of selectedByCategory) {
      if (articles.length === 0) continue;

      // Generate summary
      const summary = await this.curationEngine.generateSummary(category, articles);

      // Create short URLs
      const shortUrls: string[] = [];
      for (const article of articles) {
        const originalUrl = article.alternate?.[0]?.href;
        if (originalUrl) {
          const shortUrl = await shortener.shorten(userId, originalUrl);
          shortUrls.push(shortUrl);
        }
      }

      // Build message with URLs
      let message = summary;
      if (shortUrls.length > 0) {
        message += `\n\n詳しくはこちら: ${shortUrls.join(' ')}`;
      }

      // Ensure message doesn't exceed limit
      if (message.length > 250) {
        message = summary.slice(0, 247) + '...';
      }

      // Send message to BOCCO emo
      await this.sendMessage(user.bocco_room_id, user.bocco_api_key, message);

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
