import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);
const DEFAULT_MODEL = 'gemini-helium';
const PORT = Number(process.env.PORT) || 3000;

interface ChatMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

const app = express();
app.use(express.json({ limit: '1mb' }));

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.post('/api/chat', async (req, res) => {
  try {
    const ai = getAiClient();
    if (!ai) {
      res.status(403).json({
        error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to chat with Oakridge Hall characters.',
      });
      return;
    }

    const body = req.body as {
      model?: unknown;
      messages?: unknown;
      systemInstruction?: unknown;
    };

    const requestedModel = typeof body?.model === 'string' ? body.model : DEFAULT_MODEL;
    if (!ALLOWED_MODELS.has(requestedModel)) {
      res.status(400).json({ error: `Unsupported model: ${requestedModel}` });
      return;
    }

    if (!Array.isArray(body?.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'messages must be a non-empty array.' });
      return;
    }

    const cleanedMessages: ChatMessageInput[] = [];
    for (const raw of body.messages.slice(-24)) {
      if (!raw || typeof raw !== 'object') continue;
      const role = (raw as { role?: unknown }).role;
      const text = (raw as { text?: unknown }).text;
      if ((role === 'user' || role === 'assistant') && typeof text === 'string' && text.trim()) {
        cleanedMessages.push({ role, text: text.trim().slice(0, 2000) });
      }
    }

    if (cleanedMessages.length === 0) {
      res.status(400).json({ error: 'At least one non-empty message is required.' });
      return;
    }

    const systemInstruction =
      typeof body?.systemInstruction === 'string'
        ? body.systemInstruction.trim().slice(0, 3000)
        : 'You are a character from Oakridge Hall Room 204 Physics Classroom. Stay in character and reply concisely.';

    const inputSteps = cleanedMessages.map((msg) => ({
      type: msg.role === 'user' ? ('user_input' as const) : ('model_output' as const),
      content: [{ type: 'text' as const, text: msg.text }],
    }));

    // Using the modern Interactions API with stateless replay (`store: false`).
    const interaction = await (ai as unknown as {
      interactions: {
        create: (params: Record<string, unknown>) => Promise<{ output_text?: string }>;
      };
    }).interactions.create({
      model: requestedModel,
      input: inputSteps,
      system_instruction: systemInstruction,
      store: false,
    });

    const replyText = typeof interaction.output_text === 'string' ? interaction.output_text.trim() : '';
    if (!replyText) {
      res.status(502).json({ error: 'The model returned an empty response. Please try again.' });
      return;
    }

    res.json({ text: replyText, model: requestedModel });
  } catch (err) {
    const anyErr = err as { status?: number; code?: number; message?: string };
    const status =
      typeof anyErr?.status === 'number' && anyErr.status >= 400 && anyErr.status < 600
        ? anyErr.status
        : typeof anyErr?.code === 'number' && anyErr.code >= 400 && anyErr.code < 600
          ? anyErr.code
          : 500;
    const message = anyErr?.message || 'Unexpected error contacting the character service.';
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output missing. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Oakridge Hall server listening on http://localhost:${PORT}`);
  });
}

void startServer();
