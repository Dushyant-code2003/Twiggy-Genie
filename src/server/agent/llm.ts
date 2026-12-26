import { GoogleGenAI, Type, type Content, type FunctionDeclaration, type Schema } from '@google/genai';
import { config } from '../config.js';

export interface UnifiedToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface UnifiedToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface UnifiedMessage {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: UnifiedToolCall[];
  tool_call_id?: string;
  tool_name?: string;
  tool_result?: Record<string, unknown>;
  /** Raw Gemini model parts preserved losslessly across multi-step tool calls (e.g. thoughtSignature). */
  raw_gemini_parts?: Content['parts'];
}

export interface LlmResponse {
  text: string;
  tool_calls: UnifiedToolCall[];
  raw_gemini_parts?: Content['parts'];
  usage: {
    input_tokens: number;
    output_tokens: number;
    estimated_cost_usd: number;
  };
  provider: string;
  model: string;
}

export function isLlmConfigured(): boolean {
  if (config.llmProvider === 'openai_compatible') {
    return Boolean(config.openaiCompatApiKey && config.openaiCompatApiKey !== 'your_api_key_here');
  }
  return Boolean(config.geminiApiKey && config.geminiApiKey !== 'your_gemini_api_key_here');
}

function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  // Approximate public pricing (USD per 1M tokens) for honest eval cost reporting.
  const lower = model.toLowerCase();
  let inPerM = 0.15;
  let outPerM = 0.6;
  if (lower.includes('gemini-3.5-flash-lite')) {
    inPerM = 0.1;
    outPerM = 0.4;
  } else if (lower.includes('gemini-2.5-flash')) {
    inPerM = 0.3;
    outPerM = 2.5;
  } else if (lower.includes('gemini-2.0-flash') || lower.includes('gemini-1.5-flash')) {
    inPerM = 0.1;
    outPerM = 0.4;
  } else if (lower.includes('gemini-2.5-pro') || lower.includes('gpt-4o')) {
    inPerM = 1.25;
    outPerM = 10.0;
  } else if (lower.includes('llama-3.3')) {
    inPerM = 0.59;
    outPerM = 0.79;
  }
  return Number(((inputTokens / 1_000_000) * inPerM + (outputTokens / 1_000_000) * outPerM).toFixed(6));
}

function jsonSchemaToGeminiSchema(schema: Record<string, unknown>): Schema {
  const t = String(schema.type || 'object').toLowerCase();
  if (t === 'object') {
    const props: Record<string, Schema> = {};
    const rawProps = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
    for (const [k, v] of Object.entries(rawProps)) {
      props[k] = jsonSchemaToGeminiSchema(v);
    }
    const result: Schema = { type: Type.OBJECT, properties: props };
    if (Array.isArray(schema.required) && schema.required.length > 0) {
      result.required = schema.required.map(String);
    }
    if (schema.description) result.description = String(schema.description);
    return result;
  }
  if (t === 'array') {
    return {
      type: Type.ARRAY,
      items: jsonSchemaToGeminiSchema((schema.items ?? { type: 'string' }) as Record<string, unknown>),
      ...(schema.description ? { description: String(schema.description) } : {}),
    };
  }
  if (t === 'integer') {
    return { type: Type.INTEGER, ...(schema.description ? { description: String(schema.description) } : {}) };
  }
  if (t === 'number') {
    return { type: Type.NUMBER, ...(schema.description ? { description: String(schema.description) } : {}) };
  }
  if (t === 'boolean') {
    return { type: Type.BOOLEAN, ...(schema.description ? { description: String(schema.description) } : {}) };
  }
  return {
    type: Type.STRING,
    ...(schema.description ? { description: String(schema.description) } : {}),
    ...(Array.isArray(schema.enum) ? { enum: schema.enum.map(String) } : {}),
  };
}

export async function callLlmWithTools(
  systemPrompt: string,
  messages: UnifiedMessage[],
  tools: UnifiedToolDef[],
  onTextChunk?: (chunk: string) => void,
): Promise<LlmResponse> {
  if (!isLlmConfigured()) {
    throw new Error(
      'LLM API key is not configured. Set GEMINI_API_KEY (or OPENAI_COMPAT_API_KEY with LLM_PROVIDER=openai_compatible) in your .env file.',
    );
  }

  if (config.llmProvider === 'openai_compatible') {
    const res = await callOpenAiCompatible(systemPrompt, messages, tools);
    if (res.tool_calls.length === 0 && res.text && onTextChunk) onTextChunk(res.text);
    return res;
  }
  return callGemini(systemPrompt, messages, tools, onTextChunk);
}

async function callGemini(
  systemPrompt: string,
  messages: UnifiedMessage[],
  tools: UnifiedToolDef[],
  onTextChunk?: (chunk: string) => void,
): Promise<LlmResponse> {
  const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });

  const functionDeclarations: FunctionDeclaration[] = tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: jsonSchemaToGeminiSchema(t.inputSchema),
  }));

  const contents: Content[] = [];
  for (const msg of messages) {
    if (msg.role === 'user') {
      contents.push({ role: 'user', parts: [{ text: msg.content }] });
    } else if (msg.role === 'assistant') {
      if (msg.raw_gemini_parts && msg.raw_gemini_parts.length > 0) {
        contents.push({ role: 'model', parts: msg.raw_gemini_parts });
      } else {
        const parts: Content['parts'] = [];
        if (msg.content) parts.push({ text: msg.content });
        if (msg.tool_calls && msg.tool_calls.length > 0) {
          for (const tc of msg.tool_calls) {
            parts.push({ functionCall: { name: tc.name, args: tc.args } });
          }
        }
        contents.push({ role: 'model', parts });
      }
    } else if (msg.role === 'tool') {
      const last = contents[contents.length - 1];
      const part = {
        functionResponse: {
          name: msg.tool_name || 'tool',
          response: msg.tool_result ?? { output: msg.content },
        },
      };
      if (last && last.role === 'user' && last.parts?.some((p) => 'functionResponse' in p)) {
        last.parts.push(part);
      } else {
        contents.push({ role: 'user', parts: [part] });
      }
    }
  }

  let rawParts: Content['parts'] = [];
  let text = '';
  let calls: UnifiedToolCall[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let lastErr: unknown;

  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      if (onTextChunk) {
        // TRUE token-by-token streaming directly from Gemini API (G1)
        const stream = await ai.models.generateContentStream({
          model: config.geminiModel,
          contents,
          config: {
            systemInstruction: systemPrompt,
            temperature: 0.2,
            tools: functionDeclarations.length > 0 ? [{ functionDeclarations }] : undefined,
          },
        });
        const collectedParts: NonNullable<Content['parts']> = [];
        const collectedCalls: UnifiedToolCall[] = [];
        let streamedText = '';
        let callIdx = 0;

        for await (const chunk of stream) {
          const chunkParts = chunk.candidates?.[0]?.content?.parts ?? [];
          for (const part of chunkParts) {
            collectedParts.push(part);
            if ('text' in part && typeof part.text === 'string' && part.text.length > 0) {
              streamedText += part.text;
              onTextChunk(part.text);
            }
          }
          for (const fc of chunk.functionCalls ?? []) {
            collectedCalls.push({
              id: fc.id || `call_${Date.now()}_${callIdx++}`,
              name: fc.name || 'unknown',
              args: (fc.args ?? {}) as Record<string, unknown>,
            });
          }
          if (chunk.usageMetadata) {
            inputTokens = chunk.usageMetadata.promptTokenCount ?? inputTokens;
            outputTokens = chunk.usageMetadata.candidatesTokenCount ?? outputTokens;
          }
        }
        rawParts = collectedParts;
        text = streamedText.trim();
        calls = collectedCalls;
      } else {
        const response = await ai.models.generateContent({
          model: config.geminiModel,
          contents,
          config: {
            systemInstruction: systemPrompt,
            temperature: 0.2,
            tools: functionDeclarations.length > 0 ? [{ functionDeclarations }] : undefined,
          },
        });
        rawParts = response.candidates?.[0]?.content?.parts ?? [];
        text = rawParts
          .map((p) => ('text' in p && typeof p.text === 'string' ? p.text : ''))
          .join('')
          .trim();
        calls = (response.functionCalls ?? []).map((fc, idx) => ({
          id: fc.id || `call_${Date.now()}_${idx}`,
          name: fc.name || 'unknown',
          args: (fc.args ?? {}) as Record<string, unknown>,
        }));
        inputTokens = response.usageMetadata?.promptTokenCount ?? 0;
        outputTokens = response.usageMetadata?.candidatesTokenCount ?? 0;
      }
      break;
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable = /\b(429|500|502|503|504|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand)\b/i.test(msg);
      if (!retryable || attempt === 4) throw err;
      const serverDelayMatch = /retry\s+in\s+([\d.]+)s/i.exec(msg) || /"retryDelay"\s*:\s*"(\d+)s"/i.exec(msg);
      const maxDelayMs = onTextChunk ? 20_000 : 70_000;
      const delayMs = serverDelayMatch
        ? Math.min(maxDelayMs, Math.ceil((Number(serverDelayMatch[1]) + 1.5) * 1000))
        : 2000 * attempt;
      console.warn(`[LLM] Transient error (attempt ${attempt}/4), retrying in ${Math.round(delayMs / 1000)}s...`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  if (!rawParts.length && !text && !calls.length && lastErr) throw lastErr;

  return {
    text,
    tool_calls: calls,
    raw_gemini_parts: rawParts,
    usage: {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      estimated_cost_usd: estimateCostUsd(config.geminiModel, inputTokens, outputTokens),
    },
    provider: 'gemini',
    model: config.geminiModel,
  };
}

async function callOpenAiCompatible(
  systemPrompt: string,
  messages: UnifiedMessage[],
  tools: UnifiedToolDef[],
): Promise<LlmResponse> {
  const apiMessages: Array<Record<string, unknown>> = [{ role: 'system', content: systemPrompt }];
  for (const m of messages) {
    if (m.role === 'user') {
      apiMessages.push({ role: 'user', content: m.content });
    } else if (m.role === 'assistant') {
      const entry: Record<string, unknown> = { role: 'assistant', content: m.content || null };
      if (m.tool_calls && m.tool_calls.length > 0) {
        entry.tool_calls = m.tool_calls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.args) },
        }));
      }
      apiMessages.push(entry);
    } else if (m.role === 'tool') {
      apiMessages.push({
        role: 'tool',
        tool_call_id: m.tool_call_id,
        content: m.content,
      });
    }
  }

  const endpoint = `${config.openaiCompatBaseUrl.replace(/\/+$/, '')}/chat/completions`;
  const res = await fetch(endpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(45_000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.openaiCompatApiKey}`,
    },
    body: JSON.stringify({
      model: config.openaiCompatModel,
      temperature: 0.2,
      messages: apiMessages,
      tools: tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.inputSchema,
        },
      })),
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`LLM API error (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
      };
    }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const message = data.choices?.[0]?.message;
  const tool_calls: UnifiedToolCall[] = (message?.tool_calls ?? []).map((tc) => {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(tc.function.arguments || '{}');
    } catch {
      args = {};
    }
    return { id: tc.id, name: tc.function.name, args };
  });

  const inputTokens = data.usage?.prompt_tokens ?? 0;
  const outputTokens = data.usage?.completion_tokens ?? 0;

  return {
    text: message?.content ?? '',
    tool_calls,
    usage: {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      estimated_cost_usd: estimateCostUsd(config.openaiCompatModel, inputTokens, outputTokens),
    },
    provider: 'openai_compatible',
    model: config.openaiCompatModel,
  };
}
