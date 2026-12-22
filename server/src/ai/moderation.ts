import type { AiProvider } from './provider.js';

export interface ModerationResult {
  allowed: boolean;
  reason: string | null;
  source: 'rule' | 'ai';
}

// Fast deterministic first-pass filter catches clear abuse/harassment/hate speech instantly
const ABUSIVE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(idiot|moron|stupid\s+(?:fan|player|team|guy|loser)|dumbass|bastard|bitch|asshole|fuck(?:ing|er|ed)?|shit(?:head|ty)?|dickhead|slut|whore|cunt|motherfucker|madarchod|behenchod|chutiya|bhosdike|harami|gaandu|randi|kamina)\b/i,
    reason: 'Message contains abusive or profane language.',
  },
  {
    pattern: /\b(kill\s+yourself|kys|i(?:'ll| will)\s+kill\s+you|go\s+die|die\s+in\s+a\s+fire|shoot\s+them|bomb\s+the\s+stadium)\b/i,
    reason: 'Message contains violent threats or self-harm language.',
  },
  {
    pattern: /\b(nigger|faggot|retard|spic|chink|kike)\b/i,
    reason: 'Message contains hate speech or slurs.',
  },
];

// Handle simple obfuscations like "f*ck", "sh1t", "a$$hole"
function normalizeForFilter(text: string): string {
  return text
    .toLowerCase()
    .replace(/[@4]/g, 'a')
    .replace(/[1!|]/g, 'i')
    .replace(/[3]/g, 'e')
    .replace(/[0]/g, 'o')
    .replace(/[$5]/g, 's')
    .replace(/[\*\._\-]+/g, '');
}

export async function moderateChatMessage(
  ai: AiProvider,
  text: string
): Promise<ModerationResult> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'Message cannot be empty.', source: 'rule' };
  }

  const normalized = normalizeForFilter(trimmed);
  for (const rule of ABUSIVE_PATTERNS) {
    if (rule.pattern.test(trimmed) || rule.pattern.test(normalized)) {
      return { allowed: false, reason: rule.reason, source: 'rule' };
    }
  }

  if (!ai.enabled) {
    return { allowed: true, reason: null, source: 'rule' };
  }

  try {
    const res = await ai.complete({
      systemPrompt:
        'You are a strict chat moderator for a family-friendly live cricket fan chat. Classify the message. Allow normal sports banter, excitement, cheering, and constructive criticism (e.g., "bad shot", "great bowling!"). Block abuse, profanity, harassment, hate speech, threats, or slurs. Respond ONLY with JSON: {"allowed": boolean, "reason": string | null}.',
      userPrompt: `Message: ${JSON.stringify(trimmed)}`,
      maxTokens: 120,
      temperature: 0,
      jsonMode: true,
    });

    const parsed = JSON.parse(res.text) as { allowed?: boolean; reason?: string | null };
    if (typeof parsed.allowed === 'boolean') {
      return {
        allowed: parsed.allowed,
        reason: parsed.allowed ? null : parsed.reason || 'Message flagged by AI moderation for abusive content.',
        source: 'ai',
      };
    }
  } catch {
    // Rule-based filter already ran; fail open on transient LLM outage so normal fans aren't blocked
  }

  return { allowed: true, reason: null, source: 'rule' };
}
