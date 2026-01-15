import { Hono } from 'hono';
import type { Env } from '../index';
import { BoccoDeliveryService } from '../services/bocco';
import type { DeliveryLog, User, BoccoWebhookPayload } from '../types';

export const deliveryRoutes = new Hono<{ Bindings: Env }>();
export const webhookRoutes = new Hono<{ Bindings: Env }>();

// POST /api/delivery/trigger - Manual delivery trigger (async)
deliveryRoutes.post('/trigger', async (c) => {
  const userId = 'default';

  const deliveryService = new BoccoDeliveryService(c.env.DB, c.env.OPENAI_API_KEY);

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
  const today = new Date().toISOString().split('T')[0];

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
  const today = new Date().toISOString().split('T')[0];

  await c.env.DB.prepare(
    'DELETE FROM daily_delivery_status WHERE user_id = ? AND delivery_date = ?'
  )
    .bind(userId, today)
    .run();

  return c.json({ success: true, message: `Reset delivery status for ${today}` });
});

// POST /api/webhook/bocco/radar - BOCCO radar webhook receiver
webhookRoutes.post('/bocco/radar', async (c) => {
  // Validate webhook secret (sent by BOCCO when registering webhook)
  const webhookSecret = c.req.header('X-Bocco-Webhook-Secret');
  console.log('Webhook secret received:', webhookSecret);
  console.log('Webhook secret expected:', c.env.BOCCO_WEBHOOK_SECRET);
  console.log('Match:', webhookSecret === c.env.BOCCO_WEBHOOK_SECRET);
  if (webhookSecret !== c.env.BOCCO_WEBHOOK_SECRET) {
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

  // Execute delivery in background
  const deliveryPromise = deliveryService.executeDelivery(userId).catch((error) => {
    console.error('Radar-triggered delivery error:', error);
  });

  c.executionCtx.waitUntil(deliveryPromise);

  return c.json({ success: true, message: 'Delivery triggered' });
});
