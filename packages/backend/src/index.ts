import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { authRoutes } from './routes/auth';
import { feedsRoutes } from './routes/feeds';
import { categoriesRoutes } from './routes/categories';
import { deliveryRoutes } from './routes/delivery';
import { userRoutes } from './routes/user';
import { shortUrlRoutes } from './routes/shortUrl';

export type Env = {
  DB: D1Database;
  FEEDLY_CLIENT_ID: string;
  FEEDLY_CLIENT_SECRET: string;
  FEEDLY_REDIRECT_URI: string;
  OPENAI_API_KEY: string;
  BOCCO_WEBHOOK_SECRET: string;
  APP_BASE_URL: string;
  SHORT_URL_DOMAIN: string;
};

const app = new Hono<{ Bindings: Env }>();

// Middleware
app.use('*', logger());
app.use(
  '*',
  cors({
    origin: ['http://localhost:3000', 'http://localhost:3001'],
    credentials: true,
  })
);

// Health check
app.get('/', (c) => {
  return c.json({ status: 'ok', message: 'BOCCO News Curator API' });
});

// Routes
app.route('/api/auth', authRoutes);
app.route('/api/user', userRoutes);
app.route('/api/feeds', feedsRoutes);
app.route('/api/categories', categoriesRoutes);
app.route('/api/delivery', deliveryRoutes);
app.route('/r', shortUrlRoutes);

export default app;
