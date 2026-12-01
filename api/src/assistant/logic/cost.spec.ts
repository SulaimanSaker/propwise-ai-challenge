import { callCostUsd } from './cost';

describe('callCostUsd', () => {
  it('prices Haiku 5.5 input and output tokens', () => {
    // 10,000 in at $0.10/M + 1,000 out at $0.50/M
    expect(callCostUsd('claude-haiku-5-5', { input_tokens: 10_000, output_tokens: 1_000 })).toBe(0.0015);
  });

  it('counts cache writes at 1.25x and cache reads at 0.1x the input price', () => {
    expect(
      callCostUsd('claude-sonnet-5-5', {
        input_tokens: 0,
        output_tokens: 0,
        cache_creation_input_tokens: 1_000_000,
        cache_read_input_tokens: 1_000_000,
      }),
    ).toBe(2.5 + 0.2);
  });

  it('uses the long-context price above 100K prompt tokens on Haiku 5.5', () => {
    expect(callCostUsd('claude-haiku-5-5', { input_tokens: 200_000, output_tokens: 0 })).toBe(0.1);
  });

  it('never under-counts an unknown model', () => {
    expect(callCostUsd('claude-something-new', { input_tokens: 1_000_000, output_tokens: 0 })).toBe(4);
  });
});
