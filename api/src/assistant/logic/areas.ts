// Area names as the listings spell them. Leads write "JLT", "the Marina" or Arabic; the contract wants "Dubai Marina".

const ALIASES: Record<string, string> = {
  marina: 'Dubai Marina',
  'the marina': 'Dubai Marina',
  'dubai marina': 'Dubai Marina',
  'دبي مارينا': 'Dubai Marina',
  'مرسى دبي': 'Dubai Marina',
  jlt: 'Jumeirah Lake Towers',
  'jumeirah lakes towers': 'Jumeirah Lake Towers',
  'أبراج بحيرات جميرا': 'Jumeirah Lake Towers',
  'ابراج بحيرات جميرا': 'Jumeirah Lake Towers',
  jbr: 'Jumeirah Beach Residence',
  'جي بي ار': 'Jumeirah Beach Residence',
  jvc: 'Jumeirah Village Circle',
  'قرية جميرا الدائرية': 'Jumeirah Village Circle',
  downtown: 'Downtown Dubai',
  'وسط مدينة دبي': 'Downtown Dubai',
  'business bay': 'Business Bay',
  'الخليج التجاري': 'Business Bay',
  palm: 'Palm Jumeirah',
  'the palm': 'Palm Jumeirah',
  'نخلة جميرا': 'Palm Jumeirah',
  'dubai hills': 'Dubai Hills Estate',
  'arabian ranches': 'Arabian Ranches',
  'المرابع العربية': 'Arabian Ranches',
  'international city': 'International City',
  'المدينة العالمية': 'International City',
};

function normalise(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Maps the areas the model extracted onto the names used in the listings.
 * A name that matches nothing is kept as written (trimmed): the lead may want an area the agency has no listings in.
 */
export function canonicalAreas(extracted: string[], knownAreas: string[]): string[] {
  const known = new Map(knownAreas.map((area) => [normalise(area), area]));
  const result: string[] = [];
  for (const raw of extracted) {
    const key = normalise(raw);
    if (!key) continue;
    const alias = ALIASES[key];
    const name = known.get(key) ?? (alias ? (known.get(normalise(alias)) ?? alias) : raw.trim().replace(/\s+/g, ' '));
    if (!result.some((existing) => normalise(existing) === normalise(name))) result.push(name);
  }
  return result;
}

export function sameArea(a: string, b: string): boolean {
  return normalise(a) === normalise(b);
}
