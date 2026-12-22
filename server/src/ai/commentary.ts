import type { Ball } from '../types.js';
import { buildAllowedNumberSet, hasUngroundedNumbers, type AiProvider } from './provider.js';

export function buildTemplateCommentary(ball: Ball): string {
  const overPrefix = `${ball.displayOver}`;
  if (ball.isWicket) {
    const how =
      ball.dismissalType === 'bowled'
        ? 'clean bowled!'
        : ball.dismissalType === 'lbw'
          ? 'trapped LBW!'
          : ball.dismissalType === 'stumped'
            ? 'stumped in a flash!'
            : ball.dismissalType === 'run_out'
              ? 'run out with sharp fielding!'
              : ball.dismissalType === 'hit_wicket'
                ? 'hit wicket!'
                : 'caught in the deep!';
    return `${overPrefix}: WICKET! ${ball.bowler} strikes — ${ball.dismissedBatter || ball.batter} is ${how}`;
  }
  if (ball.extraType === 'wide') {
    return `${overPrefix}: Wide from ${ball.bowler}, ${ball.extras} extra run${ball.extras > 1 ? 's' : ''} added.`;
  }
  if (ball.extraType === 'no_ball') {
    const batNote = ball.runsOffBat > 0 ? ` and ${ball.runsOffBat} off the bat` : '';
    return `${overPrefix}: No-ball by ${ball.bowler} (${ball.totalRuns} total${batNote})! Free hit pressure on.`;
  }
  if (ball.runsOffBat === 6) {
    return `${overPrefix}: SIX! ${ball.batter} launches ${ball.bowler} way over the rope!`;
  }
  if (ball.runsOffBat === 4) {
    return `${overPrefix}: FOUR! ${ball.batter} crunches ${ball.bowler} to the boundary.`;
  }
  if (ball.runsOffBat === 0) {
    return `${overPrefix}: Dot ball — ${ball.bowler} keeps it tight to ${ball.batter}.`;
  }
  return `${overPrefix}: ${ball.batter} works ${ball.bowler} for ${ball.runsOffBat} run${ball.runsOffBat > 1 ? 's' : ''}.`;
}

export async function generateAiCommentary(
  ai: AiProvider,
  ball: Ball
): Promise<{ commentary: string; source: 'ai' | 'template' }> {
  const fallback = buildTemplateCommentary(ball);
  if (!ai.enabled) {
    return { commentary: fallback, source: 'template' };
  }

  const factPayload = {
    over: ball.displayOver,
    batter: ball.batter,
    bowler: ball.bowler,
    runsOffBat: ball.runsOffBat,
    extras: ball.extras,
    extraType: ball.extraType,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    dismissalType: ball.dismissalType,
    dismissedBatter: ball.dismissedBatter,
    battingTeam: ball.battingTeam,
  };

  try {
    const res = await ai.complete({
      systemPrompt:
        'You are a crisp live cricket commentator. Write EXACTLY ONE energetic sentence (max 22 words) describing ONLY the given ball JSON. Do NOT invent any score totals, match context, speeds, distances, or stats not in the JSON.',
      userPrompt: `Ball data: ${JSON.stringify(factPayload)}`,
      maxTokens: 120,
      temperature: 0.4,
    });

    const cleaned = res.text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
    const allowed = buildAllowedNumberSet(factPayload);
    if (!cleaned || cleaned.length > 220 || hasUngroundedNumbers(cleaned, allowed)) {
      return { commentary: fallback, source: 'template' };
    }
    return { commentary: cleaned, source: 'ai' };
  } catch {
    return { commentary: fallback, source: 'template' };
  }
}
