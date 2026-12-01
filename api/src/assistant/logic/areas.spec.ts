import { canonicalAreas, sameArea } from './areas';

const KNOWN = ['Dubai Marina', 'Jumeirah Lake Towers', 'Jumeirah Village Circle', 'Business Bay'];

describe('canonicalAreas', () => {
  it('maps short names and Arabic onto the listing names', () => {
    expect(canonicalAreas(['JLT', 'the Marina', 'jvc'], KNOWN)).toEqual([
      'Jumeirah Lake Towers',
      'Dubai Marina',
      'Jumeirah Village Circle',
    ]);
    expect(canonicalAreas(['دبي مارينا'], KNOWN)).toEqual(['Dubai Marina']);
    expect(canonicalAreas(['أبراج بحيرات جميرا'], KNOWN)).toEqual(['Jumeirah Lake Towers']);
  });

  it('fixes case and spacing, and drops duplicates', () => {
    expect(canonicalAreas(['  dubai   MARINA ', 'Dubai Marina', 'Marina'], KNOWN)).toEqual(['Dubai Marina']);
  });

  it('keeps an area the agency has no listings in, as written', () => {
    expect(canonicalAreas(['Al Barsha', ''], KNOWN)).toEqual(['Al Barsha']);
  });
});

describe('sameArea', () => {
  it('ignores case and spacing', () => {
    expect(sameArea('dubai  marina', 'Dubai Marina')).toBe(true);
    expect(sameArea('Dubai Marina', 'Jumeirah Lake Towers')).toBe(false);
  });
});
