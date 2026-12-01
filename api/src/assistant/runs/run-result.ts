// Turns the model's analysis into what a run saves. Everything the model says is checked here against facts
// loaded from the database: area names, listings, the follow-up date.

import type { FollowUpPayload, RunRecommendation, RunRequirements } from '../../entities';
import { SubmitAnalysisInput, toFollowUpWhen } from '../agent/schemas';
import { canonicalAreas } from '../logic/areas';
import { resolveFollowUp } from '../logic/dates';
import { CandidateListing, filterRecommendations, MatchCriteria } from '../logic/recommendations';

export interface RunResultFacts {
  /** The agency's listings for every id the model recommended (missing = not in the agency), plus same-building ones. */
  listings: Map<string, CandidateListing>;
  /** Later copies of the same unit -> reference of the original. */
  duplicateOf: Map<string, string>;
  knownAreas: string[];
  /** When the analysed message was sent: follow-up dates count from here. */
  sentAt: Date;
  timeZone: string;
}

export interface RunResult {
  requirements: RunRequirements;
  recommendations: RunRecommendation[];
  /** The model's picks that the checks left out, with why. */
  leftOut: Array<{ propertyId: string; reference: string | null; why: string }>;
  summary: string;
  followUp: FollowUpPayload | null;
}

export function buildRunResult(analysis: SubmitAnalysisInput, facts: RunResultFacts): RunResult {
  const extracted = analysis.requirements;
  const requirements: RunRequirements = {
    locations: canonicalAreas(extracted.locations, facts.knownAreas),
    bedrooms: extracted.bedrooms,
    budgetAed: extracted.budgetAed,
    propertyType: extracted.propertyType,
    intent: extracted.intent,
    preferences: extracted.preferences.map((preference) => preference.trim()).filter(Boolean),
  };

  const bedroomOptions = extracted.bedroomOptions.length > 0 ? extracted.bedroomOptions : extracted.bedrooms !== null ? [extracted.bedrooms] : [];
  const criteria: MatchCriteria = {
    locations: requirements.locations,
    bedroomOptions,
    propertyType: requirements.propertyType,
    budgetAed: requirements.budgetAed,
    budgetApproximate: extracted.budgetApproximate,
    intent: requirements.intent,
  };
  const { accepted, rejected } = filterRecommendations(analysis.recommendations, facts.listings, criteria, facts.duplicateOf);
  const leftOut = rejected.map((item) => ({
    propertyId: item.propertyId,
    reference: facts.listings.get(item.propertyId)?.reference ?? null,
    why: item.why,
  }));

  // The summary is the model's, but it must not contradict the checks: say what was left out and why.
  let summary = analysis.summary.trim();
  if (leftOut.length > 0) {
    const named = leftOut.map((item) => `${item.reference ?? 'an unknown listing'} (${item.why})`).join('; ');
    summary += ` Left out by the system checks: ${named}.`;
    if (accepted.length === 0) summary += ' Nothing is recommended.';
  }

  let followUp: FollowUpPayload | null = null;
  if (analysis.followUp) {
    const resolved = resolveFollowUp(facts.sentAt, facts.timeZone, toFollowUpWhen(analysis.followUp.when));
    followUp = {
      task: {
        title: analysis.followUp.title.trim(),
        notes: analysis.followUp.notes?.trim() || null,
        dueAt: resolved.dueAt,
      },
      needsClarification: resolved.needsClarification,
      propertyIds: accepted.map((item) => item.propertyId),
    };
  }

  return { requirements, recommendations: accepted, leftOut, summary, followUp };
}
