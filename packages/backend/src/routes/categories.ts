import { Hono } from 'hono';
import type { Env } from '../index';
import type { CategorySettings } from '../types';

export const categoriesRoutes = new Hono<{ Bindings: Env }>();

// GET /api/categories - List all categories
categoriesRoutes.get('/', async (c) => {
  const userId = 'default';

  // Get unique categories from feeds with their settings
  const categories = await c.env.DB.prepare(
    `SELECT
       f.category,
       COUNT(f.id) as feed_count,
       cs.max_articles,
       cs.enabled,
       cs.display_order
     FROM feeds f
     LEFT JOIN category_settings cs ON f.category = cs.category AND cs.user_id = f.user_id
     WHERE f.user_id = ? AND f.category IS NOT NULL
     GROUP BY f.category
     ORDER BY COALESCE(cs.display_order, 999), f.category`
  )
    .bind(userId)
    .all();

  return c.json({ categories: categories.results });
});

// PUT /api/categories/:name - Update category settings
categoriesRoutes.put('/:name', async (c) => {
  const categoryName = decodeURIComponent(c.req.param('name'));
  const userId = 'default';
  const body = await c.req.json<{
    max_articles?: number;
    enabled?: boolean;
    display_order?: number;
  }>();

  const now = new Date().toISOString();

  // Upsert category settings
  await c.env.DB.prepare(
    `INSERT INTO category_settings (user_id, category, max_articles, enabled, display_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, category) DO UPDATE SET
       max_articles = COALESCE(excluded.max_articles, category_settings.max_articles),
       enabled = COALESCE(excluded.enabled, category_settings.enabled),
       display_order = COALESCE(excluded.display_order, category_settings.display_order),
       updated_at = excluded.updated_at`
  )
    .bind(
      userId,
      categoryName,
      body.max_articles ?? 3,
      body.enabled !== false ? 1 : 0,
      body.display_order ?? 0,
      now,
      now
    )
    .run();

  return c.json({ success: true });
});
