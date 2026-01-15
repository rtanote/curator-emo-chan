import { Hono } from 'hono';
import type { Env } from '../index';
import { BoccoDeliveryService } from '../services/bocco';
import type { DeliveryLog, User } from '../types';

export const deliveryRoutes = new Hono<{ Bindings: Env }>();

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

// POST /api/webhook/bocco/radar - BOCCO radar webhook receiver
deliveryRoutes.post('/webhook/bocco/radar', async (c) => {
  // Validate webhook secret
  const webhookSecret = c.req.header('X-Bocco-Webhook-Secret');
  if (webhookSecret !== c.env.BOCCO_WEBHOOK_SECRET) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const body = await c.req.json<{
    room_id: string;
    event_type: string;
    timestamp: string;
  }>();

  if (body.event_type !== 'radar_detected') {
    return c.json({ success: true, message: 'Event type ignored' });
  }

  const userId = 'default';

  // Check if user settings match this room
  const user = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?')
    .bind(userId)
    .first<User>();

  if (!user || user.bocco_room_id !== body.room_id) {
    return c.json({ error: 'Room not configured' }, 400);
  }

  // Check delivery time window
  const now = new Date();
  const currentHour = now.getHours();
  if (currentHour < user.delivery_start_hour || currentHour >= user.delivery_end_hour) {
    return c.json({ success: true, message: 'Outside delivery window' });
  }

  // Check if already delivered today
  const deliveryService = new BoccoDeliveryService(c.env.DB, c.env.OPENAI_API_KEY);
  const alreadyDelivered = await deliveryService.isDeliveredToday(userId);

  if (alreadyDelivered) {
    return c.json({ success: true, message: 'Already delivered today' });
  }

  // Execute delivery
  try {
    const result = await deliveryService.executeDelivery(userId);
    return c.json({ success: true, result });
  } catch (error) {
    console.error('Radar-triggered delivery error:', error);
    return c.json({ error: 'Failed to execute delivery' }, 500);
  }
});
