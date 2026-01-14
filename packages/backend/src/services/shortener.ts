import { nanoid } from 'nanoid';

export class UrlShortener {
  constructor(
    private db: D1Database,
    private baseUrl: string
  ) {}

  async shorten(userId: string, url: string): Promise<string> {
    // Check if URL already shortened
    const existing = await this.db
      .prepare('SELECT id FROM short_urls WHERE user_id = ? AND original_url = ?')
      .bind(userId, url)
      .first<{ id: string }>();

    if (existing) {
      return `${this.baseUrl}/r/${existing.id}`;
    }

    // Generate unique code
    let code: string;
    let attempts = 0;
    const maxAttempts = 5;

    do {
      code = nanoid(8);
      const exists = await this.db
        .prepare('SELECT id FROM short_urls WHERE id = ?')
        .bind(code)
        .first();

      if (!exists) break;
      attempts++;
    } while (attempts < maxAttempts);

    if (attempts >= maxAttempts) {
      throw new Error('Failed to generate unique short code');
    }

    // Store short URL
    const now = new Date().toISOString();
    await this.db
      .prepare(
        'INSERT INTO short_urls (id, user_id, original_url, click_count, created_at) VALUES (?, ?, ?, 0, ?)'
      )
      .bind(code, userId, url, now)
      .run();

    return `${this.baseUrl}/r/${code}`;
  }

  async resolve(code: string): Promise<string | null> {
    const shortUrl = await this.db
      .prepare('SELECT original_url FROM short_urls WHERE id = ?')
      .bind(code)
      .first<{ original_url: string }>();

    return shortUrl?.original_url ?? null;
  }

  async trackClick(code: string): Promise<void> {
    await this.db
      .prepare('UPDATE short_urls SET click_count = click_count + 1 WHERE id = ?')
      .bind(code)
      .run();
  }
}
