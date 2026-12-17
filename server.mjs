import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('.', import.meta.url));
const staticFiles = new Set(['index.html', 'style.css', 'meal-scan.css', 'script.js', 'meal-scan.js', 'manifest.json']);
const contentTypes = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2' };
const compressible = new Set(['.html', '.css', '.js', '.json']);

function serveAsset(response, fileName, body, method) {
    const type = extname(fileName);
    const headers = {
        'content-type': contentTypes[type],
        'x-content-type-options': 'nosniff',
        'cache-control': fileName.endsWith('.html') ? 'no-cache' : type === '.woff2' ? 'public, max-age=31536000, immutable' : 'public, max-age=300'
    };
    let payload = body;
    if (compressible.has(type) && method !== 'HEAD') {
        payload = gzipSync(body);
        headers['content-encoding'] = 'gzip';
        headers.vary = 'accept-encoding';
    }
    response.writeHead(200, headers);
    response.end(method === 'HEAD' ? undefined : payload);
}

async function loadEnvFile() {
    try {
        const text = await readFile(join(root, '.env'), 'utf8');
        for (const line of text.split(/\r?\n/)) {
            const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
            if (!match || Object.hasOwn(process.env, match[1])) continue;
            process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
        }
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
}

function sendJson(response, status, value) {
    response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    response.end(JSON.stringify(value));
}

async function readJson(request, limit = 3 * 1024 * 1024) {
    const declared = Number(request.headers['content-length'] || 0);
    if (declared > limit) throw Object.assign(new Error('Request is too large.'), { status: 413 });
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > limit) throw Object.assign(new Error('Request is too large.'), { status: 413 });
        chunks.push(chunk);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { throw Object.assign(new Error('Send a valid JSON request.'), { status: 400 }); }
}

const nutrientDefinitions = {
    calories: { ids: [1008, 2048], unit: 'kcal' },
    protein: { ids: [1003], unit: 'g' },
    carbs: { ids: [1005], unit: 'g' },
    fat: { ids: [1004], unit: 'g' },
    fiber: { ids: [1079], unit: 'g' },
    saturatedFat: { ids: [1258], unit: 'g' },
    sodium: { ids: [1093], unit: 'mg' },
    potassium: { ids: [1092], unit: 'mg' },
    calcium: { ids: [1087], unit: 'mg' },
    iron: { ids: [1089], unit: 'mg' },
    vitaminC: { ids: [1162], unit: 'mg' },
    vitaminA: { ids: [1106], unit: 'µg RAE' },
    vitaminB12: { ids: [1178], unit: 'µg' },
    folate: { ids: [1177], unit: 'µg' }
};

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

function parseCsvLine(line) {
    const cells = [];
    let cell = '';
    let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
        const character = line[index];
        if (character === '"') {
            if (quoted && line[index + 1] === '"') { cell += '"'; index += 1; }
            else quoted = !quoted;
        } else if (character === ',' && !quoted) {
            cells.push(cell); cell = '';
        } else cell += character;
    }
    cells.push(cell);
    return cells;
}

function loadIndianFoodRows(csv) {
    const [headerLine, ...lines] = csv.split(/\r?\n/).filter(Boolean);
    const headers = parseCsvLine(headerLine);
    return lines.map((line) => Object.fromEntries(headers.map((header, index) => [header, parseCsvLine(line)[index] || ''])));
}

const normalizeFoodName = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function searchIndianFoods(query, limit = 3) {
    const normalizedQuery = normalizeFoodName(query);
    if (!normalizedQuery) return [];
    const preparationOrder = { home: 0, restaurant: 1, dhaba: 2 };
    const matches = indianFoodRows
        .filter((food) => {
            const name = normalizeFoodName(food.dish);
            return name && (normalizedQuery === name || normalizedQuery.includes(name));
        });
    const longestMatch = Math.max(0, ...matches.map((food) => normalizeFoodName(food.dish).length));
    return matches.filter((food) => normalizeFoodName(food.dish).length === longestMatch)
        .sort((a, b) => preparationOrder[a.preparation] - preparationOrder[b.preparation])
        .slice(0, limit)
        .map((food) => ({
            id: `katori-${food.slug}-${food.preparation}`,
            label: `${food.dish} · ${food.preparation} · ${food.serving}`,
            source: 'Katori Indian food nutrition dataset · getkatori.com/data · CC BY 4.0',
            nutrients: {
                calories: Number(food.kcal_per_100g),
                protein: Number(food.protein_g_per_100g),
                carbs: Number(food.carbs_g_per_100g),
                fat: Number(food.fat_g_per_100g),
                fiber: null, saturatedFat: null, sodium: null, potassium: null, calcium: null,
                iron: null, vitaminC: null, vitaminA: null, vitaminB12: null, folate: null
            }
        }));
}

async function searchFdc(query) {
    if (!process.env.FDC_API_KEY) return [];
    const response = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(process.env.FDC_API_KEY)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query, dataType: ['Foundation', 'SR Legacy', 'Survey (FNDDS)'], pageSize: 5 }),
        signal: AbortSignal.timeout(18000)
    });
    if (!response.ok) {
        const message = response.status === 401 || response.status === 403 ? 'USDA rejected the FDC_API_KEY. Check the key in .env.' : response.status === 429 ? 'The USDA request limit was reached. Try again in a little while.' : 'The nutrition database is temporarily unavailable.';
        throw Object.assign(new Error(message), { status: response.status === 429 ? 503 : 502, code: 'FDC_LOOKUP_FAILED' });
    }
    const payload = await response.json();
    return (payload.foods || []).filter((food) => food.foodNutrients?.length).map(normalizeFdcFood);
}

const mealSchema = {
    type: 'object',
    properties: {
        mealName: { type: 'string' },
        note: { type: 'string' },
        confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
        items: {
            type: 'array', maxItems: 8,
            items: {
                type: 'object',
                properties: {
                    name: { type: 'string' },
                    foodSearch: { type: 'string' },
                    amountGrams: { type: 'number' },
                    rangeLowGrams: { type: 'number' },
                    rangeHighGrams: { type: 'number' },
                    confidence: { type: 'string', enum: ['low', 'medium', 'high'] }
                },
                required: ['name', 'foodSearch', 'amountGrams', 'rangeLowGrams', 'rangeHighGrams', 'confidence']
            }
        }
    },
    required: ['mealName', 'note', 'confidence', 'items']
};

async function identifyMeal(imageDataUrl, notes) {
    if (!process.env.GEMINI_API_KEY) throw Object.assign(new Error('Add a GEMINI_API_KEY to .env to enable photo analysis.'), { status: 503, code: 'GEMINI_NOT_CONFIGURED' });
    const match = imageDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) throw Object.assign(new Error('Choose a JPG, PNG, or WebP food photo.'), { status: 400 });
    const imageBytes = Buffer.from(match[2], 'base64');
    if (!imageBytes.length || imageBytes.length > 2 * 1024 * 1024) throw Object.assign(new Error('The compressed photo must be smaller than 2 MB.'), { status: 413 });

    const prompt = `Analyze this meal photo for a general wellness food log. Return only the required JSON. Identify visible plated foods and, for mixed dishes, list the most likely substantial ingredients separately only when that makes nutrition lookup more useful. Do not invent exact recipe ingredients, brands, weights, or nutrient values. Estimate edible grams for the visible portion and give a plausible low/high gram range; photo scale is uncertain, so keep the range realistic and confidence conservative. For Indian meals, preserve a recognizable dish name where visible (for example dosa, idli, poha, upma, roti, paratha, dal, sambar, rajma, chole, khichdi, biryani, or a paneer dish). Use a short plain-language cooked-food term in foodSearch; do not infer a region, recipe, or ingredients from appearance alone. Do not break a mixed dish into many speculative spices. If food is unclear, say so in the note and use low confidence. If a packaged product label or brand is visible, include the visible name in foodSearch; do not guess its nutrition facts. User notes: ${notes || 'none'}.`;
    const model = (process.env.GEMINI_MODEL || 'gemini-3.8-flash').replace(/[^A-Za-z0-9._-]/g, '');
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: match[1], data: match[2] } }] }],
            generationConfig: { responseMimeType: 'application/json', responseJsonSchema: mealSchema, temperature: 0.2 }
        }),
        signal: AbortSignal.timeout(60000)
    });
    if (!response.ok) {
        const status = response.status === 429 ? 503 : response.status === 400 ? 502 : response.status >= 500 ? 502 : 502;
        throw Object.assign(new Error(response.status === 429 ? 'Gemini is busy or the API quota was reached. Try again shortly.' : 'Gemini could not analyze this photo. Check the API key and try a clearer image.'), { status, code: 'GEMINI_REQUEST_FAILED' });
    }
    const result = await response.json();
    const text = result.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('');
    if (!text) throw Object.assign(new Error('No meal description came back. Try a clearer photo.'), { status: 502, code: 'GEMINI_EMPTY_RESPONSE' });
    let meal;
    try { meal = JSON.parse(text); }
    catch { throw Object.assign(new Error('The meal description could not be read. Try again.'), { status: 502, code: 'GEMINI_INVALID_RESPONSE' }); }
    if (!Array.isArray(meal.items)) throw Object.assign(new Error('The meal description was incomplete. Try again.'), { status: 502, code: 'GEMINI_INVALID_RESPONSE' });
    return {
        mealName: String(meal.mealName || 'Scanned meal').slice(0, 100),
        note: String(meal.note || '').slice(0, 400),
        confidence: ['low', 'medium', 'high'].includes(meal.confidence) ? meal.confidence : 'low',
        items: meal.items.slice(0, 8).map((item) => {
            const amount = Math.min(2000, Math.max(1, Number(item.amountGrams) || 100));
            const low = Math.min(amount, Math.max(1, Number(item.rangeLowGrams) || amount * 0.75));
            const high = Math.max(amount, Math.min(3000, Number(item.rangeHighGrams) || amount * 1.3));
            return {
                name: String(item.name || 'Unidentified food').slice(0, 100),
                foodSearch: String(item.foodSearch || item.name || '').slice(0, 120),
                amountGrams: amount,
                rangeLowGrams: low,
                rangeHighGrams: high,
                confidence: ['low', 'medium', 'high'].includes(item.confidence) ? item.confidence : 'low'
            };
        })
    };
}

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

async function lookupPackagedFood(barcode) {
    const normalizedBarcode = String(barcode || '').replace(/\s/g, '');
    if (!/^\d{8,14}$/.test(normalizedBarcode)) throw Object.assign(new Error('Enter a valid 8–14 digit barcode.'), { status: 400 });
    const fields = 'code,product_name,brands,quantity,serving_size,nutriments';
    const response = await fetch(`https://world.openfoodfacts.org/api/v3/product/${encodeURIComponent(normalizedBarcode)}.json?fields=${fields}`, {
        headers: { 'user-agent': `FitCalcMealScan/1.0 (${process.env.SITE_CONTACT || 'local development'})` },
        signal: AbortSignal.timeout(16000)
    });
    if (!response.ok) throw Object.assign(new Error('The product database is temporarily unavailable.'), { status: 502 });
    const payload = await response.json();
    // v3 answers status: "success"; older v2 answered status: 1.
    if (!payload.product?.product_name) throw Object.assign(new Error('That barcode was not found. Check the number or add the package label as a note.'), { status: 404 });
    const product = payload.product;
    return {
        mealName: product.product_name,
        item: {
            name: [product.brands, product.product_name].filter(Boolean).join(' · ').slice(0, 120),
            amountGrams: 100,
            rangeLowGrams: 100,
            rangeHighGrams: 100,
            confidence: 'medium',
            candidates: [{ id: `off-${normalizedBarcode}`, label: product.product_name, source: 'Open Food Facts · package label', nutrients: offNutrients(product) }]
        }
    };
}

async function scanMeal(request, response) {
    const body = await readJson(request);
    const image = String(body.image || '');
    const notes = String(body.notes || '').trim().slice(0, 280);
    const imageMatch = image.match(/^data:image\/(?:jpeg|png|webp);base64,/);
    if (!imageMatch) return sendJson(response, 400, { error: 'Choose a JPG, PNG, or WebP food photo.' });
    const meal = await identifyMeal(image, notes);
    if (!meal.items.length) return sendJson(response, 422, { error: 'No food could be identified. Try a clearer photo or add a short note.' });
    const items = [];
    for (const item of meal.items) {
        const indianCandidates = searchIndianFoods(`${item.foodSearch} ${item.name}`);
        let fdcCandidates = [];
        if (process.env.FDC_API_KEY) {
            try { fdcCandidates = await searchFdc(item.foodSearch); }
            catch (error) {
                if (!indianCandidates.length) throw error;
            }
        }
        const candidates = [...indianCandidates, ...fdcCandidates];
        items.push({ ...item, candidates });
    }
    sendJson(response, 200, { ...meal, items, sourceNote: 'Katori Indian recipe matches provide calories and macros only. Add a USDA key for broader food matches and micronutrients; photo portions are approximate.' });
}

async function handle(request, response) {
    const url = new URL(request.url, 'http://localhost');
    if (request.method === 'GET' && url.pathname === '/api/health') {
        return sendJson(response, 200, {
            ok: true,
            geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
            nutritionConfigured: indianFoodRows.length > 0,
            fdcConfigured: Boolean(process.env.FDC_API_KEY),
            model: process.env.GEMINI_MODEL || 'gemini-3.8-flash'
        });
    }
    if (request.method === 'POST' && url.pathname === '/api/meal-scan') return await scanMeal(request, response);
    if (request.method === 'GET' && url.pathname === '/api/food-search') {
        const query = String(url.searchParams.get('q') || '').trim();
        if (query.length < 2 || query.length > 60) return sendJson(response, 400, { error: 'Search needs 2–60 characters.' });
        const indian = searchIndianFoods(query, 5);
        let fdc = [];
        if (process.env.FDC_API_KEY && indian.length < 8) {
            try { fdc = await searchFdc(query); }
            catch (error) { if (!indian.length) throw error; }
        }
        return sendJson(response, 200, { candidates: [...indian, ...fdc].slice(0, 8) });
    }
    if (request.method === 'POST' && url.pathname === '/api/product-lookup') {
        const body = await readJson(request, 8 * 1024);
        return sendJson(response, 200, await lookupPackagedFood(body.barcode));
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return sendJson(response, 405, { error: 'Method not allowed.' });
    const requested = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
    const fileName = normalize(requested).replace(/^([.][.][/\\])+/, '');
    if (!staticFiles.has(fileName) && !/^fonts[\\/][A-Za-z0-9._-]+\.woff2$/.test(fileName)) return sendJson(response, 404, { error: 'Not found.' });
    try {
        const body = await readFile(join(root, fileName));
        serveAsset(response, fileName, body, request.method);
    } catch {
        sendJson(response, 404, { error: 'Not found.' });
    }
}

await loadEnvFile();
const indianFoodRows = loadIndianFoodRows(await readFile(join(root, 'data', 'indian-food-nutrition.csv'), 'utf8'));
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 4173);
createServer((request, response) => {
    handle(request, response).catch((error) => {
        const status = Number(error.status) || 500;
        if (status >= 500) console.error(`Meal scan request failed (${error.code || 'server error'}).`);
        sendJson(response, status, { error: status >= 500 && !error.code ? 'The request could not be completed.' : error.message, code: error.code });
    });
}).listen(port, host, () => console.log(`FitCalc is ready at http://${host}:${port}`));
