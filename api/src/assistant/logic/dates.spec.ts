import { formatLocal, localDateIn, resolveFollowUp } from './dates';

const DUBAI = 'Asia/Dubai';

// Calendar used below (Dubai): Fri 2026-10-16, Sat 17, Sun 18, Mon 19, Tue 20, Wed 21, Thu 22.
describe('resolveFollowUp', () => {
  it('"tomorrow" is the day after the message was sent in Dubai, not in UTC', () => {
    // 20:30 UTC on Thursday the 15th is 00:30 on Friday the 16th in Dubai.
    const sentAt = new Date('2026-10-15T20:30:00Z');
    expect(resolveFollowUp(sentAt, DUBAI, { kind: 'tomorrow' })).toEqual({
      dueAt: '2026-10-17T10:00:00+04:00',
      needsClarification: null,
    });
  });

  it('"tomorrow" can be a Saturday', () => {
    const friday = new Date('2026-10-16T08:00:00Z');
    expect(resolveFollowUp(friday, DUBAI, { kind: 'tomorrow' }).dueAt).toBe('2026-10-17T10:00:00+04:00');
  });

  it('depends only on when the message was sent, not on when the run happens', () => {
    const sentAt = new Date('2026-10-16T08:00:00Z');
    const first = resolveFollowUp(sentAt, DUBAI, { kind: 'tomorrow' });
    jest.useFakeTimers().setSystemTime(new Date('2026-10-20T12:00:00Z'));
    try {
      expect(resolveFollowUp(sentAt, DUBAI, { kind: 'tomorrow' })).toEqual(first);
    } finally {
      jest.useRealTimers();
    }
  });

  it('ignores the server timezone', () => {
    const original = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    try {
      expect(resolveFollowUp(new Date('2026-10-15T20:30:00Z'), DUBAI, { kind: 'tomorrow' }).dueAt).toBe(
        '2026-10-17T10:00:00+04:00',
      );
    } finally {
      process.env.TZ = original;
    }
  });

  it('uses the time the lead named', () => {
    const sentAt = new Date('2026-10-16T08:00:00Z');
    expect(resolveFollowUp(sentAt, DUBAI, { kind: 'tomorrow', time: '15:30' }).dueAt).toBe('2026-10-17T15:30:00+04:00');
  });

  it.each([
    ['Friday', '2026-10-16T08:00:00Z', '2026-10-19'],
    ['Saturday', '2026-10-17T08:00:00Z', '2026-10-19'],
    ['Sunday', '2026-10-18T08:00:00Z', '2026-10-19'],
    ['Monday', '2026-10-19T08:00:00Z', '2026-10-26'],
    ['Wednesday', '2026-10-21T08:00:00Z', '2026-10-26'],
  ])('"after the weekend" said on a %s is the next Monday', (_day, sent, monday) => {
    expect(resolveFollowUp(new Date(sent), DUBAI, { kind: 'after_weekend' }).dueAt).toBe(`${monday}T10:00:00+04:00`);
  });

  it('a weekday is the next one after the day the message was sent', () => {
    const monday = new Date('2026-10-19T08:00:00Z');
    const thursday = new Date('2026-10-22T08:00:00Z');
    expect(resolveFollowUp(monday, DUBAI, { kind: 'weekday', weekday: 'thursday' }).dueAt).toBe('2026-10-22T10:00:00+04:00');
    expect(resolveFollowUp(thursday, DUBAI, { kind: 'weekday', weekday: 'thursday' }).dueAt).toBe('2026-10-29T10:00:00+04:00');
  });

  it('rolls over months and years', () => {
    expect(resolveFollowUp(new Date('2026-10-31T08:00:00Z'), DUBAI, { kind: 'tomorrow' }).dueAt).toBe('2026-11-01T10:00:00+04:00');
    expect(resolveFollowUp(new Date('2026-12-31T08:00:00Z'), DUBAI, { kind: 'in_days', days: 3 }).dueAt).toBe('2027-01-03T10:00:00+04:00');
  });

  it('says why when the timing is unclear, instead of guessing', () => {
    const result = resolveFollowUp(new Date('2026-10-16T08:00:00Z'), DUBAI, {
      kind: 'unclear',
      reason: '"Sometime soon" does not name a day.',
    });
    expect(result).toEqual({ dueAt: null, needsClarification: '"Sometime soon" does not name a day.' });
  });

  it('gives no date and no question when the lead named no timing', () => {
    expect(resolveFollowUp(new Date(), DUBAI, { kind: 'none' })).toEqual({ dueAt: null, needsClarification: null });
  });

  it('treats an impossible or past date, or a bad time, as unclear', () => {
    const sentAt = new Date('2026-10-16T08:00:00Z');
    expect(resolveFollowUp(sentAt, DUBAI, { kind: 'date', date: '2026-02-30' }).needsClarification).toMatch(/does not exist/);
    expect(resolveFollowUp(sentAt, DUBAI, { kind: 'date', date: '2026-10-01' }).needsClarification).toMatch(/before/);
    expect(resolveFollowUp(sentAt, DUBAI, { kind: 'tomorrow', time: '25:00' }).dueAt).toBeNull();
    expect(resolveFollowUp(sentAt, DUBAI, { kind: 'date', date: '2026-10-20' }).dueAt).toBe('2026-10-20T10:00:00+04:00');
  });
});

describe('time zone helpers', () => {
  it('finds the local date of an instant', () => {
    expect(localDateIn(new Date('2026-10-15T20:30:00Z'), DUBAI)).toEqual({ year: 2026, month: 10, day: 16, weekday: 5 });
  });

  it('writes the offset in force on that date, DST included', () => {
    expect(formatLocal({ year: 2026, month: 7, day: 1 }, '10:00', 'Europe/London')).toBe('2026-07-01T10:00:00+01:00');
    expect(formatLocal({ year: 2026, month: 1, day: 1 }, '10:00', 'Europe/London')).toBe('2026-01-01T10:00:00+00:00');
  });
});
