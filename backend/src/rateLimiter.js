// Four rate-limiting algorithms. Each exposes check(key) -> { allowed, retryAfter }.
const LIMIT = Number(process.env.RATE_LIMIT_MAX) || 20; // max requests...
const WINDOW = 60;                                       // ...per 60 seconds

// 1. FIXED WINDOW: count requests per time slot.
// Cheap, but allows up to 2x the limit around window edges.
class FixedWindowLimiter {
  constructor(limit, windowSec) {
    this.limit = limit;
    this.window = windowSec;
    this.state = new Map(); // key -> [windowId, count]
  }
  check(key) {
    const now = Date.now() / 1000;
    const windowId = Math.floor(now / this.window);
    let [current, count] = this.state.get(key) ?? [windowId, 0];
    if (current !== windowId) {
      current = windowId;
      count = 0;
    }
    if (count >= this.limit) {
      return { allowed: false, retryAfter: this.window - (now % this.window) };
    }
    this.state.set(key, [current, count + 1]);
    return { allowed: true };
  }
  prune() {
    const windowId = Math.floor(Date.now() / 1000 / this.window);
    for (const [key, [current]] of this.state) {
      if (current < windowId) this.state.delete(key);
    }
  }
}

// 2. SLIDING WINDOW LOG: store every timestamp in the window.
// Exact, but memory grows with the limit.
class SlidingWindowLogLimiter {
  constructor(limit, windowSec) {
    this.limit = limit;
    this.window = windowSec;
    this.hits = new Map(); // key -> [timestamps]
  }
  check(key) {
    const now = Date.now() / 1000;
    const log = this.hits.get(key) ?? [];
    while (log.length && log[0] <= now - this.window) log.shift();
    if (log.length >= this.limit) {
      return { allowed: false, retryAfter: log[0] + this.window - now };
    }
    log.push(now);
    this.hits.set(key, log);
    return { allowed: true };
  }
  prune() {
    const now = Date.now() / 1000;
    for (const [key, log] of this.hits) {
      if (log.length === 0 || log[log.length - 1] <= now - this.window) this.hits.delete(key);
    }
  }
}

// 3. TOKEN BUCKET: refills steadily and allows bursts up to capacity.
// The most common choice for public APIs.
class TokenBucketLimiter {
  constructor(capacity, refillPerSec) {
    this.capacity = capacity;
    this.rate = refillPerSec;
    this.state = new Map(); // key -> { tokens, last }
  }
  check(key) {
    const now = Date.now() / 1000;
    const s = this.state.get(key) ?? { tokens: this.capacity, last: now };
    const tokens = Math.min(this.capacity, s.tokens + (now - s.last) * this.rate);
    if (tokens < 1) {
      return { allowed: false, retryAfter: (1 - tokens) / this.rate };
    }
    this.state.set(key, { tokens: tokens - 1, last: now });
    return { allowed: true };
  }
  prune() {
    const now = Date.now() / 1000;
    for (const [key, s] of this.state) {
      if (s.tokens + (now - s.last) * this.rate >= this.capacity) this.state.delete(key);
    }
  }
}

// 4. LEAKY BUCKET (meter): the bucket drains at a constant rate; overflow is rejected.
// Gives a smooth output rate with no bursts.
class LeakyBucketLimiter {
  constructor(capacity, leakPerSec) {
    this.capacity = capacity;
    this.leak = leakPerSec;
    this.state = new Map(); // key -> { level, last }
  }
  check(key) {
    const now = Date.now() / 1000;
    const s = this.state.get(key) ?? { level: 0, last: now };
    const level = Math.max(0, s.level - (now - s.last) * this.leak);
    if (level + 1 > this.capacity) {
      return { allowed: false, retryAfter: (level + 1 - this.capacity) / this.leak };
    }
    this.state.set(key, { level: level + 1, last: now });
    return { allowed: true };
  }
  prune() {
    const now = Date.now() / 1000;
    for (const [key, s] of this.state) {
      if (s.level - (now - s.last) * this.leak <= 0) this.state.delete(key);
    }
  }
}

function makeLimiter(name) {
  switch (name) {
    case "fixed_window":   return new FixedWindowLimiter(LIMIT, WINDOW);
    case "sliding_window": return new SlidingWindowLogLimiter(LIMIT, WINDOW);
    case "token_bucket":   return new TokenBucketLimiter(LIMIT, LIMIT / WINDOW);
    case "leaky_bucket":   return new LeakyBucketLimiter(LIMIT, LIMIT / WINDOW);
    default: throw new Error(`Unknown RATE_LIMIT_ALGO: ${name}`);
  }
}

const limiter = makeLimiter(process.env.RATE_LIMIT_ALGO || "sliding_window");
// Drop idle keys every minute so the Maps cannot grow forever.
setInterval(() => limiter.prune(), 60_000).unref();

// Express middleware: 429 with Retry-After when the limit is exceeded.
export function rateLimit(req, res, next) {
  const result = limiter.check(req.ip);
  if (!result.allowed) {
    const seconds = Math.max(1, Math.ceil(result.retryAfter));
    res.set("Retry-After", String(seconds));
    return res.status(429).json({ detail: `Too many requests. Retry in ${seconds}s` });
  }
  next();
}
