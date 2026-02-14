import { Hono } from 'hono';
import type { Env } from '../index';
import { BoccoDeliveryService } from '../services/bocco';
import type { DeliveryLog, User, BoccoWebhookPayload, PendingDelivery } from '../types';

/**
 * Get current date string in JST (YYYY-MM-DD format)
 */
function getJSTDateString(): string {
  const now = new Date();
  const jstOffset = 9 * 60 * 60 * 1000; // JST is UTC+9
  const jstDate = new Date(now.getTime() + jstOffset);
  return jstDate.toISOString().split('T')[0];
}

export const deliveryRoutes = new Hono<{ Bindings: Env }>();
export const webhookRoutes = new Hono<{ Bindings: Env }>();

// POST /api/delivery/trigger - Manual delivery trigger (async)
deliveryRoutes.post('/trigger', async (c) => {
  const userId = 'default';
  const sync = c.req.query('sync') === 'true';

  const deliveryService = new BoccoDeliveryService(c.env.DB, c.env.OPENAI_API_KEY);

  if (sync) {
    // Synchronous execution for debugging
    try {
      const results = await deliveryService.executeDelivery(userId);
      return c.json({ success: true, message: '配信完了', results });
    } catch (error) {
      console.error('Delivery error:', error);
      return c.json({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }, 500);
    }
  }

  // Execute delivery in background using waitUntil
  const deliveryPromise = deliveryService.executeDelivery(userId).catch((error) => {
    console.error('Background delivery error:', error);
  });

  // Use waitUntil to keep the worker alive for the background task
  c.executionCtx.waitUntil(deliveryPromise);

  // Return immediately
  return c.json({ success: true, message: '配信を開始しました' });
});

// GET /api/delivery/history - Get delivery history
deliveryRoutes.get('/history', async (c) => {
  const userId = 'default';
  const limit = parseInt(c.req.query('limit') ?? '20');
  const offset = parseInt(c.req.query('offset') ?? '0');

  const logs = await c.env.DB.prepare(
    `SELECT * FROM delivery_logs
     WHERE user_id = ?
     ORDER BY delivered_at DESC
     LIMIT ? OFFSET ?`
  )
    .bind(userId, limit, offset)
    .all<DeliveryLog>();

  return c.json({ logs: logs.results });
});

// GET /api/delivery/status - Get today's delivery status
deliveryRoutes.get('/status', async (c) => {
  const userId = 'default';
  const today = getJSTDateString();

  const status = await c.env.DB.prepare(
    'SELECT * FROM daily_delivery_status WHERE user_id = ? AND delivery_date = ?'
  )
    .bind(userId, today)
    .first<{ delivered: number; delivered_at: string | null }>();

  return c.json({
    date: today,
    delivered: status?.delivered === 1,
    deliveredAt: status?.delivered_at ?? null,
  });
});

// POST /api/delivery/reset-today - Reset today's delivery status (debug)
deliveryRoutes.post('/reset-today', async (c) => {
  const userId = 'default';
  const today = getJSTDateString();

  await c.env.DB.prepare(
    'DELETE FROM daily_delivery_status WHERE user_id = ? AND delivery_date = ?'
  )
    .bind(userId, today)
    .run();

  // Also delete pending deliveries for today
  await c.env.DB.prepare(
    'DELETE FROM pending_deliveries WHERE user_id = ? AND delivery_date = ?'
  )
    .bind(userId, today)
    .run();

  return c.json({ success: true, message: `Reset delivery status for ${today}` });
});

// POST /api/delivery/pre-generate - Pre-generate delivery content (called by scheduled job)
deliveryRoutes.post('/pre-generate', async (c) => {
  const userId = 'default';
  const sync = c.req.query('sync') === 'true';

  const deliveryService = new BoccoDeliveryService(c.env.DB, c.env.OPENAI_API_KEY);

  if (sync) {
    // Synchronous execution for debugging
    try {
      const count = await deliveryService.preGenerateDelivery(userId);
      return c.json({ success: true, message: `事前生成完了: ${count}件`, count });
    } catch (error) {
      console.error('Pre-generation error:', error);
      return c.json({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }, 500);
    }
  }

  // Execute pre-generation in background
  const preGenPromise = deliveryService.preGenerateDelivery(userId).catch((error) => {
    console.error('Pre-generation error:', error);
  });

  c.executionCtx.waitUntil(preGenPromise);

  return c.json({ success: true, message: '事前生成を開始しました' });
});

// GET /api/delivery/pending - Get pending deliveries for today
deliveryRoutes.get('/pending', async (c) => {
  const userId = 'default';
  const today = getJSTDateString();

  const pending = await c.env.DB.prepare(
    `SELECT * FROM pending_deliveries
     WHERE user_id = ? AND delivery_date = ?
     ORDER BY id ASC`
  )
    .bind(userId, today)
    .all<PendingDelivery>();

  return c.json({
    date: today,
    pending: pending.results,
    count: pending.results.length,
    undelivered: pending.results.filter((p) => p.delivered === 0).length,
  });
});

// POST /api/webhook/bocco/radar - BOCCO radar webhook receiver
webhookRoutes.post('/bocco/radar', async (c) => {
  // Validate webhook secret using timing-safe comparison
  const webhookSecret = c.req.header('X-Platform-API-Secret') || '';
  const expected = c.env.BOCCO_WEBHOOK_SECRET || '';
  const encoder = new TextEncoder();
  const a = encoder.encode(webhookSecret);
  const b = encoder.encode(expected);
  if (a.byteLength !== b.byteLength || !crypto.subtle.timingSafeEqual(a, b)) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const body = await c.req.json<BoccoWebhookPayload>();

  // Only handle radar.detected events
  if (body.event !== 'radar.detected') {
    return c.json({ success: true, message: 'Event type ignored' });
  }

  // Find user by room UUID
  const user = await c.env.DB.prepare('SELECT * FROM users WHERE bocco_room_id = ?')
    .bind(body.uuid)
    .first<User>();

  if (!user) {
    return c.json({ error: 'Room not configured' }, 400);
  }

  const userId = user.id;

  // Check delivery time window (use JST timezone)
  const now = new Date();
  const jstOffset = 9 * 60; // JST is UTC+9
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const jstMinutes = (utcMinutes + jstOffset) % (24 * 60);
  const currentHour = Math.floor(jstMinutes / 60);

  if (currentHour < user.delivery_start_hour || currentHour >= user.delivery_end_hour) {
    return c.json({ success: true, message: 'Outside delivery window' });
  }

  // Check if already delivered today
  const deliveryService = new BoccoDeliveryService(c.env.DB, c.env.OPENAI_API_KEY);
  const alreadyDelivered = await deliveryService.isDeliveredToday(userId);

  if (alreadyDelivered) {
    return c.json({ success: true, message: 'Already delivered today' });
  }

  // Check if there are pre-generated pending deliveries
  const hasPending = await deliveryService.hasPendingDeliveries(userId);

  if (hasPending) {
    // Send pre-generated content instantly (no OpenAI calls needed)
    console.log('Sending pre-generated pending deliveries...');
    const sendPromise = deliveryService.sendPendingDeliveries(userId).catch((error) => {
      console.error('Pending delivery send error:', error);
    });

    c.executionCtx.waitUntil(sendPromise);

    return c.json({ success: true, message: 'Pending deliveries sent' });
  }

  // Fallback: Execute full delivery in background (slower, with OpenAI calls)
  console.log('No pending deliveries, executing full delivery...');
  const deliveryPromise = deliveryService.executeDelivery(userId).catch((error) => {
    console.error('Radar-triggered delivery error:', error);
  });

  c.executionCtx.waitUntil(deliveryPromise);

  return c.json({ success: true, message: 'Delivery triggered' });
});
