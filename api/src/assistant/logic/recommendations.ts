// The last word on what is recommended. The model proposes; this checks every pick against the database facts.

import type { RunRecommendation } from '../../entities';
import { sameArea } from './areas';
import { assessListing, ListingFacts } from './listing-checks';

export const MAX_RECOMMENDATIONS = 5;
/** "Around 2M" lets a listing be up to 10% over (or under) the figure. An exact budget gets no slack. */
export const APPROXIMATE_BUDGET_TOLERANCE = 0.1;

export interface MatchCriteria {
  locations: string[];
  /** Bedroom counts the lead accepts ("studio or 1-bed" is [0, 1]); [] = any. */
  bedroomOptions: number[];
  propertyType: string | null;
  budgetAed: { min: number | null; max: number | null };
  budgetApproximate: boolean;
  intent: 'buy' | 'rent' | 'unknown';
}

export interface Pick {
  propertyId: string;
  reason: string;
}

export interface CandidateListing extends ListingFacts {
  title: string;
}

export interface FilterResult {
  accepted: RunRecommendation[];
  rejected: Array<{ propertyId: string; why: string }>;
}

/** Why a listing does not fit, or null when it does. */
export function whyNotAFit(listing: CandidateListing, criteria: MatchCriteria): string | null {
  if (criteria.intent === 'rent') return 'the lead wants to rent and the listings are for sale';
  if (listing.status !== 'available') return `status is ${listing.status}`;
  if (!assessListing(listing).trustworthy) return 'the price or size in the listing looks wrong';
  if (criteria.locations.length > 0 && !criteria.locations.some((area) => sameArea(area, listing.area))) {
    return `in ${listing.area}, not in ${criteria.locations.join(' or ')}`;
  }
  if (criteria.bedroomOptions.length > 0 && !criteria.bedroomOptions.includes(listing.bedrooms)) {
    return `${listing.bedrooms} bedrooms`;
  }
  if (criteria.propertyType && listing.type !== criteria.propertyType) return `a ${listing.type}`;
  const slack = criteria.budgetApproximate ? APPROXIMATE_BUDGET_TOLERANCE : 0;
  const { min, max } = criteria.budgetAed;
  if (max !== null && listing.priceAed > max * (1 + slack)) return `AED ${listing.priceAed} is over the budget`;
  if (min !== null && listing.priceAed < min * (1 - slack)) return `AED ${listing.priceAed} is under the budget`;
  return null;
}

/**
 * Keeps the model's picks that are real, in the agency, available, trustworthy and fit the requirements,
 * in the model's order. `listings` must hold only the agency's listings (loaded by id, agency-scoped);
 * a pick that is not in it does not exist for this agency.
 */
export function filterRecommendations(
  picks: Pick[],
  listings: Map<string, CandidateListing>,
  criteria: MatchCriteria,
  duplicateOf: Map<string, string>,
): FilterResult {
  const accepted: RunRecommendation[] = [];
  const rejected: FilterResult['rejected'] = [];
  const seen = new Set<string>();

  for (const pick of picks) {
    const listing = listings.get(pick.propertyId);
    let why: string | null = null;
    if (!listing) why = 'not one of the agency’s listings';
    else if (seen.has(listing.id)) why = 'recommended twice';
    else if (duplicateOf.has(listing.id)) why = `a duplicate listing of ${duplicateOf.get(listing.id)}`;
    else if (accepted.length >= MAX_RECOMMENDATIONS) why = `more than ${MAX_RECOMMENDATIONS} recommendations`;
    else why = whyNotAFit(listing, criteria);

    if (why || !listing) {
      rejected.push({ propertyId: pick.propertyId, why: why ?? 'unknown' });
      continue;
    }
    seen.add(listing.id);
    accepted.push({
      propertyId: listing.id,
      reason: pick.reason.trim(),
      reference: listing.reference,
      title: listing.title,
      priceAed: listing.priceAed,
      grossYieldPct: assessListing(listing).grossYieldPct,
    });
  }
  return { accepted, rejected };
}
