import { Router } from 'express';
import { z } from 'zod';
import { runGenieTurn } from '../agent/genie.js';
import { isLlmConfigured } from '../agent/llm.js';
import { viewCart } from '../services/commerce.js';
import { requireAuth, type AuthenticatedRequest } from './middleware.js';

export const chatRouter = Router();

const chatSchema = z.object({
  message: z.string().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      }),
    )
    .default([]),
});

/** G1: Streaming Genie chat endpoint over SSE with readable MCP tool traces. */
chatRouter.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', message: 'Message is required.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  if (!isLlmConfigured()) {
    send('error', {
      code: 'LLM_NOT_CONFIGURED',
      message:
        'No LLM API key is configured on the server yet. Set GEMINI_API_KEY in .env (or OPENAI_COMPAT_API_KEY with LLM_PROVIDER=openai_compatible) and restart the server. You can still browse menus, manage your cart, and connect Claude Desktop/Cursor to /mcp right now!',
    });
    res.end();
    return;
  }

  try {
    const result = await runGenieTurn(req.user!, parsed.data.history, parsed.data.message, {
      onToolStart: (trace) => send('tool_start', trace),
      onToolEnd: (trace) => send('tool_end', trace),
      onTextChunk: (chunk) => send('token', { text: chunk }),
      onPreview: (preview) => send('preview', preview),
      onOrder: (order) => send('order', order),
    });

    const latestCart = await viewCart(req.user!);
    send('cart', latestCart);
    send('done', {
      reply: result.reply,
      tool_traces: result.tool_traces,
      preview: result.preview,
      order: result.order,
      metrics: result.metrics,
    });
  } catch (err) {
    console.error('[Chat] Error:', err);
    send('error', {
      code: 'AGENT_ERROR',
      message: err instanceof Error ? err.message : 'Something went wrong while running Genie.',
    });
  } finally {
    res.end();
  }
});
