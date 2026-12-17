import { createBreaker } from './breaker.mjs';
import { httpError } from '../errors.mjs';

const CACHE_TTL = 24 * 60 * 60 * 1000;
const RETRY_DELAY_MS = 250;

const nutrientDefinitions = {
    calories: { ids: [1008, 2048] },
    protein: { ids: [1003] },
    carbs: { ids: [1005] },
    fat: { ids: [1004] },
    fiber: { ids: [1079] },
    saturatedFat: { ids: [1258] },
    sodium: { ids: [1093] },
    potassium: { ids: [1092] },
    calcium: { ids: [1087] },
    iron: { ids: [1089] },
    vitaminC: { ids: [1162] },
    vitaminA: { ids: [1106] },
    vitaminB12: { ids: [1178] },
    folate: { ids: [1177] }
};

const normalizeQuery = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function nutrientsFromFdc(food) {
    const nutrients = {};
    for (const [key, definition] of Object.entries(nutrientDefinitions)) {
        const match = (food.foodNutrients || []).find((item) => definition.ids.includes(Number(item.nutrientId ?? item.nutrient?.id)));
        const value = Number(match?.value ?? match?.amount);
        nutrients[key] = Number.isFinite(value) ? value : null;
    }
    return nutrients;
}

function normalizeFdcFood(food) {
    return {
        id: `fdc-${food.fdcId}`,
        label: food.description,
        source: food.dataType ? `USDA FoodData Central · ${food.dataType}` : 'USDA FoodData Central',
        nutrients: nutrientsFromFdc(food)
    };
}

function failureFor(status) {
    const message = status === 401 || status === 403 ? 'USDA rejected the FDC_API_KEY. Check the key in .env.'
        : status === 429 ? 'The USDA request limit was reached. Try again in a little while.'
            : 'The nutrition database is temporarily unavailable.';
    return httpError(status === 429 ? 503 : 502, message, 'FDC_LOOKUP_FAILED');
}

export function createFdc({ apiKey, fetchImpl = fetch, cache, now = Date.now } = {}) {
    const breaker = createBreaker({ now });

    // Returns { payload } on success or { error, retryable } so the retry decision stays local.
    async function requestOnce(query) {
        let response;
        try {
            response = await fetchImpl(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(apiKey)}`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ query, dataType: ['Foundation', 'SR Legacy', 'Survey (FNDDS)'], pageSize: 5 }),
                signal: AbortSignal.timeout(18000)
            });
        } catch (error) {
            return { error, retryable: true };
        }
        if (!response.ok) return { error: failureFor(response.status), retryable: response.status >= 500 };
        try {
            return { payload: await response.json() };
        } catch (error) {
            return { error, retryable: true };
        }
    }

    async function fetchResults(query) {
        for (let attempt = 1; ; attempt += 1) {
            const result = await requestOnce(query);
            if (result.payload) {
                return (result.payload.foods || []).filter((food) => food.foodNutrients?.length).map(normalizeFdcFood);
            }
            if (!result.retryable || attempt === 2) {
                if (result.error?.status) throw result.error;
                throw failureFor(503);
            }
            await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
        }
    }

    return {
        async search(query) {
            if (!apiKey) return [];
            const key = `fdc:${normalizeQuery(query)}`;
            const cached = cache?.get('search', key, CACHE_TTL);
            if (cached) return cached;
            const results = await breaker.run(() => fetchResults(query));
            cache?.set('search', key, results);
            return results;
        }
    };
}
