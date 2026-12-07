/* Gemini identifies foods; database records supply nutrients; people confirm portions. */
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const storageKey = 'fitcalc-meal-log-v1';
    const mainNutrients = ['calories', 'protein', 'carbs', 'fat'];
    const microNutrients = [
        ['fiber', 'Fiber', 'g'], ['saturatedFat', 'Saturated fat', 'g'], ['sodium', 'Sodium', 'mg'], ['potassium', 'Potassium', 'mg'],
        ['calcium', 'Calcium', 'mg'], ['iron', 'Iron', 'mg'], ['vitaminC', 'Vitamin C', 'mg'], ['vitaminA', 'Vitamin A', 'µg RAE'],
        ['vitaminB12', 'Vitamin B12', 'µg'], ['folate', 'Folate', 'µg']
    ];
    let serverReady = false;
    let scanReady = false;
    let currentImage = null;
    let imageUrl = null;
    let draft = null;

    function safeGet(key) { try { return localStorage.getItem(key); } catch (_) { return null; } }
    function safeSet(key, value) { try { localStorage.setItem(key, value); return true; } catch (_) { return false; } }
    function localDate() {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    }
    function format(value, digits = 0) {
        return Number(value).toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits });
    }
    function create(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }
    function showStatus(message, state = '') {
        const status = $('meal-service-status');
        status.textContent = message;
        if (state) status.dataset.state = state;
        else delete status.dataset.state;
    }
    function getMeals() {
        try {
            const stored = JSON.parse(safeGet(storageKey) || '[]');
            return Array.isArray(stored) ? stored.filter((meal) => meal && meal.date && Array.isArray(meal.items)) : [];
        } catch (_) { return []; }
    }
    function getTodaysMeals() { return getMeals().filter((meal) => meal.date === localDate()); }
    function selectedCandidate(item) {
        return (item.candidates || []).find((candidate) => candidate.id === item.selectedId) || item.candidates?.[0] || null;
    }
    function itemValue(item, nutrient, grams = item.amountGrams) {
        const candidate = selectedCandidate(item);
        const value = candidate?.nutrients?.[nutrient];
        return value !== null && value !== undefined && Number.isFinite(Number(value)) && Number.isFinite(Number(grams)) ? Number(value) * Number(grams) / 100 : null;
    }
    function sumItems(items, nutrient) {
        if (!items.length) return null;
        const values = items.map((item) => itemValue(item, nutrient));
        if (values.some((value) => value === null)) return null;
        return values.reduce((total, value) => total + value, 0);
    }
    function mealTotals(meal) {
        const totals = {};
        for (const nutrient of [...mainNutrients, ...microNutrients.map(([key]) => key)]) totals[nutrient] = sumItems(meal.items || [], nutrient);
        return totals;
    }
    function getTargets() {
        try {
            const value = JSON.parse(safeGet('fitcalc-results') || 'null');
            if (!value) return null;
            const target = Number(value.targetCalories ?? value.target);
            const protein = Number(value.protein ?? value.proteinGrams);
            const carbs = Number(value.carbs ?? value.carbsGrams);
            const fat = Number(value.fat ?? value.fatGrams);
            return [target, protein, carbs, fat].every(Number.isFinite) ? { calories: target, protein, carbs, fat } : null;
        } catch (_) { return null; }
    }
    function remainingText(target, eaten, unit) {
        if (!Number.isFinite(target) || !Number.isFinite(eaten)) return 'Unavailable';
        const diff = target - eaten;
        if (Math.abs(diff) < (unit === 'kcal' ? 1 : 0.5)) return `Target reached · ${format(target)} ${unit}`;
        return diff > 0 ? `${format(diff, unit === 'kcal' ? 0 : 1)} ${unit} left` : `${format(Math.abs(diff), unit === 'kcal' ? 0 : 1)} ${unit} over target`;
    }

    async function checkService() {
        try {
            const response = await fetch('/api/health', { cache: 'no-store' });
            if (!response.ok) throw new Error('Server not ready');
            const health = await response.json();
            serverReady = Boolean(health.ok);
            scanReady = serverReady && health.geminiConfigured && health.nutritionConfigured;
            $('meal-scan-button').disabled = !scanReady;
            $('meal-barcode-form').querySelector('button').disabled = !serverReady;
            if (scanReady) showStatus(`Ready · ${health.model} photo reading + Indian recipe matches${health.fdcConfigured ? ' and USDA food matches' : ''}. Photo nutrition is an estimate.`, 'ready');
            else if (serverReady) showStatus('Add GEMINI_API_KEY to .env to enable photo reading. Indian recipe matches and packaged barcode lookup are available now.', 'error');
        } catch (_) {
            serverReady = false;
            scanReady = false;
            $('meal-scan-button').disabled = true;
            $('meal-barcode-form').querySelector('button').disabled = true;
            showStatus('Meal scan server is not running. Start FitCalc with npm run start, then open http://localhost:4173.', 'error');
        }
    }

    async function compressImage(file) {
        if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPG, PNG, or WebP image.');
        if (file.size > 12 * 1024 * 1024) throw new Error('Choose a photo smaller than 12 MB.');
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        const context = canvas.getContext('2d', { alpha: false });
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        let blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
        if (!blob) throw new Error('This browser could not prepare the photo. Try another image.');
        if (blob.size > 1.85 * 1024 * 1024) blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.68));
        if (!blob || blob.size > 2 * 1024 * 1024) throw new Error('This photo is too large to send. Choose a smaller image.');
        return await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error('Could not read the photo. Try another image.'));
            reader.readAsDataURL(blob);
        });
    }

    function normalizeDraft(data) {
        const items = (data.items || []).map((item) => {
            const candidates = Array.isArray(item.candidates) ? item.candidates : [];
            return { ...item, candidates, selectedId: candidates[0]?.id || '', amountGrams: Number(item.amountGrams) || 100 };
        });
        return { mealName: String(data.mealName || 'Scanned meal'), note: String(data.note || ''), confidence: String(data.confidence || 'low'), items };
    }

    function renderItemRows() {
        const host = $('meal-items');
        host.replaceChildren();
        draft.items.forEach((item, index) => {
            const row = create('div', 'meal-item-row');
            const nameField = create('div', 'meal-item-field');
            const nameId = `meal-item-name-${index}`;
            const nameLabel = create('label', '', 'Food in frame');
            nameLabel.htmlFor = nameId;
            const nameInput = create('input');
            nameInput.type = 'text'; nameInput.id = nameId; nameInput.maxLength = 100; nameInput.value = item.name;
            nameInput.addEventListener('input', () => { draft.items[index].name = nameInput.value; recomputeDraft(); });
            nameField.append(nameLabel, nameInput);

            const amountField = create('div', 'meal-item-field');
            const amountId = `meal-item-grams-${index}`;
            const amountLabel = create('label', '', 'Amount · grams');
            amountLabel.htmlFor = amountId;
            const amountInput = create('input');
            amountInput.type = 'number'; amountInput.id = amountId; amountInput.min = '1'; amountInput.max = '3000'; amountInput.step = '1'; amountInput.value = String(Math.round(item.amountGrams));
            const range = create('small', '', `Visual range: ${format(item.rangeLowGrams || item.amountGrams)}–${format(item.rangeHighGrams || item.amountGrams)} g`);
            amountInput.addEventListener('input', () => {
                const value = Number(amountInput.value);
                if (Number.isFinite(value) && value >= 1 && value <= 3000) { draft.items[index].amountGrams = value; recomputeDraft(); }
            });
            amountField.append(amountLabel, amountInput, range);

            const candidateField = create('div', 'meal-item-field meal-item-candidate');
            const candidateLabel = create('label', '', item.candidates.length ? 'Nutrition record' : 'Nutrition match');
            const candidateId = `meal-item-match-${index}`;
            candidateLabel.htmlFor = candidateId;
            const candidateSelect = create('select'); candidateSelect.id = candidateId;
            if (!item.candidates.length) {
                const option = create('option', '', 'No reliable match — remove this item');
                candidateSelect.add(option); candidateSelect.disabled = true;
            } else {
                item.candidates.forEach((candidate) => {
                    const option = create('option', '', `${candidate.label} · ${candidate.source}`);
                    option.value = candidate.id; option.selected = candidate.id === item.selectedId; candidateSelect.add(option);
                });
                candidateSelect.addEventListener('change', () => { draft.items[index].selectedId = candidateSelect.value; recomputeDraft(); });
            }
            const source = create('small', '', item.candidates.length ? selectedCandidate(item)?.source || '' : 'Remove or rescan with a clearer food note.');
            candidateField.append(candidateLabel, candidateSelect, source);

            const remove = create('button', 'meal-remove-item', '×');
            remove.type = 'button'; remove.setAttribute('aria-label', `Remove ${item.name || 'food'} from this scan`);
            remove.addEventListener('click', () => {
                draft.items.splice(index, 1);
                if (!draft.items.length) { clearDraft(); return; }
                renderItemRows(); recomputeDraft();
            });
            row.append(nameField, amountField, candidateField, remove);
            host.append(row);
        });
        const incomplete = draft.items.some((item) => !selectedCandidate(item));
        $('meal-add-button').disabled = incomplete;
        const usesIndianRecipeData = draft.items.some((item) => selectedCandidate(item)?.id?.startsWith('katori-'));
        $('meal-source-note').textContent = incomplete
            ? 'A food has no nutrition match. Remove it to log the matched items, or scan again with a clearer note.'
            : usesIndianRecipeData
                ? 'Indian recipe values include calories and macros only. Unlisted micronutrients stay blank; check the food match and portion before saving.'
                : 'Check food matches and portions before you add this estimate. Nutrition fields missing from a source stay blank.';
    }

    function renderMicros(items) {
        const host = $('meal-micro-grid');
        host.replaceChildren();
        for (const [key, label, unit] of microNutrients) {
            const value = sumItems(items, key);
            const cell = create('div', 'meal-micro');
            cell.append(create('span', '', label), create('strong', '', value === null ? '—' : `${format(value, value < 10 ? 1 : 0)} ${unit}`));
            host.append(cell);
        }
    }

    function dailyValues(meals = getTodaysMeals()) {
        const totals = {};
        for (const nutrient of mainNutrients) {
            const dailyItems = meals.flatMap((meal) => meal.items || []);
            totals[nutrient] = sumItems(dailyItems, nutrient);
        }
        return totals;
    }

    function recomputeDraft() {
        if (!draft) return;
        const items = draft.items.filter((item) => selectedCandidate(item));
        const complete = items.length === draft.items.length && items.length > 0 && mainNutrients.every((nutrient) => sumItems(items, nutrient) !== null);
        const calories = sumItems(items, 'calories');
        $('meal-total-calories').textContent = calories === null ? '—' : format(calories);
        $('meal-total-protein').textContent = sumItems(items, 'protein') === null ? '—' : format(sumItems(items, 'protein'), 1);
        $('meal-total-carbs').textContent = sumItems(items, 'carbs') === null ? '—' : format(sumItems(items, 'carbs'), 1);
        $('meal-total-fat').textContent = sumItems(items, 'fat') === null ? '—' : format(sumItems(items, 'fat'), 1);

        const low = items.reduce((sum, item) => {
            const value = itemValue(item, 'calories', item.rangeLowGrams || item.amountGrams);
            return value === null ? NaN : sum + value;
        }, 0);
        const high = items.reduce((sum, item) => {
            const value = itemValue(item, 'calories', item.rangeHighGrams || item.amountGrams);
            return value === null ? NaN : sum + value;
        }, 0);
        $('meal-calorie-range').textContent = Number.isFinite(low) && Number.isFinite(high) ? `Likely ${format(low)}–${format(high)} kcal from portion range` : 'Portion range unavailable for this match';
        renderMicros(items);
        $('meal-add-button').disabled = !complete;
        renderDraftDaySummary(items);
        renderDailyLog();
    }

    function renderDraftDaySummary(items) {
        const box = $('meal-day-summary');
        box.replaceChildren();
        const heading = create('h4', '', 'After this meal');
        const targets = getTargets();
        if (!targets) {
            const message = create('p', '', 'Calculate your daily targets above to see what remains. You can still review this meal estimate.');
            box.append(heading, message); return;
        }
        const todays = getTodaysMeals();
        const logged = dailyValues(todays);
        const meal = {};
        for (const nutrient of mainNutrients) meal[nutrient] = sumItems(items, nutrient);
        const afterMeal = (nutrient, unit) => {
            if (!Number.isFinite(meal[nutrient])) return 'Unavailable until each food has a nutrient match';
            return remainingText(targets[nutrient], (todays.length ? logged[nutrient] || 0 : 0) + meal[nutrient], unit);
        };
        const lines = [
            `Calories · ${afterMeal('calories', 'kcal')}`,
            `Protein · ${afterMeal('protein', 'g')}`,
            `Carbs · ${afterMeal('carbs', 'g')}`,
            `Fat · ${afterMeal('fat', 'g')}`
        ];
        const message = create('p', '', lines.join('  ·  '));
        box.append(heading, message);
    }

    function renderDailyLog() {
        const meals = getTodaysMeals();
        $('meal-log-count').textContent = meals.length ? `${meals.length} meal${meals.length === 1 ? '' : 's'} logged` : 'No meals added';
        const list = $('meal-log-list'); list.replaceChildren();
        if (!meals.length) list.append(create('p', 'meal-empty-log', 'Your meal history is empty. Add a checked scan to start today.'));
        meals.forEach((meal) => {
            const row = create('div', 'meal-log-row');
            const title = create('strong', '', meal.title || 'Meal');
            const total = mealTotals(meal);
            const amount = create('span', '', `${total.calories === null ? '—' : `${format(total.calories)} kcal`} · ${total.protein === null ? '—' : `${format(total.protein, 1)} g protein`}`);
            const remove = create('button', '', 'Remove');
            remove.type = 'button';
            remove.addEventListener('click', () => {
                const updated = getMeals().filter((entry) => entry.id !== meal.id);
                safeSet(storageKey, JSON.stringify(updated)); renderDailyLog(); if (draft) recomputeDraft();
            });
            row.append(title, amount, remove); list.append(row);
        });

        const targets = getTargets();
        const progress = $('meal-day-progress');
        const totals = dailyValues(meals);
        if (!targets) progress.textContent = meals.length ? 'Set a calorie and macro target above to see your remaining amounts.' : '';
        else if (!meals.length) progress.textContent = `Daily targets · ${format(targets.calories)} kcal · ${format(targets.protein)} g protein · ${format(targets.carbs)} g carbs · ${format(targets.fat)} g fat`;
        else progress.textContent = `Today · ${remainingText(targets.calories, totals.calories, 'kcal')} · protein ${remainingText(targets.protein, totals.protein, 'g')} · carbs ${remainingText(targets.carbs, totals.carbs, 'g')} · fat ${remainingText(targets.fat, totals.fat, 'g')}`;
    }

    function showDraft() {
        $('meal-analysis').classList.remove('hidden');
        $('meal-analysis-title').textContent = draft.mealName || 'Your detected meal';
        $('meal-confidence').textContent = `${draft.confidence} visual confidence`;
        $('meal-ai-note').textContent = draft.note || 'Check each detected food and portion. Estimates can miss ingredients hidden in mixed dishes.';
        renderItemRows(); recomputeDraft();
        $('meal-analysis').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function clearDraft(message = '') {
        draft = null;
        $('meal-analysis').classList.add('hidden');
        $('meal-photo').value = '';
        currentImage = null;
        $('meal-photo-preview').classList.add('hidden');
        $('meal-photo-preview').removeAttribute('src');
        $('meal-photo-title').textContent = 'Take a photo or choose one';
        $('meal-photo-hint').textContent = 'One clear photo · JPG, PNG or WebP · up to 12 MB';
        if (imageUrl) URL.revokeObjectURL(imageUrl);
        imageUrl = null;
        $('meal-notes').value = '';
        $('meal-barcode').value = '';
        showStatus(message || (scanReady ? 'Ready · photo portions are estimates; check the food matches before logging.' : 'Scan cleared. Configure the API keys to enable another photo scan.'), message ? 'ready' : '');
    }

    $('meal-photo').addEventListener('change', () => {
        const file = $('meal-photo').files?.[0];
        if (!file) return;
        try {
            if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) throw new Error('Choose a JPG, PNG, or WebP photo smaller than 12 MB.');
            currentImage = file;
            if (imageUrl) URL.revokeObjectURL(imageUrl);
            imageUrl = URL.createObjectURL(file);
            $('meal-photo-preview').src = imageUrl;
            $('meal-photo-preview').classList.remove('hidden');
            $('meal-photo-title').textContent = file.name;
            $('meal-photo-hint').textContent = 'Photo selected · FitCalc will resize it before sending.';
            showStatus(scanReady ? 'Photo ready. Add context if useful, then read the plate.' : 'Photo ready. Configure the server keys before analysis.');
        } catch (error) { currentImage = null; showStatus(error.message, 'error'); }
    });

    $('meal-scan-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!scanReady) return showStatus('Add the Gemini and USDA keys in .env, then restart the server.', 'error');
        if (!currentImage) return showStatus('Choose a meal photo first.', 'error');
        const button = $('meal-scan-button'); button.disabled = true;
        showStatus('Reading foods and matching nutrition records…');
        try {
            const image = await compressImage(currentImage);
            const response = await fetch('/api/meal-scan', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ image, notes: $('meal-notes').value.trim() })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Meal scan failed. Try another photo.');
            draft = normalizeDraft(data);
            showStatus('Review the food matches and adjust grams before logging.', 'ready');
            showDraft();
        } catch (error) { showStatus(error.message || 'Meal scan failed. Try another photo.', 'error'); }
        finally { button.disabled = !scanReady; }
    });

    $('meal-barcode-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const barcode = $('meal-barcode').value.trim();
        if (!serverReady) return showStatus('Start FitCalc with npm run start to look up product barcodes.', 'error');
        if (!barcode) return showStatus('Enter the digits printed under the barcode.', 'error');
        const button = $('meal-barcode-form').querySelector('button'); button.disabled = true;
        showStatus('Looking for the package label…');
        try {
            const response = await fetch('/api/product-lookup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ barcode }) });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Product lookup failed.');
            if (!draft) draft = { mealName: data.mealName || 'Packaged food', note: 'Label lookup · starting portion is 100 g; adjust it to the amount eaten.', confidence: 'label data', items: [] };
            draft.items.push({ ...data.item, rangeLowGrams: 100, rangeHighGrams: 100, candidates: data.item.candidates, selectedId: data.item.candidates[0]?.id || '' });
            $('meal-barcode').value = '';
            showStatus('Package nutrition found. Check the amount in grams before logging.', 'ready');
            showDraft();
        } catch (error) { showStatus(error.message || 'Product lookup failed.', 'error'); }
        finally { button.disabled = !serverReady; }
    });

    $('meal-add-button').addEventListener('click', () => {
        if (!draft || $('meal-add-button').disabled) return;
        const meal = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            date: localDate(), title: draft.mealName, items: draft.items.map((item) => ({ ...item }))
        };
        const entries = getMeals(); entries.push(meal);
        if (!safeSet(storageKey, JSON.stringify(entries))) return showStatus('Browser storage is full. Remove older site data before saving this meal.', 'error');
        renderDailyLog();
        clearDraft('Added to today on this device. The photo was not saved.');
    });

    $('meal-clear-draft').addEventListener('click', clearDraft);
    window.addEventListener('fitcalc:targets-updated', renderDailyLog);
    window.addEventListener('storage', (event) => { if (event.key === storageKey || event.key === 'fitcalc-results') { renderDailyLog(); if (draft) recomputeDraft(); } });
    checkService();
    renderDailyLog();
})();
