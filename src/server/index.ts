import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { isLlmConfigured } from './agent/llm.js';
import { config } from './config.js';
import { getDb } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { ensureDemoUser } from './lib/auth.js';
import { orderSimulator } from './lib/simulator.js';
import { handleMcpRequest } from './mcp/server.js';
import { authRouter } from './routes/auth.js';
import { chatRouter } from './routes/chat.js';
import { commerceRouter } from './routes/commerce.js';
import { evalRouter } from './routes/eval.js';
import { CommerceError } from './services/commerce.js';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: true,
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'Mcp-Session-Id', 'Accept'],
      exposedHeaders: ['Mcp-Session-Id'],
    }),
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', async (_req, res) => {
    const db = await getDb();
    const restCount = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM restaurants');
    const dishCount = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM dishes');
    res.json({
      status: 'ok',
      service: 'twiggy-genie',
      db_dialect: db.dialect,
      restaurants: Number(restCount?.cnt ?? 0),
      dishes: Number(dishCount?.cnt ?? 0),
      llm_configured: isLlmConfigured(),
      llm_provider: config.llmProvider,
      llm_model: config.llmProvider === 'gemini' ? config.geminiModel : config.openaiCompatModel,
      mcp_endpoint: '/mcp',
      timestamp: new Date().toISOString(),
    });
  });

  // Required automated evaluation token contract
  app.use('/api/eval', evalRouter);

  // Auth & profile routes
  app.use('/api/auth', authRouter);

  // Commerce REST API
  app.use('/api', commerceRouter);

  // Streaming Genie Agent chat endpoint
  app.use('/api/chat', chatRouter);

  // Official Streamable HTTP MCP Server (authenticated per user via Bearer token)
  app.all('/mcp', (req, res) => {
    handleMcpRequest(req, res).catch((err) => {
      console.error('[MCP] Unhandled error:', err);
      if (!res.headersSent) {
        res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
      }
    });
  });

  // Serve built React Spatial UI in production
  const webDist = path.resolve(process.cwd(), 'dist', 'web');
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get(/^(?!\/api(?:\/|$)|\/mcp(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  // Unified error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof CommerceError) {
      res.status(err.status).json({
        error: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      });
      return;
    }
    console.error('[Server Error]', err);
    res.status(500).json({
      error: 'INTERNAL_ERROR',
      message: err instanceof Error ? err.message : 'Internal server error',
    });
  });

  return app;
}

export async function startServer() {
  const db = await getDb();
  const seeded = await seedDatabase(db);
  await ensureDemoUser();
  const resumed = await orderSimulator.resumeActiveOrders();

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(
      `\n🧞 Twiggy Genie running on http://localhost:${config.port}\n` +
        `   • DB: ${db.dialect} (${seeded.restaurants} restaurants, ${seeded.dishes} dishes)\n` +
        `   • Resumed orders: ${resumed}\n` +
        `   • MCP: http://localhost:${config.port}/mcp (Streamable HTTP + Bearer auth)\n` +
        `   • Eval Token: POST http://localhost:${config.port}/api/eval/token\n` +
        `   • LLM: ${config.llmProvider} (${isLlmConfigured() ? 'configured' : 'API key missing'})\n`,
    );
  });
  return server;
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('index.ts') || process.argv[1].endsWith('index.js'));

if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Fatal startup error:', err);
    process.exit(1);
  });
}
