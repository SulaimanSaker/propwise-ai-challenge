// Facts about a listing, worked out in code. Listings are typed in by hand, so some numbers are wrong:
// these checks decide what the assistant may trust, and the model is told the result.

export interface ListingFacts {
  id: string;
  reference: string;
  area: string;
  building: string | null;
  type: string;
  bedrooms: number;
  sizeSqft: number;
  priceAed: number;
  annualRentAed: number | null;
  status: string;
  listedAt: string;
}

/** Below this, an asking price for a property in Dubai is a typo (e.g. AED 21,500 for a 2-bed in the Marina). */
export const MIN_PLAUSIBLE_PRICE_AED = 100_000;
/** Price per sqft outside this range is a typo in the price or the size. */
export const PLAUSIBLE_PRICE_PER_SQFT = { min: 300, max: 15_000 };
/** Gross yields outside this range mean the rent or the price is wrong. */
export const PLAUSIBLE_YIELD_PCT = { min: 1, max: 15 };

export type ListingIssue =
  | 'price_implausible'
  | 'size_implausible'
  | 'price_per_sqft_implausible'
  | 'no_rent_estimate'
  | 'yield_implausible';

const BLOCKING: ReadonlySet<ListingIssue> = new Set(['price_implausible', 'size_implausible', 'price_per_sqft_implausible']);

export interface ListingAssessment {
  /** annualRentAed / priceAed, in percent with 2 decimals; null when unknown or not trustworthy. */
  grossYieldPct: number | null;
  issues: ListingIssue[];
  /** False when the price or size looks wrong: such a listing is never recommended. */
  trustworthy: boolean;
}

/** Gross yield, `annualRentAed / priceAed`, as a percentage with 2 decimals. */
export function grossYieldPct(priceAed: number, annualRentAed: number | null): number | null {
  if (annualRentAed === null || annualRentAed <= 0 || priceAed <= 0) return null;
  return Math.round((annualRentAed / priceAed) * 10_000) / 100;
}

export function assessListing(listing: Pick<ListingFacts, 'priceAed' | 'sizeSqft' | 'annualRentAed'>): ListingAssessment {
  const issues: ListingIssue[] = [];
  if (listing.priceAed < MIN_PLAUSIBLE_PRICE_AED) issues.push('price_implausible');
  if (listing.sizeSqft <= 0) issues.push('size_implausible');
  if (listing.sizeSqft > 0) {
    const perSqft = listing.priceAed / listing.sizeSqft;
    if (perSqft < PLAUSIBLE_PRICE_PER_SQFT.min || perSqft > PLAUSIBLE_PRICE_PER_SQFT.max) {
      issues.push('price_per_sqft_implausible');
    }
  }

  let yieldPct = grossYieldPct(listing.priceAed, listing.annualRentAed);
  if (listing.annualRentAed === null) issues.push('no_rent_estimate');
  else if (yieldPct !== null && (yieldPct < PLAUSIBLE_YIELD_PCT.min || yieldPct > PLAUSIBLE_YIELD_PCT.max)) {
    issues.push('yield_implausible');
    yieldPct = null;
  }

  const trustworthy = !issues.some((issue) => BLOCKING.has(issue));
  return { grossYieldPct: trustworthy ? yieldPct : null, issues, trustworthy };
}

function duplicateKey(listing: ListingFacts): string {
  return [
    listing.area.trim().toLowerCase(),
    (listing.building ?? '').trim().toLowerCase(),
    listing.type,
    listing.bedrooms,
    listing.sizeSqft,
    listing.priceAed,
  ].join('|');
}

/**
 * The same unit listed twice (same area, building, type, bedrooms, size and price).
 * Returns, for each later copy, the reference of the first listing; the earliest listed one is the original.
 */
export function findDuplicates(listings: ListingFacts[]): Map<string, string> {
  const ordered = [...listings].sort(
    (a, b) => a.listedAt.localeCompare(b.listedAt) || a.reference.localeCompare(b.reference),
  );
  const firstByKey = new Map<string, ListingFacts>();
  const duplicateOf = new Map<string, string>();
  for (const listing of ordered) {
    if (!listing.building) continue; // without a building, two similar units are not evidence of a duplicate
    const key = duplicateKey(listing);
    const first = firstByKey.get(key);
    if (first && first.id !== listing.id) duplicateOf.set(listing.id, first.reference);
    else firstByKey.set(key, listing);
  }
  return duplicateOf;
}
