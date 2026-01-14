import { Hono } from 'hono';
import type { Env } from '../index';
import { FeedlySyncService } from '../services/feedly';
import type { Feed, FeedSettings } from '../types';

export const feedsRoutes = new Hono<{ Bindings: Env }>();

// GET /api/feeds - List all feeds
feedsRoutes.get('/', async (c) => {
  const userId = 'default';

  const feeds = await c.env.DB.prepare(
    `SELECT f.*, fs.priority, fs.always_deliver, fs.enabled
     FROM feeds f
     LEFT JOIN feed_settings fs ON f.id = fs.feed_id
     WHERE f.user_id = ?
     ORDER BY f.category, f.title`
  )
    .bind(userId)
    .all<Feed & Partial<FeedSettings>>();

  return c.json({ feeds: feeds.results });
});

// POST /api/feeds/sync - Sync with Feedly
feedsRoutes.post('/sync', async (c) => {
  const userId = 'default';

  const feedlyService = new FeedlySyncService(c.env.DB);
  try {
    const result = await feedlyService.syncSubscriptions(userId);
    return c.json({ success: true, ...result });
  } catch (error) {
    console.error('Feed sync error:', error);
    return c.json({ error: 'Failed to sync feeds' }, 500);
  }
});

// GET /api/feeds/:id/settings - Get feed settings
feedsRoutes.get('/:id/settings', async (c) => {
  const feedId = c.req.param('id');
  const userId = 'default';

  const settings = await c.env.DB.prepare(
    'SELECT * FROM feed_settings WHERE feed_id = ? AND user_id = ?'
  )
    .bind(feedId, userId)
    .first<FeedSettings>();

  if (!settings) {
    return c.json({
      feed_id: feedId,
      priority: 'normal',
      always_deliver: 0,
      enabled: 1,
    });
  }

  return c.json(settings);
});

// PUT /api/feeds/:id/settings - Update feed settings
feedsRoutes.put('/:id/settings', async (c) => {
  const feedId = c.req.param('id');
  const userId = 'default';
  const body = await c.req.json<{
    priority?: 'high' | 'normal' | 'low';
    always_deliver?: boolean;
    enabled?: boolean;
  }>();

  const now = new Date().toISOString();

  // Upsert feed settings
  await c.env.DB.prepare(
    `INSERT INTO feed_settings (feed_id, user_id, priority, always_deliver, enabled, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(feed_id) DO UPDATE SET
       priority = COALESCE(excluded.priority, feed_settings.priority),
       always_deliver = COALESCE(excluded.always_deliver, feed_settings.always_deliver),
       enabled = COALESCE(excluded.enabled, feed_settings.enabled),
       updated_at = excluded.updated_at`
  )
    .bind(
      feedId,
      userId,
      body.priority ?? 'normal',
      body.always_deliver ? 1 : 0,
      body.enabled !== false ? 1 : 0,
      now,
      now
    )
    .run();

  return c.json({ success: true });
});
