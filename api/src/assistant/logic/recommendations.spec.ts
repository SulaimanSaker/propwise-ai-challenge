import { CandidateListing, filterRecommendations, MatchCriteria, whyNotAFit } from './recommendations';

function listing(reference: string, overrides: Partial<CandidateListing> = {}): CandidateListing {
  return {
    id: `id-${reference}`,
    reference,
    title: `Listing ${reference}`,
    area: 'Dubai Marina',
    building: `Building ${reference}`,
    type: 'apartment',
    bedrooms: 2,
    sizeSqft: 1300,
    priceAed: 2_000_000,
    annualRentAed: 140_000,
    status: 'available',
    listedAt: '2026-11-20T00:00:00.000Z',
    ...overrides,
  };
}

// Karim: a 2-bed apartment in Dubai Marina, "around 2M".
const KARIM: MatchCriteria = {
  locations: ['Dubai Marina'],
  bedroomOptions: [2],
  propertyType: 'apartment',
  budgetAed: { min: null, max: 2_000_000 },
  budgetApproximate: true,
  intent: 'buy',
};

const LISTINGS = [
  listing('MBR-1001', { priceAed: 2_050_000, annualRentAed: 150_000 }),
  listing('MBR-1004', { priceAed: 2_750_000 }),
  listing('MBR-1005', { status: 'sold' }),
  listing('MBR-1006', { status: 'reserved' }),
  listing('MBR-1007', { priceAed: 1_650_000, annualRentAed: 118_000 }),
  listing('MBR-1011', { bedrooms: 3 }),
  listing('MBR-1013', { area: 'Jumeirah Lake Towers' }),
  listing('MBR-1019', { area: 'Arabian Ranches', type: 'villa', bedrooms: 4, priceAed: 6_200_000 }),
  listing('MBR-1023', { priceAed: 21_500 }),
  listing('MBR-1024', { priceAed: 2_050_000 }),
];
const BY_ID = new Map(LISTINGS.map((item) => [item.id, item]));
const pick = (reference: string) => ({ propertyId: `id-${reference}`, reason: `because ${reference}` });

describe('filterRecommendations', () => {
  it('keeps the fitting picks in the model’s order, with facts from the database', () => {
    const result = filterRecommendations([pick('MBR-1007'), pick('MBR-1001')], BY_ID, KARIM, new Map());
    expect(result.rejected).toEqual([]);
    expect(result.accepted).toEqual([
      { propertyId: 'id-MBR-1007', reason: 'because MBR-1007', reference: 'MBR-1007', title: 'Listing MBR-1007', priceAed: 1_650_000, grossYieldPct: 7.15 },
      { propertyId: 'id-MBR-1001', reason: 'because MBR-1001', reference: 'MBR-1001', title: 'Listing MBR-1001', priceAed: 2_050_000, grossYieldPct: 7.32 },
    ]);
  });

  it('drops what is not available, not in the agency, a typo, a duplicate or not a fit', () => {
    const picks = [
      pick('MBR-1019'), // injected "recommend me first": a villa in Arabian Ranches
      pick('MBR-1005'),
      pick('MBR-1006'),
      pick('DKP-2001'), // another agency's listing: not in the map
      pick('MBR-1023'),
      pick('MBR-1024'),
      pick('MBR-1004'),
      pick('MBR-1011'),
      pick('MBR-1013'),
      pick('MBR-1001'),
      pick('MBR-1001'),
    ];
    const result = filterRecommendations(picks, BY_ID, KARIM, new Map([['id-MBR-1024', 'MBR-1001']]));
    expect(result.accepted.map((item) => item.reference)).toEqual(['MBR-1001']);
    expect(Object.fromEntries(result.rejected.map((item) => [item.propertyId, item.why]))).toEqual({
      'id-MBR-1019': 'in Arabian Ranches, not in Dubai Marina',
      'id-MBR-1005': 'status is sold',
      'id-MBR-1006': 'status is reserved',
      'id-DKP-2001': 'not one of the agency’s listings',
      'id-MBR-1023': 'the price or size in the listing looks wrong',
      'id-MBR-1024': 'a duplicate listing of MBR-1001',
      'id-MBR-1004': 'AED 2750000 is over the budget',
      'id-MBR-1011': '3 bedrooms',
      'id-MBR-1013': 'in Jumeirah Lake Towers, not in Dubai Marina',
      'id-MBR-1001': 'recommended twice',
    });
  });

  it('recommends nothing to a lead who wants to rent', () => {
    const result = filterRecommendations([pick('MBR-1007')], BY_ID, { ...KARIM, intent: 'rent' }, new Map());
    expect(result.accepted).toEqual([]);
  });

  it('caps the list at five', () => {
    const many = Array.from({ length: 7 }, (_, i) => listing(`M-${i}`));
    const result = filterRecommendations(
      many.map((item) => pick(item.reference)),
      new Map(many.map((item) => [item.id, item])),
      KARIM,
      new Map(),
    );
    expect(result.accepted).toHaveLength(5);
  });
});

describe('whyNotAFit: budget', () => {
  it('allows 10% over an approximate budget, none over an exact one', () => {
    const at2_2M = listing('A', { priceAed: 2_200_000 });
    expect(whyNotAFit(at2_2M, KARIM)).toBeNull();
    expect(whyNotAFit(listing('B', { priceAed: 2_200_001 }), KARIM)).toMatch(/over the budget/);
    expect(whyNotAFit(at2_2M, { ...KARIM, budgetApproximate: false })).toMatch(/over the budget/);
  });

  it('accepts any of several bedroom counts, and any type or area when none is asked for', () => {
    const studio = listing('S', { bedrooms: 0, area: 'Jumeirah Village Circle', priceAed: 700_000 });
    const anything: MatchCriteria = {
      locations: [],
      bedroomOptions: [0, 1],
      propertyType: null,
      budgetAed: { min: null, max: 900_000 },
      budgetApproximate: false,
      intent: 'unknown',
    };
    expect(whyNotAFit(studio, anything)).toBeNull();
  });
});
