/**
 * Lightweight in-memory sliding-window rate limiter keyed by bucket + userId.
 */
class RateLimiter {
  constructor() {
    this.buckets = new Map(); // `${bucket}:${userId}` -> number[]
  }

  check(bucket, userId, maxEvents, windowMs) {
    if (!userId) return { allowed: true, retryAfterMs: 0 };
    const key = `${bucket}:${userId}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (this.buckets.get(key) || []).filter((ts) => ts > cutoff);

    if (timestamps.length >= maxEvents) {
      const oldest = timestamps[0];
      const retryAfterMs = Math.max(250, oldest + windowMs - now);
      this.buckets.set(key, timestamps);
      return { allowed: false, retryAfterMs, count: timestamps.length };
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
    return { allowed: true, retryAfterMs: 0, count: timestamps.length };
  }

  reset(bucket, userId) {
    this.buckets.delete(`${bucket}:${userId}`);
  }
}

module.exports = new RateLimiter();
