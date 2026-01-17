import { Hono } from 'hono';
import type { Env } from '../index';
import type { User } from '../types';
import { BoccoDeliveryService } from '../services/bocco';

export const userRoutes = new Hono<{ Bindings: Env }>();

// GET /api/user/settings - Get user settings
userRoutes.get('/settings', async (c) => {
  const userId = 'default';

  const user = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<User>();

  if (!user) {
    return c.json({ error: 'User not found' }, 404);
  }

  return c.json({
    id: user.id,
    feedlyConnected: !!user.feedly_access_token,
    feedlyUserId: user.feedly_user_id,
    boccoConfigured: !!user.bocco_access_token && !!user.bocco_room_id,
    deliveryStartHour: user.delivery_start_hour,
    deliveryEndHour: user.delivery_end_hour,
    markFeedlyRead: user.mark_feedly_read === 1,
  });
});

// PUT /api/user/settings - Update user settings
userRoutes.put('/settings', async (c) => {
  const userId = 'default';
  const body = await c.req.json<{
    feedly_user_id?: string;
    feedly_access_token?: string;
    feedly_refresh_token?: string;
    bocco_access_token?: string;
    bocco_refresh_token?: string;
    bocco_room_id?: string;
    delivery_start_hour?: number;
    delivery_end_hour?: number;
    mark_feedly_read?: boolean;
  }>();

  const now = new Date().toISOString();

  // Build dynamic update query
  const updates: string[] = [];
  const values: (string | number)[] = [];

  if (body.feedly_user_id !== undefined) {
    updates.push('feedly_user_id = ?');
    values.push(body.feedly_user_id);
  }
  if (body.feedly_access_token !== undefined) {
    updates.push('feedly_access_token = ?');
    values.push(body.feedly_access_token);
  }
  if (body.feedly_refresh_token !== undefined) {
    updates.push('feedly_refresh_token = ?');
    values.push(body.feedly_refresh_token);
  }
  if (body.bocco_access_token !== undefined) {
    updates.push('bocco_access_token = ?');
    values.push(body.bocco_access_token);
  }
  if (body.bocco_refresh_token !== undefined) {
    updates.push('bocco_refresh_token = ?');
    values.push(body.bocco_refresh_token);
  }
  if (body.bocco_room_id !== undefined) {
    updates.push('bocco_room_id = ?');
    values.push(body.bocco_room_id);
  }
  if (body.delivery_start_hour !== undefined) {
    updates.push('delivery_start_hour = ?');
    values.push(body.delivery_start_hour);
  }
  if (body.delivery_end_hour !== undefined) {
    updates.push('delivery_end_hour = ?');
    values.push(body.delivery_end_hour);
  }
  if (body.mark_feedly_read !== undefined) {
    updates.push('mark_feedly_read = ?');
    values.push(body.mark_feedly_read ? 1 : 0);
  }

  if (updates.length === 0) {
    return c.json({ error: 'No fields to update' }, 400);
  }

  updates.push('updated_at = ?');
  values.push(now);
  values.push(userId);

  await c.env.DB.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`)
    .bind(...values)
    .run();

  return c.json({ success: true });
});

// GET /api/user/bocco/rooms - Get BOCCO rooms
userRoutes.get('/bocco/rooms', async (c) => {
  const userId = 'default';

  const user = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<User>();

  if (!user) {
    return c.json({ error: 'User not found' }, 404);
  }

  if (!user.bocco_access_token) {
    return c.json({ error: 'BOCCO access token not configured' }, 400);
  }

  const boccoService = new BoccoDeliveryService(c.env.DB, c.env.OPENAI_API_KEY);

  try {
    const rooms = await boccoService.getRooms(user.bocco_access_token);
    return c.json({ rooms, currentRoomId: user.bocco_room_id });
  } catch (error) {
    return c.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch rooms' },
      500
    );
  }
});
