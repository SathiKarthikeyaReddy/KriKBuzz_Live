import type { AppConfig } from '../config.js';

export type ResolvedAiProvider = 'gemini' | 'groq' | 'openrouter' | 'openai' | 'custom' | 'none';

export interface AiCompletionRequest {
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
  temperature?: number;
  jsonMode?: boolean;
}

export interface AiCompletionResponse {
  text: string;
  provider: ResolvedAiProvider;
  model: string;
}

export interface AiProvider {
  readonly name: ResolvedAiProvider;
  readonly model: string;
  readonly enabled: boolean;
  complete(request: AiCompletionRequest): Promise<AiCompletionResponse>;
}

class NoopAiProvider implements AiProvider {
  readonly name = 'none' as const;
  readonly model = 'deterministic-local';
  readonly enabled = false;

  async complete(): Promise<AiCompletionResponse> {
    throw new Error('No external AI provider configured');
  }
}

class GeminiProvider implements AiProvider {
  readonly name = 'gemini' as const;
  readonly enabled = true;

  constructor(
    private apiKey: string,
    public readonly model: string,
    private timeoutMs: number
  ) {}

  async complete(request: AiCompletionRequest): Promise<AiCompletionResponse> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const generationConfig: Record<string, unknown> = {
        temperature: request.temperature ?? 0.2,
        maxOutputTokens: request.maxTokens ?? 256,
      };
      if (request.jsonMode) {
        generationConfig.responseMimeType = 'application/json';
      }
      if (this.model.startsWith('gemini-3')) {
        generationConfig.thinkingConfig = { thinkingLevel: 'minimal' };
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: request.systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: request.userPrompt }],
            },
          ],
          generationConfig,
        }),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Gemini API ${res.status}: ${body.slice(0, 200)}`);
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';
      if (!text) {
        throw new Error('Gemini returned empty response');
      }
      return { text, provider: this.name, model: this.model };
    } finally {
      clearTimeout(timer);
    }
  }
}

class OpenAiCompatibleProvider implements AiProvider {
  readonly enabled = true;

  constructor(
    public readonly name: 'groq' | 'openrouter' | 'openai' | 'custom',
    private baseUrl: string,
    private apiKey: string,
    public readonly model: string,
    private timeoutMs: number,
    private extraHeaders: Record<string, string> = {}
  ) {}

  async complete(request: AiCompletionRequest): Promise<AiCompletionResponse> {
    const endpoint = `${this.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const payload: Record<string, unknown> = {
        model: this.model,
        temperature: request.temperature ?? 0.2,
        max_tokens: request.maxTokens ?? 256,
        messages: [
          { role: 'system', content: request.systemPrompt },
          { role: 'user', content: request.userPrompt },
        ],
      };
      if (request.jsonMode) {
        payload.response_format = { type: 'json_object' };
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
          ...this.extraHeaders,
        },
        signal: controller.signal,
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`${this.name} API ${res.status}: ${body.slice(0, 200)}`);
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim() ?? '';
      if (!text) {
        throw new Error(`${this.name} returned empty response`);
      }
      return { text, provider: this.name, model: this.model };
    } finally {
      clearTimeout(timer);
    }
  }
}

export function createAiProvider(config: AppConfig): AiProvider {
  const pick = config.AI_PROVIDER;
  const timeout = config.AI_TIMEOUT_MS;

  const tryGemini = (): AiProvider | null =>
    config.GEMINI_API_KEY
      ? new GeminiProvider(config.GEMINI_API_KEY, config.AI_MODEL || 'gemini-3.5-flash-lite', timeout)
      : null;

  const tryGroq = (): AiProvider | null =>
    config.GROQ_API_KEY
      ? new OpenAiCompatibleProvider(
          'groq',
          'https://api.groq.com/openai/v1',
          config.GROQ_API_KEY,
          config.AI_MODEL || 'llama-3.1-8b-instant',
          timeout
        )
      : null;

  const tryOpenRouter = (): AiProvider | null =>
    config.OPENROUTER_API_KEY
      ? new OpenAiCompatibleProvider(
          'openrouter',
          'https://openrouter.ai/api/v1',
          config.OPENROUTER_API_KEY,
          config.AI_MODEL || 'google/gemini-2.0-flash-001',
          timeout,
          { 'HTTP-Referer': 'https://krikbuzz-live.app', 'X-Title': 'Krikbuzz Live' }
        )
      : null;

  const tryCustom = (): AiProvider | null => {
    const key = config.AI_API_KEY;
    const baseUrl = config.AI_BASE_URL || 'https://api.openai.com/v1';
    if (!key) return null;
    return new OpenAiCompatibleProvider(
      pick === 'custom' ? 'custom' : 'openai',
      baseUrl,
      key,
      config.AI_MODEL || 'gpt-4o-mini',
      timeout
    );
  };

  if (pick === 'none') return new NoopAiProvider();
  if (pick === 'gemini') return tryGemini() ?? new NoopAiProvider();
  if (pick === 'groq') return tryGroq() ?? new NoopAiProvider();
  if (pick === 'openrouter') return tryOpenRouter() ?? new NoopAiProvider();
  if (pick === 'openai' || pick === 'custom') return tryCustom() ?? new NoopAiProvider();

  // auto mode: use first configured provider key
  return tryGemini() ?? tryGroq() ?? tryOpenRouter() ?? tryCustom() ?? new NoopAiProvider();
}

/**
 * Extracts all numeric tokens from a string (integers and decimals) so we can verify
 * an LLM response never invents numbers absent from the authoritative fact context.
 */
export function extractNumbers(text: string): string[] {
  const matches = text.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
  return matches.map((n) => {
    // Normalize trailing decimal zeros: "12.00" -> "12", "8.50" -> "8.5"
    const num = Number(n);
    return Number.isFinite(num) ? String(num) : n;
  });
}

export function buildAllowedNumberSet(obj: unknown): Set<string> {
  const allowed = new Set<string>(['0', '1', '2', '3', '4', '5', '6', '10', '11']);
  const serialized = JSON.stringify(obj);
  for (const num of extractNumbers(serialized)) {
    allowed.add(num);
    // Also permit rounded integer representation for decimals (e.g., 150.0 vs 150)
    const parsed = Number(num);
    if (Number.isFinite(parsed)) {
      allowed.add(String(Math.round(parsed)));
      allowed.add(parsed.toFixed(1));
      allowed.add(parsed.toFixed(2));
    }
  }
  return allowed;
}

export function hasUngroundedNumbers(text: string, allowedNumbers: Set<string>): boolean {
  const nums = extractNumbers(text);
  return nums.some((n) => !allowedNumbers.has(n));
}
