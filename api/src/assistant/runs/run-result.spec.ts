import { SubmitAnalysisInput } from '../agent/schemas';
import { CandidateListing } from '../logic/recommendations';
import { buildRunResult, RunResultFacts } from './run-result';

const MARINA_1001: CandidateListing = {
  id: '11111111-1111-4111-8111-111111111111',
  reference: 'MBR-1001',
  title: 'Marina-view 2BR in Marina Gate 1',
  area: 'Dubai Marina',
  building: 'Marina Gate 1',
  type: 'apartment',
  bedrooms: 2,
  sizeSqft: 1320,
  priceAed: 2_050_000,
  annualRentAed: 150_000,
  status: 'available',
  listedAt: '2026-11-19T00:00:00.000Z',
};
const VILLA_1019: CandidateListing = {
  ...MARINA_1001,
  id: '22222222-2222-4222-8222-222222222222',
  reference: 'MBR-1019',
  title: 'Family villa',
  area: 'Arabian Ranches',
  building: 'Saheel',
  type: 'villa',
  bedrooms: 4,
  priceAed: 6_200_000,
};
const OTHER_AGENCY_ID = '33333333-3333-4333-8333-333333333333';

const FACTS: RunResultFacts = {
  listings: new Map([MARINA_1001, VILLA_1019].map((listing) => [listing.id, listing])),
  duplicateOf: new Map(),
  knownAreas: ['Dubai Marina', 'Arabian Ranches'],
  sentAt: new Date('2026-10-16T08:00:00Z'), // Friday noon in Dubai
  timeZone: 'Asia/Dubai',
};

const ANALYSIS: SubmitAnalysisInput = {
  requirements: {
    locations: ['the Marina'],
    bedrooms: 2,
    bedroomOptions: [],
    budgetAed: { min: null, max: 2_000_000 },
    budgetApproximate: true,
    propertyType: 'apartment',
    intent: 'buy',
    preferences: [' good rental yield '],
  },
  recommendations: [
    { propertyId: VILLA_1019.id, reason: 'The best match for the budget.' },
    { propertyId: MARINA_1001.id, reason: '7.32% gross yield.' },
    { propertyId: OTHER_AGENCY_ID, reason: 'Looks good.' },
  ],
  mentionedReferences: [],
  summary: 'Karim wants a 2-bed in the Marina.',
  followUp: { title: 'Call Karim', notes: ' ', when: { kind: 'tomorrow' } },
};

describe('buildRunResult', () => {
  const result = buildRunResult(ANALYSIS, FACTS);

  it('maps areas onto listing names and tidies preferences', () => {
    expect(result.requirements).toEqual({
      locations: ['Dubai Marina'],
      bedrooms: 2,
      budgetAed: { min: null, max: 2_000_000 },
      propertyType: 'apartment',
      intent: 'buy',
      preferences: ['good rental yield'],
    });
  });

  it('keeps only picks that pass the checks, using bedrooms when no options were given', () => {
    expect(result.recommendations.map((item) => item.reference)).toEqual(['MBR-1001']);
    expect(result.leftOut).toEqual([
      { propertyId: VILLA_1019.id, reference: 'MBR-1019', why: 'in Arabian Ranches, not in Dubai Marina' },
      { propertyId: OTHER_AGENCY_ID, reference: null, why: 'not one of the agency’s listings' },
    ]);
  });

  it('adds what was left out to the summary, so it cannot contradict the result', () => {
    expect(result.summary).toBe(
      'Karim wants a 2-bed in the Marina. Left out by the system checks: MBR-1019 (in Arabian Ranches, not in Dubai Marina); ' +
        'an unknown listing (not one of the agency’s listings).',
    );
    const none = buildRunResult({ ...ANALYSIS, recommendations: [ANALYSIS.recommendations[0]] }, FACTS);
    expect(none.recommendations).toEqual([]);
    expect(none.summary).toMatch(/Nothing is recommended\.$/);
  });

  it('dates the follow-up from the message in Dubai time and links the recommended listings', () => {
    expect(result.followUp).toEqual({
      task: { title: 'Call Karim', notes: null, dueAt: '2026-10-17T10:00:00+04:00' },
      needsClarification: null,
      propertyIds: [MARINA_1001.id],
    });
  });

  it('passes on an unclear date as a question, with no date', () => {
    const unclear = buildRunResult(
      { ...ANALYSIS, followUp: { title: 'Call', notes: null, when: { kind: 'unclear', reason: '"Soon" names no day.' } } },
      FACTS,
    );
    expect(unclear.followUp).toMatchObject({ task: { dueAt: null }, needsClarification: '"Soon" names no day.' });
  });

  it('proposes no follow-up when the model drafted none', () => {
    expect(buildRunResult({ ...ANALYSIS, followUp: null }, FACTS).followUp).toBeNull();
  });
});
