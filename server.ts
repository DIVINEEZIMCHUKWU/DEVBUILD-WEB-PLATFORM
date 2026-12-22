import express from 'express';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import './src/server/db.ts';
import { attachAuth, verifyCsrf } from './src/server/auth.ts';
import { setupWebSocketServer } from './src/server/realtime.ts';
import authRoutes from './src/server/routes/authRoutes.ts';
import onboardingRoutes from './src/server/routes/onboardingRoutes.ts';
import memberRoutes from './src/server/routes/memberRoutes.ts';
import projectRoutes from './src/server/routes/projectRoutes.ts';
import messagingRoutes from './src/server/routes/messagingRoutes.ts';
import communityRoutes from './src/server/routes/communityRoutes.ts';
import adminRoutes from './src/server/routes/adminRoutes.ts';
import assistantRoutes from './src/server/routes/assistantRoutes.ts';
import githubRoutes, { handleGitHubWebhook } from './src/server/routes/githubRoutes.ts';

dotenv.config();

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);

  // GitHub webhooks require the raw request body for HMAC-SHA256 verification (before express.json & CSRF)
  app.post('/api/github/webhook', express.raw({ type: 'application/json', limit: '2mb' }), handleGitHubWebhook);

  app.use(express.json({ limit: '4mb' }));

  // Attach authenticated user from HttpOnly session cookie or Bearer header
  app.use('/api', attachAuth);
  app.use('/api', verifyCsrf);

  // Mount API routes
  app.use('/api', authRoutes);
  app.use('/api', onboardingRoutes);
  app.use('/api', memberRoutes);
  app.use('/api', projectRoutes);
  app.use('/api', messagingRoutes);
  app.use('/api', communityRoutes);
  app.use('/api', assistantRoutes);
  app.use('/api', githubRoutes);
  app.use('/api/admin', adminRoutes);

  // API 404 handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const server = http.createServer(app);
  setupWebSocketServer(server);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distPath, 'index.html');
    app.use(express.static(distPath));

    // Ensure OAuth callback always serves the SPA entry with caching disabled
    app.get('/auth/callback', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(indexHtml);
    });

    // Express 4/5-compatible SPA fallback for client-side routes (never intercept /api or missing static assets)
    app.use((req, res, next) => {
      if (req.method !== 'GET') {
        next();
        return;
      }
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      if (path.extname(req.path)) {
        res.status(404).send('Not found');
        return;
      }
      res.sendFile(indexHtml);
    });
  }

  server.listen(port, '0.0.0.0', () => {
    console.log(`DevBuild server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DevBuild server:', err);
  process.exit(1);
});
