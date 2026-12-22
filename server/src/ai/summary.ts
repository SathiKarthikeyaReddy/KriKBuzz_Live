import type { InningsScorecard } from '../types.js';
import { buildAllowedNumberSet, hasUngroundedNumbers, type AiProvider } from './provider.js';

export interface GeneratedInningsSummary {
  summary: string;
  highlights: string[];
  source: 'ai' | 'template';
}

export function buildTemplateInningsSummary(inn: InningsScorecard): GeneratedInningsSummary {
  const topBatter = [...inn.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const topBowler = [...inn.bowlers].sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)[0];
  const biggestOver = [...inn.overSummaries].sort((a, b) => b.runs - a.runs)[0];

  const summary = `${inn.battingTeamName} posted ${inn.runs}/${inn.wickets} in ${inn.overs} overs at a run rate of ${inn.runRate}.`;

  const highlights: string[] = [];
  if (topBatter) {
    highlights.push(
      `Top knock: ${topBatter.name} scored ${topBatter.runs} off ${topBatter.balls} ${topBatter.balls === 1 ? 'ball' : 'balls'} (${topBatter.fours} ${topBatter.fours === 1 ? 'four' : 'fours'}, ${topBatter.sixes} ${topBatter.sixes === 1 ? 'six' : 'sixes'}).`
    );
  }
  if (topBowler && topBowler.wickets > 0) {
    highlights.push(
      `Bowling stand-out: ${topBowler.name} took ${topBowler.wickets}/${topBowler.runsConceded} in ${topBowler.overs} overs.`
    );
  } else {
    highlights.push(
      `Boundary tally: ${inn.fours} ${inn.fours === 1 ? 'four' : 'fours'} and ${inn.sixes} ${inn.sixes === 1 ? 'six' : 'sixes'} across the innings.`
    );
  }
  if (biggestOver) {
    highlights.push(
      `Momentum over: Over ${biggestOver.overNumber} produced ${biggestOver.runs} runs (${biggestOver.wickets} wicket${biggestOver.wickets === 1 ? '' : 's'}).`
    );
  } else {
    highlights.push(`Extras conceded: ${inn.extras.total} total extras.`);
  }

  return {
    summary,
    highlights: highlights.slice(0, 3),
    source: 'template',
  };
}

export async function generateInningsSummary(
  ai: AiProvider,
  inn: InningsScorecard
): Promise<GeneratedInningsSummary> {
  const fallback = buildTemplateInningsSummary(inn);
  if (!ai.enabled) return fallback;

  const facts = {
    innings: inn.innings,
    team: inn.battingTeamName,
    code: inn.battingTeam,
    runs: inn.runs,
    wickets: inn.wickets,
    overs: inn.overs,
    runRate: inn.runRate,
    fours: inn.fours,
    sixes: inn.sixes,
    extras: inn.extras.total,
    topBatters: [...inn.batters]
      .sort((a, b) => b.runs - a.runs)
      .slice(0, 3)
      .map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes })),
    topBowlers: [...inn.bowlers]
      .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)
      .slice(0, 3)
      .map((bw) => ({ name: bw.name, wickets: bw.wickets, runs: bw.runsConceded, overs: bw.overs })),
    biggestOver: [...inn.overSummaries]
      .sort((a, b) => b.runs - a.runs)
      .slice(0, 1)
      .map((o) => ({ over: o.overNumber, runs: o.runs, wickets: o.wickets }))[0] ?? null,
  };

  try {
    const res = await ai.complete({
      systemPrompt:
        'Summarize a completed cricket innings using ONLY the supplied JSON facts. Return valid JSON ONLY with keys: "summary" (1 concise sentence) and "highlights" (array of EXACTLY 3 short bullet strings). Do NOT invent any numbers or facts.',
      userPrompt: JSON.stringify(facts),
      maxTokens: 320,
      temperature: 0.2,
      jsonMode: true,
    });

    const parsed = JSON.parse(res.text) as { summary?: string; highlights?: string[] };
    const allowed = buildAllowedNumberSet(facts);
    if (
      typeof parsed.summary === 'string' &&
      Array.isArray(parsed.highlights) &&
      parsed.highlights.length === 3 &&
      parsed.highlights.every((h) => typeof h === 'string' && h.trim().length > 0)
    ) {
      const combined = `${parsed.summary} ${parsed.highlights.join(' ')}`;
      if (!hasUngroundedNumbers(combined, allowed)) {
        return {
          summary: parsed.summary.trim(),
          highlights: parsed.highlights.map((h) => h.trim()),
          source: 'ai',
        };
      }
    }
  } catch {
    // Fallback to verified deterministic summary
  }

  return fallback;
}
