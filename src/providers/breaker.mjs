import { httpError } from '../errors.mjs';

// Consecutive-failure breaker with a time-based cooldown; no timers, so cooldown is checked on call.
export function createBreaker({ threshold = 3, cooldownMs = 60000, now = Date.now } = {}) {
    let failures = 0;
    let openedAt = 0;

    return {
        async run(fn) {
            if (failures >= threshold) {
                if (now() - openedAt < cooldownMs) {
                    throw httpError(503, 'The nutrition service is temporarily unavailable. Try again shortly.', 'UPSTREAM_UNAVAILABLE');
                }
                failures = 0;
            }
            try {
                const value = await fn();
                failures = 0;
                return value;
            } catch (error) {
                failures += 1;
                if (failures >= threshold) openedAt = now();
                throw error;
            }
        }
    };
}
