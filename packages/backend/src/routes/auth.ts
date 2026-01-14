import { Hono } from 'hono';
import type { Env } from '../index';

export const authRoutes = new Hono<{ Bindings: Env }>();

// GET /api/auth/feedly - Start Feedly OAuth flow
authRoutes.get('/feedly', async (c) => {
  const clientId = c.env.FEEDLY_CLIENT_ID;
  const redirectUri = c.env.FEEDLY_REDIRECT_URI;

  const authUrl = new URL('https://cloud.feedly.com/v3/auth/auth');
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('scope', 'https://cloud.feedly.com/subscriptions');

  return c.redirect(authUrl.toString());
});

// GET /api/auth/feedly/callback - Feedly OAuth callback
authRoutes.get('/feedly/callback', async (c) => {
  const code = c.req.query('code');
  if (!code) {
    return c.json({ error: 'Authorization code not provided' }, 400);
  }

  try {
    const tokenResponse = await fetch('https://cloud.feedly.com/v3/auth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code,
        client_id: c.env.FEEDLY_CLIENT_ID,
        client_secret: c.env.FEEDLY_CLIENT_SECRET,
        redirect_uri: c.env.FEEDLY_REDIRECT_URI,
      }),
    });

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text();
      return c.json({ error: 'Failed to exchange code', details: errorText }, 400);
    }

    const tokenData = (await tokenResponse.json()) as {
      access_token: string;
      refresh_token: string;
      id: string;
    };

    // For prototype, we use a single user with id 'default'
    const userId = 'default';
    const now = new Date().toISOString();

    // Upsert user with Feedly tokens
    await c.env.DB.prepare(
      `INSERT INTO users (id, feedly_access_token, feedly_refresh_token, feedly_user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         feedly_access_token = excluded.feedly_access_token,
         feedly_refresh_token = excluded.feedly_refresh_token,
         feedly_user_id = excluded.feedly_user_id,
         updated_at = excluded.updated_at`
    )
      .bind(userId, tokenData.access_token, tokenData.refresh_token, tokenData.id, now, now)
      .run();

    // Redirect to frontend settings page
    return c.redirect('http://localhost:3000/settings?connected=true');
  } catch (error) {
    console.error('OAuth callback error:', error);
    return c.json({ error: 'Internal server error' }, 500);
  }
});
