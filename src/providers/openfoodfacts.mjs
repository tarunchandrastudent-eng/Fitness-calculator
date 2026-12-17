import { createBreaker } from './breaker.mjs';
import { httpError } from '../errors.mjs';

const CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
const FIELDS = 'code,product_name,brands,quantity,serving_size,nutriments';

function offNutrients(product) {
    const raw = product.nutriments || {};
    const number = (...keys) => {
        for (const key of keys) {
            const value = Number(raw[key]);
            if (Number.isFinite(value)) return value;
        }
        return null;
    };
    const convert = (value, multiplier) => value === null ? null : value * multiplier;
    const sodiumGrams = number('sodium_100g');
    return {
        calories: number('energy-kcal_100g') ?? (number('energy-kj_100g') !== null ? number('energy-kj_100g') / 4.184 : null),
        protein: number('proteins_100g'), carbs: number('carbohydrates_100g'), fat: number('fat_100g'),
        fiber: number('fiber_100g'), saturatedFat: number('saturated-fat_100g'),
        sodium: sodiumGrams === null ? null : sodiumGrams * 1000,
        potassium: convert(number('potassium_100g'), 1000),
        calcium: convert(number('calcium_100g'), 1000),
        iron: convert(number('iron_100g'), 1000),
        vitaminC: convert(number('vitamin-c_100g', 'vitamin-c'), 1000),
        vitaminA: convert(number('vitamin-a_100g', 'vitamin-a-rae_100g'), 1000000),
        vitaminB12: convert(number('vitamin-b12_100g'), 1000000),
        folate: convert(number('folates_100g', 'folate_100g'), 1000000)
    };
}

export function createOpenFoodFacts({ contact = 'local development', fetchImpl = fetch, cache, now = Date.now } = {}) {
    const breaker = createBreaker({ now });

    async function request(barcode) {
        const response = await fetchImpl(`https://world.openfoodfacts.org/api/v3/product/${encodeURIComponent(barcode)}.json?fields=${FIELDS}`, {
            headers: { 'user-agent': `FitCalcMealScan/1.0 (${contact})` },
            signal: AbortSignal.timeout(16000)
        });
        if (!response.ok) throw httpError(502, 'The product database is temporarily unavailable.');
        const payload = await response.json();
        // v3 answers status: "success"; older v2 answered status: 1.
        if (!payload.product?.product_name) throw httpError(404, 'That barcode was not found. Check the number or add the package label as a note.');
        const product = payload.product;
        return {
            mealName: product.product_name,
            item: {
                name: [product.brands, product.product_name].filter(Boolean).join(' · ').slice(0, 120),
                amountGrams: 100,
                rangeLowGrams: 100,
                rangeHighGrams: 100,
                confidence: 'medium',
                candidates: [{ id: `off-${barcode}`, label: product.product_name, source: 'Open Food Facts · package label', nutrients: offNutrients(product) }]
            }
        };
    }

    return {
        async lookup(barcode) {
            const normalizedBarcode = String(barcode || '').replace(/\s/g, '');
            if (!/^\d{8,14}$/.test(normalizedBarcode)) throw httpError(400, 'Enter a valid 8–14 digit barcode.');
            const key = `off:${normalizedBarcode}`;
            const cached = cache?.get('barcode', key, CACHE_TTL);
            if (cached) return cached;
            const result = await breaker.run(() => request(normalizedBarcode));
            cache?.set('barcode', key, result);
            return result;
        }
    };
}
