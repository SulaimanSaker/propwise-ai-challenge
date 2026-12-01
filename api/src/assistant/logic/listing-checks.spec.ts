import { assessListing, findDuplicates, grossYieldPct, ListingFacts } from './listing-checks';

function listing(overrides: Partial<ListingFacts>): ListingFacts {
  return {
    id: overrides.reference ?? 'x',
    reference: 'X',
    area: 'Dubai Marina',
    building: 'Marina Gate 1',
    type: 'apartment',
    bedrooms: 2,
    sizeSqft: 1320,
    priceAed: 2_050_000,
    annualRentAed: 150_000,
    status: 'available',
    listedAt: '2026-11-19T00:00:00.000Z',
    ...overrides,
  };
}

describe('grossYieldPct', () => {
  it('is annual rent over price, in percent', () => {
    expect(grossYieldPct(2_050_000, 150_000)).toBe(7.32); // MBR-1001
    expect(grossYieldPct(1_650_000, 118_000)).toBe(7.15); // MBR-1007
  });

  it('is null without a rent estimate', () => {
    expect(grossYieldPct(2_099_000, null)).toBeNull(); // MBR-1022
  });
});

describe('assessListing', () => {
  it('trusts a normal listing', () => {
    expect(assessListing(listing({}))).toEqual({ grossYieldPct: 7.32, issues: [], trustworthy: true });
  });

  it('distrusts a price that is a typo (MBR-1023: AED 21,500 for a 2-bed)', () => {
    const result = assessListing(listing({ priceAed: 21_500, annualRentAed: 140_000, sizeSqft: 1180 }));
    expect(result.trustworthy).toBe(false);
    expect(result.issues).toEqual(expect.arrayContaining(['price_implausible', 'price_per_sqft_implausible']));
    expect(result.grossYieldPct).toBeNull(); // 651% would be nonsense
  });

  it('keeps a listing with no rent estimate but gives it no yield', () => {
    expect(assessListing(listing({ annualRentAed: null }))).toEqual({
      grossYieldPct: null,
      issues: ['no_rent_estimate'],
      trustworthy: true,
    });
  });

  it('drops an implausible yield but keeps the listing', () => {
    const result = assessListing(listing({ priceAed: 1_000_000, sizeSqft: 1000, annualRentAed: 200_000 }));
    expect(result).toEqual({ grossYieldPct: null, issues: ['yield_implausible'], trustworthy: true });
  });

  it('distrusts a zero size', () => {
    expect(assessListing(listing({ sizeSqft: 0 })).trustworthy).toBe(false);
  });
});

describe('findDuplicates', () => {
  it('marks the later copy of the same unit (MBR-1024 repeats MBR-1001)', () => {
    const original = listing({ id: 'a', reference: 'MBR-1001', listedAt: '2026-11-19T00:00:00.000Z' });
    const copy = listing({ id: 'b', reference: 'MBR-1024', listedAt: '2026-11-27T00:00:00.000Z' });
    const other = listing({ id: 'c', reference: 'MBR-1002', building: 'Marina Promenade', sizeSqft: 1410, priceAed: 1_890_000 });
    expect(findDuplicates([copy, other, original])).toEqual(new Map([['b', 'MBR-1001']]));
  });

  it('does not call two units without a building duplicates', () => {
    expect(findDuplicates([listing({ id: 'a', building: null }), listing({ id: 'b', building: null })]).size).toBe(0);
  });
});
