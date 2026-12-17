import { httpError } from '../errors.mjs';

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

export function createGemini({ apiKey, model = 'gemini-3.8-flash', fetchImpl = fetch } = {}) {
    const safeModel = String(model).replace(/[^A-Za-z0-9._-]/g, '') || 'gemini-3.8-flash';

    return {
        async identify(imageDataUrl, notes) {
            if (!apiKey) throw httpError(503, 'Add a GEMINI_API_KEY to .env to enable photo analysis.', 'GEMINI_NOT_CONFIGURED');
            const match = String(imageDataUrl || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
            if (!match) throw httpError(400, 'Choose a JPG, PNG, or WebP food photo.');
            const imageBytes = Buffer.from(match[2], 'base64');
            if (!imageBytes.length || imageBytes.length > 2 * 1024 * 1024) throw httpError(413, 'The compressed photo must be smaller than 2 MB.');

            const prompt = `Analyze this meal photo for a general wellness food log. Return only the required JSON. Identify visible plated foods and, for mixed dishes, list the most likely substantial ingredients separately only when that makes nutrition lookup more useful. Do not invent exact recipe ingredients, brands, weights, or nutrient values. Estimate edible grams for the visible portion and give a plausible low/high gram range; photo scale is uncertain, so keep the range realistic and confidence conservative. For Indian meals, preserve a recognizable dish name where visible (for example dosa, idli, poha, upma, roti, paratha, dal, sambar, rajma, chole, khichdi, biryani, or a paneer dish). Use a short plain-language cooked-food term in foodSearch; do not infer a region, recipe, or ingredients from appearance alone. Do not break a mixed dish into many speculative spices. If food is unclear, say so in the note and use low confidence. If a packaged product label or brand is visible, include the visible name in foodSearch; do not guess its nutrition facts. User notes: ${notes || 'none'}.`;
            const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`, {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
                body: JSON.stringify({
                    contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: match[1], data: match[2] } }] }],
                    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: mealSchema, temperature: 0.2 }
                }),
                signal: AbortSignal.timeout(60000)
            });
            if (!response.ok) {
                const status = response.status === 429 ? 503 : 502;
                throw httpError(status, response.status === 429 ? 'Gemini is busy or the API quota was reached. Try again shortly.' : 'Gemini could not analyze this photo. Check the API key and try a clearer image.', 'GEMINI_REQUEST_FAILED');
            }
            const result = await response.json();
            const text = result.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('');
            if (!text) throw httpError(502, 'No meal description came back. Try a clearer photo.', 'GEMINI_EMPTY_RESPONSE');
            let meal;
            try { meal = JSON.parse(text); }
            catch { throw httpError(502, 'The meal description could not be read. Try again.', 'GEMINI_INVALID_RESPONSE'); }
            if (!Array.isArray(meal.items)) throw httpError(502, 'The meal description was incomplete. Try again.', 'GEMINI_INVALID_RESPONSE');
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
    };
}
