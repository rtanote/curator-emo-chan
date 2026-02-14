import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { feedsRoutes } from './routes/feeds';
import { categoriesRoutes } from './routes/categories';
import { deliveryRoutes, webhookRoutes } from './routes/delivery';
import { userRoutes } from './routes/user';
import { shortUrlRoutes } from './routes/shortUrl';
import { BoccoDeliveryService } from './services/bocco';

/**
 * Get current date string in JST (YYYY-MM-DD format)
 */
function getJSTDateString(): string {
  const now = new Date();
  const jstOffset = 9 * 60 * 60 * 1000; // JST is UTC+9
  const jstDate = new Date(now.getTime() + jstOffset);
  return jstDate.toISOString().split('T')[0];
}

export type Env = {
  DB: D1Database;
  OPENAI_API_KEY: string;
  BOCCO_WEBHOOK_SECRET: string;
  APP_BASE_URL: string;
  SHORT_URL_DOMAIN: string;
  API_KEY: string;
  ALLOWED_ORIGINS: string;
};

const app = new Hono<{ Bindings: Env }>();

// Middleware
app.use('*', logger());
app.use(
  '*',
  cors({
    origin: (origin, c) => {
      const allowed = (c.env.ALLOWED_ORIGINS || 'http://localhost:3000,http://localhost:3001')
        .split(',')
        .map((s: string) => s.trim());
      return allowed.includes(origin) ? origin : allowed[0];
    },
    credentials: true,
  })
);

// API Key authentication middleware for /api/* routes (except webhooks)
app.use('/api/*', async (c, next) => {
  // Skip API Key authentication for webhook endpoints (they use their own secret)
  if (c.req.path.startsWith('/api/webhook/')) {
    return next();
  }

  const apiKey = c.req.header('X-API-Key');
  const expectedKey = c.env.API_KEY;

  if (!expectedKey) {
    console.error('API_KEY environment variable is not set');
    return c.json({ error: 'Server configuration error' }, 500);
  }

  if (!apiKey || apiKey !== expectedKey) {
    return c.json({ error: 'Unauthorized: Invalid or missing API key' }, 401);
  }

  await next();
});

// Health check
app.get('/', (c) => {
  return c.json({ status: 'ok', message: 'BOCCO News Curator API' });
});

app.get('/health', async (c) => {
  try {
    // Check DB connectivity
    await c.env.DB.prepare('SELECT 1').first();
    return c.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      services: {
        database: 'ok',
      },
    });
  } catch (error) {
    return c.json(
      {
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
        services: {
          database: 'error',
        },
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      500
    );
  }
});

// Routes
app.route('/api/user', userRoutes);
app.route('/api/feeds', feedsRoutes);
app.route('/api/categories', categoriesRoutes);
app.route('/api/delivery', deliveryRoutes);
app.route('/api/webhook', webhookRoutes);
app.route('/r', shortUrlRoutes);

// Scheduled event handler for Cloudflare Workers Cron
async function scheduled(
  _event: ScheduledEvent,
  env: Env,
  _ctx: ExecutionContext
): Promise<void> {
  const deliveryService = new BoccoDeliveryService(env.DB, env.OPENAI_API_KEY);

  // Get current hour in JST
  const now = new Date();
  const jstHour = (now.getUTCHours() + 9) % 24;

  console.log(`Cron triggered at ${now.toISOString()} (JST hour: ${jstHour})`);

  if (jstHour >= 5 && jstHour < 7) {
    // Early morning: Pre-generate delivery content (05:55 JST)
    console.log('Running pre-generation job...');
    try {
      const count = await deliveryService.preGenerateDelivery('default');
      console.log(`Pre-generation complete: ${count} deliveries generated`);
    } catch (error) {
      console.error('Pre-generation failed:', error);
    }
  } else if (jstHour === 23) {
    // Late night: Daily cleanup (23:59 JST)
    console.log('Running daily cleanup job...');
    try {
      const today = getJSTDateString();
      // Clean up old pending deliveries (older than 7 days)
      await env.DB.prepare(
        `DELETE FROM pending_deliveries WHERE delivery_date < date(?, '-7 days')`
      )
        .bind(today)
        .run();
      console.log('Daily cleanup complete');
    } catch (error) {
      console.error('Daily cleanup failed:', error);
    }
  }
}

export default {
  fetch: app.fetch,
  scheduled,
};
