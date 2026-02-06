/**
 * Rate Limiter
 *
 * Enforce delays between requests to avoid rate limiting
 */

const { EventEmitter } = require('events');

/**
 * Generate random delay between min and max
 * @param {number} min - Minimum delay in ms
 * @param {number} max - Maximum delay in ms
 * @returns {number} - Random delay
 */
function randomDelay(min, max) {
  return min + Math.random() * (max - min);
}

/**
 * Calculate exponential backoff delay
 * @param {Object} options - Options
 * @param {number} options.attempt - Attempt number (0-indexed)
 * @param {number} options.baseDelay - Base delay in ms
 * @param {number} options.maxDelay - Maximum delay in ms
 * @param {boolean} options.jitter - Add random jitter
 * @returns {number} - Delay in ms
 */
function exponentialBackoff(options) {
  const { attempt, baseDelay, maxDelay = Infinity, jitter = true } = options;

  // Calculate exponential delay: baseDelay * 2^attempt
  let delay = baseDelay * Math.pow(2, attempt);

  // Cap at maxDelay
  delay = Math.min(delay, maxDelay);

  // Add jitter (±20%)
  if (jitter) {
    const jitterAmount = delay * 0.2;
    delay = delay - jitterAmount + Math.random() * (jitterAmount * 2);
  }

  return Math.floor(delay);
}

/**
 * RateLimiter class for enforcing delays between operations
 */
class RateLimiter extends EventEmitter {
  constructor(options = {}) {
    super();

    this.minDelay = options.minDelay || 10000; // 10 seconds default
    this.maxDelay = options.maxDelay || 20000; // 20 seconds default
    this.maxConsecutiveErrors = options.maxConsecutiveErrors || 3;

    this.lastExecutionTime = Date.now(); // Start now so first call also waits
    this.consecutiveErrors = 0;

    // Stats
    this.stats = {
      totalExecutions: 0,
      successfulExecutions: 0,
      failedExecutions: 0,
    };
  }

  /**
   * Wait for required delay then execute function
   * @param {Function} fn - Async function to execute
   * @returns {Promise} - Result of function
   */
  async execute(fn) {
    // Check for max consecutive errors
    if (this.consecutiveErrors >= this.maxConsecutiveErrors) {
      throw new Error(
        `Max consecutive errors reached (${this.maxConsecutiveErrors})`
      );
    }

    // Calculate and wait for delay
    const now = Date.now();
    const timeSinceLastExecution = now - this.lastExecutionTime;
    const requiredDelay = randomDelay(this.minDelay, this.maxDelay);

    if (timeSinceLastExecution < requiredDelay) {
      const waitTime = requiredDelay - timeSinceLastExecution;
      await this.sleep(waitTime);
    }

    this.emit('execute');
    this.lastExecutionTime = Date.now();
    this.stats.totalExecutions++;

    try {
      const result = await fn();

      // Reset error counter on success
      this.consecutiveErrors = 0;
      this.stats.successfulExecutions++;

      this.emit('complete');
      return result;
    } catch (error) {
      this.consecutiveErrors++;
      this.stats.failedExecutions++;

      // Emit error event if there are listeners
      if (this.listenerCount('error') > 0) {
        this.emit('error', error);
      }

      // If we've hit max errors, throw special error
      if (this.consecutiveErrors >= this.maxConsecutiveErrors) {
        throw new Error(
          `Max consecutive errors reached (${this.maxConsecutiveErrors})`
        );
      }

      throw error;
    }
  }

  /**
   * Sleep for specified duration
   * @param {number} ms - Milliseconds to sleep
   * @returns {Promise}
   */
  sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Get current statistics
   * @returns {Object} - Stats
   */
  getStats() {
    return {
      ...this.stats,
      consecutiveErrors: this.consecutiveErrors,
    };
  }
}

module.exports = {
  RateLimiter,
  randomDelay,
  exponentialBackoff,
};
