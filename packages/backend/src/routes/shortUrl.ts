import { Hono } from 'hono';
import type { Env } from '../index';
import type { ShortUrl } from '../types';

export const shortUrlRoutes = new Hono<{ Bindings: Env }>();

// GET /r/:code - Short URL redirect
shortUrlRoutes.get('/:code', async (c) => {
  const code = c.req.param('code');

  const shortUrl = await c.env.DB.prepare('SELECT * FROM short_urls WHERE id = ?')
    .bind(code)
    .first<ShortUrl>();

  if (!shortUrl) {
    return c.notFound();
  }

  // Increment click count
  await c.env.DB.prepare('UPDATE short_urls SET click_count = click_count + 1 WHERE id = ?')
    .bind(code)
    .run();

  return c.redirect(shortUrl.original_url);
});
