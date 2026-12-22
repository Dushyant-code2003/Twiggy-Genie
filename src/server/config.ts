import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL || '',
  sqlitePath: process.env.SQLITE_PATH || path.resolve(process.cwd(), 'data', 'twiggy.db'),
  llmProvider: (process.env.LLM_PROVIDER || 'gemini') as 'gemini' | 'openai_compatible',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  openaiCompatBaseUrl: process.env.OPENAI_COMPAT_BASE_URL || 'https://api.groq.com/openai/v1',
  openaiCompatApiKey: process.env.OPENAI_COMPAT_API_KEY || '',
  openaiCompatModel: process.env.OPENAI_COMPAT_MODEL || 'llama-3.3-70b-versatile',
  simulatorStepMs: Number(process.env.SIMULATOR_STEP_MS || 6000),
  confirmationTtlSeconds: Number(process.env.CONFIRMATION_TTL_SECONDS || 300),
  publicBaseUrl: process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 3000}`,
  datasetDir: path.resolve(process.cwd(), 'dataset', 'twiggy_genie_v1'),
};
