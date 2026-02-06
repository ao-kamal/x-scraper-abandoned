/**
 * Rate Limiter Tests
 *
 * Enforce delays between requests to avoid rate limiting
 */

const { RateLimiter, randomDelay, exponentialBackoff } = require('./rate-limiter');

describe('randomDelay', () => {
  test('returns value within range', async () => {
    const min = 100;
    const max = 200;

    const delays = [];
    for (let i = 0; i < 10; i++) {
      delays.push(randomDelay(min, max));
    }

    // All delays should be >= min and <= max
    delays.forEach(delay => {
      expect(delay).toBeGreaterThanOrEqual(min);
      expect(delay).toBeLessThanOrEqual(max);
    });
  });

  test('returns different values (randomness)', async () => {
    const delays = [];
    for (let i = 0; i < 5; i++) {
      delays.push(randomDelay(100, 200));
    }

    // At least some variation (not all identical)
    const unique = new Set(delays);
    expect(unique.size).toBeGreaterThan(1);
  });

  test('returns min when min equals max', () => {
    const delay = randomDelay(100, 100);
    expect(delay).toBe(100);
  });
});

describe('exponentialBackoff', () => {
  test('returns base delay on first attempt', () => {
    const delay = exponentialBackoff({ attempt: 0, baseDelay: 1000, jitter: false });
    expect(delay).toBe(1000);
  });

  test('doubles delay each attempt', () => {
    expect(exponentialBackoff({ attempt: 0, baseDelay: 1000, jitter: false })).toBe(1000);
    expect(exponentialBackoff({ attempt: 1, baseDelay: 1000, jitter: false })).toBe(2000);
    expect(exponentialBackoff({ attempt: 2, baseDelay: 1000, jitter: false })).toBe(4000);
    expect(exponentialBackoff({ attempt: 3, baseDelay: 1000, jitter: false })).toBe(8000);
  });

  test('respects max delay', () => {
    const delay = exponentialBackoff({
      attempt: 10,
      baseDelay: 1000,
      maxDelay: 5000,
      jitter: false
    });
    expect(delay).toBe(5000);
  });

  test('adds jitter by default', () => {
    const delays = [];
    for (let i = 0; i < 5; i++) {
      delays.push(exponentialBackoff({ attempt: 1, baseDelay: 1000 }));
    }

    // Should have some variation due to jitter
    const unique = new Set(delays);
    expect(unique.size).toBeGreaterThan(1);
  });
});

describe('RateLimiter', () => {
  test('waits for delay before executing', async () => {
    const limiter = new RateLimiter({ minDelay: 100, maxDelay: 100 });

    const start = Date.now();
    await limiter.execute(async () => 'result');
    const elapsed = Date.now() - start;

    expect(elapsed).toBeGreaterThanOrEqual(100);
  });

  test('returns function result', async () => {
    const limiter = new RateLimiter({ minDelay: 10, maxDelay: 10 });

    const result = await limiter.execute(async () => 'test result');

    expect(result).toBe('test result');
  });

  test('enforces delay between consecutive calls', async () => {
    const limiter = new RateLimiter({ minDelay: 100, maxDelay: 100 });

    const start = Date.now();
    await limiter.execute(async () => 'first');
    await limiter.execute(async () => 'second');
    const elapsed = Date.now() - start;

    // Total should be at least 200ms (100ms delay before each)
    expect(elapsed).toBeGreaterThanOrEqual(200);
  });

  test('handles errors without breaking rate limit', async () => {
    const limiter = new RateLimiter({ minDelay: 50, maxDelay: 50 });

    const start = Date.now();

    // First call fails
    await expect(
      limiter.execute(async () => { throw new Error('fail'); })
    ).rejects.toThrow('fail');

    // Second call still works
    const result = await limiter.execute(async () => 'success');
    expect(result).toBe('success');

    const elapsed = Date.now() - start;
    // Should still have delays between calls
    expect(elapsed).toBeGreaterThanOrEqual(100);
  });

  test('tracks consecutive errors for backoff', async () => {
    const limiter = new RateLimiter({
      minDelay: 10,
      maxDelay: 10,
      maxConsecutiveErrors: 3
    });

    // First two errors should work
    await expect(limiter.execute(async () => { throw new Error('1'); })).rejects.toThrow();
    await expect(limiter.execute(async () => { throw new Error('2'); })).rejects.toThrow();

    // Third error should trigger abort
    await expect(limiter.execute(async () => { throw new Error('3'); }))
      .rejects.toThrow('Max consecutive errors reached');
  });

  test('resets error count on success', async () => {
    const limiter = new RateLimiter({
      minDelay: 10,
      maxDelay: 10,
      maxConsecutiveErrors: 2
    });

    // Error
    await expect(limiter.execute(async () => { throw new Error('fail'); })).rejects.toThrow();

    // Success resets counter
    await limiter.execute(async () => 'success');

    // Error again (counter at 1, not 2)
    await expect(limiter.execute(async () => { throw new Error('fail'); })).rejects.toThrow();

    // This should work (counter at 1, not exceeding max)
    const result = await limiter.execute(async () => 'success');
    expect(result).toBe('success');
  });

  test('emits events for monitoring', async () => {
    const limiter = new RateLimiter({ minDelay: 10, maxDelay: 10 });

    const events = [];
    limiter.on('execute', () => events.push('execute'));
    limiter.on('complete', () => events.push('complete'));

    await limiter.execute(async () => 'result');

    expect(events).toEqual(['execute', 'complete']);
  });

  test('emits error event on failure', async () => {
    const limiter = new RateLimiter({ minDelay: 10, maxDelay: 10 });

    const errors = [];
    limiter.on('error', (err) => errors.push(err.message));

    await expect(
      limiter.execute(async () => { throw new Error('test error'); })
    ).rejects.toThrow();

    expect(errors).toContain('test error');
  });

  test('getStats returns rate limit statistics', async () => {
    const limiter = new RateLimiter({ minDelay: 10, maxDelay: 10 });

    await limiter.execute(async () => 'success');
    await expect(limiter.execute(async () => { throw new Error('fail'); })).rejects.toThrow();

    const stats = limiter.getStats();
    expect(stats.totalExecutions).toBe(2);
    expect(stats.successfulExecutions).toBe(1);
    expect(stats.failedExecutions).toBe(1);
    expect(stats.consecutiveErrors).toBe(1);
  });
});

describe('RateLimiter integration', () => {
  test('simulates realistic scraping scenario', async () => {
    const limiter = new RateLimiter({
      minDelay: 50,
      maxDelay: 50,
      maxConsecutiveErrors: 3
    });

    const results = [];

    // Simulate 5 successful scrapes
    for (let i = 0; i < 5; i++) {
      const result = await limiter.execute(async () => `tweet-${i}`);
      results.push(result);
    }

    expect(results).toEqual(['tweet-0', 'tweet-1', 'tweet-2', 'tweet-3', 'tweet-4']);

    const stats = limiter.getStats();
    expect(stats.totalExecutions).toBe(5);
    expect(stats.successfulExecutions).toBe(5);
  });
});
