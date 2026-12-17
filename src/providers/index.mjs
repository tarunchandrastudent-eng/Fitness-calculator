import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { httpError } from '../errors.mjs';
import { loadKatori } from './katori.mjs';
import { createFdc } from './fdc.mjs';
import { createOpenFoodFacts } from './openfoodfacts.mjs';
import { createGemini } from './gemini.mjs';

const SOURCE_NOTE = 'Katori Indian recipe matches provide calories and macros only. Add a USDA key for broader food matches and micronutrients; photo portions are approximate.';

export async function createProviders({ config, db, fetchImpl = fetch, now = Date.now }) {
    const katori = loadKatori(await readFile(join(config.root, 'data', 'indian-food-nutrition.csv'), 'utf8'));
    const fdc = createFdc({ apiKey: config.fdcKey, fetchImpl, cache: db.cache, now });
    const openFoodFacts = createOpenFoodFacts({ contact: config.siteContact, fetchImpl, cache: db.cache, now });
    const gemini = createGemini({ apiKey: config.geminiKey, model: config.geminiModel, fetchImpl });

    async function searchFoods(query) {
        const trimmed = String(query || '').trim();
        if (trimmed.length < 2 || trimmed.length > 60) throw httpError(400, 'Search needs 2–60 characters.');
        const indian = katori.search(trimmed, 5);
        let usda = [];
        if (config.fdcKey && indian.length < 8) {
            try { usda = await fdc.search(trimmed); }
            catch (error) { if (!indian.length) throw error; }
        }
        return [...indian, ...usda].slice(0, 8);
    }

    async function scanMeal({ image, notes } = {}) {
        const photo = String(image || '');
        const note = String(notes || '').trim().slice(0, 280);
        if (!/^data:image\/(?:jpeg|png|webp);base64,/.test(photo)) throw httpError(400, 'Choose a JPG, PNG, or WebP food photo.');
        const meal = await gemini.identify(photo, note);
        if (!meal.items.length) throw httpError(422, 'No food could be identified. Try a clearer photo or add a short note.');
        const items = [];
        for (const item of meal.items) {
            const indian = katori.search(`${item.foodSearch} ${item.name}`);
            let usda = [];
            if (config.fdcKey) {
                try { usda = await fdc.search(item.foodSearch); }
                catch (error) { if (!indian.length) throw error; }
            }
            items.push({ ...item, candidates: [...indian, ...usda] });
        }
        return { ...meal, items, sourceNote: SOURCE_NOTE };
    }

    return {
        searchFoods,
        scanMeal,
        lookupBarcode: (barcode) => openFoodFacts.lookup(barcode),
        hasFoodData: katori.count > 0
    };
}
