const MINUTE = 60_000;
const DAY = 86_400_000;

export function createLimiter({ limit, windowMs, now = Date.now }) {
    const buckets = new Map();
    let sweptAt = 0;

    // Lazily drop expired buckets instead of running a timer.
    function sweep(timestamp) {
        if (timestamp - sweptAt < MINUTE) return;
        sweptAt = timestamp;
        for (const [key, bucket] of buckets) {
            if (bucket.resetAt <= timestamp) buckets.delete(key);
        }
    }

    return {
        take(key) {
            if (limit <= 0) return { allowed: true, retryAfter: 0 };
            const timestamp = now();
            sweep(timestamp);
            const id = String(key);
            let bucket = buckets.get(id);
            if (!bucket || bucket.resetAt <= timestamp) {
                bucket = { count: 0, resetAt: timestamp + windowMs };
                buckets.set(id, bucket);
            }
            if (bucket.count >= limit) {
                return { allowed: false, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - timestamp) / 1000)) };
            }
            bucket.count += 1;
            return { allowed: true, retryAfter: 0 };
        },
        // A successful sign-in clears that key so only failures count toward a lockout.
        reset(key) {
            buckets.delete(String(key));
        }
    };
}

export function createDailyCap({ limit, now = Date.now }) {
    let day = '';
    let count = 0;

    return {
        take() {
            if (limit <= 0) return { allowed: true, retryAfter: 0 };
            const timestamp = now();
            const today = new Date(timestamp).toISOString().slice(0, 10);
            if (today !== day) {
                day = today;
                count = 0;
            }
            if (count >= limit) {
                const nextMidnight = (Math.floor(timestamp / DAY) + 1) * DAY;
                return { allowed: false, retryAfter: Math.max(1, Math.ceil((nextMidnight - timestamp) / 1000)) };
            }
            count += 1;
            return { allowed: true, retryAfter: 0 };
        }
    };
}
