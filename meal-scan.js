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
    let scanController = null;
    let undoState = null;
    let undoTimer = null;
    let editingMealId = null;

    function safeGet(key) { try { return localStorage.getItem(key); } catch (_) { return null; } }
    function safeSet(key, value) { try { localStorage.setItem(key, value); return true; } catch (_) { return false; } }
    // Tells the optional account sync that local data changed.
    function dataChanged() { window.dispatchEvent(new Event('fitcalc:data-changed')); }
    function localDate(offsetDays = 0) {
        const now = new Date();
        now.setDate(now.getDate() + offsetDays);
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    }
    function dateLabel(date) {
        if (date === localDate()) return 'Today';
        if (date === localDate(-1)) return 'Yesterday';
        return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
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
            if (scanReady) showStatus('Ready — scan a meal photo or look up a barcode. You check every result before it is logged.', 'ready');
            else if (serverReady) showStatus('Photo scanning is turned off right now. Barcode lookup and your food log still work.', 'error');
            else throw new Error('not ready');
        } catch (_) {
            serverReady = false;
            scanReady = false;
            $('meal-scan-button').disabled = true;
            $('meal-barcode-form').querySelector('button').disabled = true;
            $('meal-photo-camera').disabled = true;
            $('meal-photo').disabled = true;
            showStatus('Couldn’t reach the scan service. Check your connection and reload — barcode lookup needs it too.', 'error');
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
        // Cap what one response can add to the page.
        const items = (data.items || []).slice(0, 30).map((item) => {
            const candidates = Array.isArray(item.candidates) ? item.candidates.slice(0, 20) : [];
            const grams = Number(item.amountGrams) || 100;
            return {
                ...item, candidates, selectedId: candidates[0]?.id || '', amountGrams: grams,
                baseGrams: grams,
                rangeLowGrams: Number(item.rangeLowGrams) || grams,
                rangeHighGrams: Number(item.rangeHighGrams) || grams
            };
        });
        return { mealName: String(data.mealName || 'Scanned meal'), note: String(data.note || ''), confidence: String(data.confidence || 'low'), items };
    }

    // The visual range follows the grams you set, so range and total never disagree.
    function rangeGrams(item) {
        const base = Number(item.baseGrams) || Number(item.amountGrams) || 100;
        const factor = (Number(item.amountGrams) || base) / base;
        const low = Math.max(1, Math.round((Number(item.rangeLowGrams) || base) * factor));
        const high = Math.max(low, Math.round((Number(item.rangeHighGrams) || base) * factor));
        return [low, high];
    }

    function renderItemRows() {
        const host = $('meal-items');
        host.replaceChildren();
        draft.items.forEach((item, index) => {
            const row = create('div', 'meal-item-row');
            const nameField = create('div', 'meal-item-field');
            const nameId = `meal-item-name-${index}`;
            const nameLabel = create('label', '', 'Food name');
            nameLabel.htmlFor = nameId;
            const nameInput = create('input');
            nameInput.type = 'text'; nameInput.id = nameId; nameInput.maxLength = 100; nameInput.value = item.name;
            nameInput.addEventListener('input', () => { draft.items[index].name = nameInput.value; });
            nameField.append(nameLabel, nameInput);

            const amountField = create('div', 'meal-item-field');
            const amountId = `meal-item-grams-${index}`;
            const amountLabel = create('label', '', 'Amount (g)');
            amountLabel.htmlFor = amountId;
            const amountInput = create('input');
            amountInput.type = 'number'; amountInput.id = amountId; amountInput.min = '1'; amountInput.max = '3000'; amountInput.step = '1'; amountInput.value = String(Math.round(item.amountGrams));
            const range = create('small', '', `Estimated portion: ${rangeGrams(item).join('–')} g`);
            amountInput.addEventListener('input', () => {
                const value = Number(amountInput.value);
                if (Number.isFinite(value) && value >= 1 && value <= 3000) {
                    draft.items[index].amountGrams = value;
                    range.textContent = `Estimated portion: ${rangeGrams(item).join('–')} g`;
                    recomputeDraft();
                }
            });
            amountField.append(amountLabel, amountInput, range);

            const candidateField = create('div', 'meal-item-field meal-item-candidate');
            const candidateLabel = create('label', '', 'Nutrition info');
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

            const rematch = create('button', 'meal-text-button', 'Change match');
            rematch.type = 'button';
            rematch.setAttribute('aria-label', `Search another nutrition match for ${item.name || 'this food'}`);
            const search = create('div', 'meal-rematch hidden');
            const searchLabel = create('label', '', 'Search another food');
            const searchId = `meal-item-search-${index}`;
            searchLabel.htmlFor = searchId;
            const searchInput = create('input');
            searchInput.type = 'search'; searchInput.id = searchId; searchInput.placeholder = item.foodSearch || item.name;
            const searchButton = create('button', 'meal-secondary-button', 'Search');
            searchButton.type = 'button';
            const runSearch = async () => {
                const query = searchInput.value.trim();
                if (query.length < 2) { $('meal-search-status').textContent = 'Type at least two characters to search.'; return; }
                searchButton.disabled = true;
                $('meal-search-status').textContent = `Searching for “${query}”…`;
                try {
                    const response = await fetch(`/api/food-search?q=${encodeURIComponent(query)}`);
                    const data = await response.json();
                    if (!response.ok) throw new Error(data.error || 'Search failed.');
                    if (!data.candidates?.length) { $('meal-search-status').textContent = 'No match found. Try a simpler food name, or add your own entry below.'; return; }
                    draft.items[index].candidates = data.candidates;
                    draft.items[index].selectedId = data.candidates[0]?.id || '';
                    renderItemRows(); recomputeDraft();
                    $('meal-search-status').textContent = `Matches updated for “${draft.items[index].name}”. Check the food and grams.`;
                } catch (error) {
                    $('meal-search-status').textContent = error.message || 'Search failed. Try again.';
                } finally { searchButton.disabled = false; }
            };
            searchButton.addEventListener('click', runSearch);
            searchInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); runSearch(); } });
            search.append(searchLabel, searchInput, searchButton);
            rematch.addEventListener('click', () => { search.classList.toggle('hidden'); if (!search.classList.contains('hidden')) searchInput.focus(); });

            const remove = create('button', 'meal-remove-item', '×');
            remove.type = 'button'; remove.setAttribute('aria-label', `Remove ${item.name || 'food'} from this scan`);
            remove.addEventListener('click', () => {
                draft.items.splice(index, 1);
                if (!draft.items.length) { clearDraft(); return; }
                renderItemRows(); recomputeDraft();
            });
            row.append(nameField, amountField, candidateField, rematch, remove, search);
            host.append(row);
        });
        const incomplete = draft.items.some((item) => !selectedCandidate(item));
        $('meal-add-button').disabled = incomplete;
        const usesIndianRecipeData = draft.items.some((item) => selectedCandidate(item)?.id?.startsWith('katori-'));
        const usesManual = draft.items.some((item) => selectedCandidate(item)?.id?.startsWith('manual-'));
        $('meal-source-note').textContent = incomplete
            ? 'A food has no nutrition match. Remove it to log the matched items, search again, or add your own entry.'
            : usesManual
                ? 'Your own entries use the values you typed. Check them before saving; nothing verifies them against a database.'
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
            const value = itemValue(item, 'calories', rangeGrams(item)[0]);
            return value === null ? NaN : sum + value;
        }, 0);
        const high = items.reduce((sum, item) => {
            const value = itemValue(item, 'calories', rangeGrams(item)[1]);
            return value === null ? NaN : sum + value;
        }, 0);
        $('meal-calorie-range').textContent = Number.isFinite(low) && Number.isFinite(high) ? `Likely ${format(low)}–${format(high)} kcal from the portion range` : 'Portion range unavailable for this match';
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

    function setLogCount(count) {
        $('meal-log-count').textContent = count ? `${count} meal${count === 1 ? '' : 's'} logged` : 'No meals logged';
    }

    function renderDailyLog() {
        const meals = getMeals().slice().sort((a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id)));
        setLogCount(meals.length);
        const list = $('meal-log-list'); list.replaceChildren();

        if (undoState) {
            const undo = create('div', 'meal-undo');
            undo.append(create('span', '', `Removed “${undoState.meal.title || 'meal'}”.`));
            const button = create('button', 'meal-text-button', 'Undo');
            button.type = 'button';
            button.addEventListener('click', () => {
                const all = getMeals();
                all.splice(undoState.index, 0, undoState.meal);
                safeSet(storageKey, JSON.stringify(all));
                undoState = null;
                clearTimeout(undoTimer);
                dataChanged();
                renderDailyLog(); if (draft) recomputeDraft();
            });
            undo.append(button);
            list.append(undo);
        }

        if (!meals.length) {
            list.append(create('p', 'meal-empty-log', 'No meals logged yet. Scan a meal photo or look up a packaged food.'));
        }

        const byDate = new Map();
        meals.forEach((meal) => {
            if (!byDate.has(meal.date)) byDate.set(meal.date, []);
            byDate.get(meal.date).push(meal);
        });
        byDate.forEach((dayMeals, date) => {
            const group = create('div', 'meal-day-group');
            const heading = create('div', 'meal-day-heading');
            const dayTotal = dailyValues(dayMeals);
            heading.append(create('h4', '', dateLabel(date)), create('span', '', `${dayTotal.calories === null ? '—' : `${format(dayTotal.calories)} kcal`} · ${dayTotal.protein === null ? '—' : `${format(dayTotal.protein, 1)} g protein`}`));
            group.append(heading);

            dayMeals.forEach((meal) => {
                const row = create('div', 'meal-log-row');
                const total = mealTotals(meal);
                const title = create('strong', '', meal.title || 'Meal');
                const amount = create('span', '', `${total.calories === null ? '—' : `${format(total.calories)} kcal`} · ${total.protein === null ? '—' : `${format(total.protein, 1)} g protein`}`);
                const actions = create('div', 'meal-row-actions');

                const again = create('button', 'meal-text-button', 'Log again');
                again.type = 'button';
                again.addEventListener('click', () => {
                    const all = getMeals();
                    all.push({ ...meal, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, date: localDate(), items: meal.items.map((item) => ({ ...item })) });
                    if (!safeSet(storageKey, JSON.stringify(all))) return showStatus('This browser’s storage is full. Delete older FitCalc data before logging this meal.', 'error');
                    dataChanged();
                    renderDailyLog(); if (draft) recomputeDraft();
                });

                const edit = create('button', 'meal-text-button', 'Edit');
                edit.type = 'button';
                edit.addEventListener('click', () => {
                    draft = { mealName: meal.title || 'Meal', note: '', confidence: 'label data', items: meal.items.map((item) => ({ ...item, baseGrams: item.baseGrams || item.amountGrams })) };
                    // The saved meal stays until the edited draft is added, so a
                    // discarded edit cannot silently delete the logged meal.
                    editingMealId = meal.id;
                    dataChanged();
                    renderDailyLog();
                    showStatus('Editing a logged meal. It stays in your log until you add the changes.', 'ready');
                    showDraft();
                });

                const remove = create('button', 'meal-text-button danger-text', 'Remove');
                remove.type = 'button';
                remove.addEventListener('click', () => {
                    const all = getMeals();
                    const index = all.findIndex((entry) => entry.id === meal.id);
                    if (index < 0) return;
                    const [removed] = all.splice(index, 1);
                    if (!safeSet(storageKey, JSON.stringify(all))) return showStatus('This browser’s storage is full. The meal was not removed.', 'error');
                    dataChanged();
                    undoState = { meal: removed, index };
                    clearTimeout(undoTimer);
                    undoTimer = setTimeout(() => { undoState = null; renderDailyLog(); }, 8000);
                    renderDailyLog(); if (draft) recomputeDraft();
                });

                actions.append(again, edit, remove);
                row.append(title, amount, actions);
                group.append(row);
            });
            list.append(group);
        });

        const targets = getTargets();
        const progress = $('meal-day-progress');
        const todays = getTodaysMeals();
        const totals = dailyValues(todays);
        progress.replaceChildren();
        if (!targets) {
            if (todays.length) progress.textContent = 'Set your daily targets in 01 Your details to see what is left today.';
        } else if (!todays.length) {
            progress.textContent = `Daily targets · ${format(targets.calories)} kcal · ${format(targets.protein)} g protein · ${format(targets.carbs)} g carbs · ${format(targets.fat)} g fat`;
        } else {
            const head = create('div', 'day-progress-head');
            const eaten = Number.isFinite(totals.calories) ? `${format(totals.calories)} kcal eaten` : 'Partly logged';
            head.append(create('strong', '', 'Today so far'), create('span', '', `${eaten} · ${remainingText(targets.calories, totals.calories, 'kcal')}`));
            const bars = create('div', 'day-progress-bars');
            [['calories', 'Calories', 'kcal'], ['protein', 'Protein', 'g'], ['carbs', 'Carbs', 'g'], ['fat', 'Fat', 'g']].forEach(([key, label, unit]) => {
                const value = totals[key];
                const cell = create('div', 'day-progress-item');
                const top = create('div', 'day-progress-top');
                top.append(create('span', '', label), create('small', '', remainingText(targets[key], value, unit)));
                const track = create('div', 'day-progress-track');
                const fill = create('div', `day-progress-fill is-${key}`);
                fill.style.width = `${Number.isFinite(value) ? Math.min(100, Math.max(0, value / targets[key] * 100)) : 0}%`;
                if (Number.isFinite(value) && value > targets[key] + 0.5) fill.classList.add('is-over');
                track.append(fill);
                cell.append(top, track);
                bars.append(cell);
            });
            progress.append(head, bars);
        }
    }

    function showDraft() {
        $('meal-analysis').classList.remove('hidden');
        $('meal-analysis-title').textContent = draft.mealName || 'Your meal';
        $('meal-confidence').textContent = `Scan confidence: ${draft.confidence}`;
        $('meal-ai-note').textContent = draft.note || 'Check each food and amount below. Scans can miss ingredients mixed into a dish.';
        renderItemRows(); recomputeDraft();
        $('meal-analysis').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
    }

    function clearDraft(message = '') {
        draft = null;
        $('meal-analysis').classList.add('hidden');
        $('meal-search-status').textContent = '';
        $('meal-photo').value = '';
        $('meal-photo-camera').value = '';
        currentImage = null;
        $('meal-photo-preview').classList.add('hidden');
        $('meal-photo-preview').removeAttribute('src');
        $('meal-photo-title').textContent = 'No photo yet';
        $('meal-photo-hint').textContent = 'One clear photo. FitCalc shrinks it before sending.';
        if (imageUrl) URL.revokeObjectURL(imageUrl);
        imageUrl = null;
        $('meal-notes').value = '';
        $('meal-barcode').value = '';
        showStatus(message || (scanReady ? 'Ready — scan a meal photo or look up a barcode. You check every result before it is logged.' : 'Photo cleared.'), message ? 'ready' : '');
    }

    function handlePhoto(file) {
        if (!file) return;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
            showStatus('Choose a JPG, PNG, or WebP photo.', 'error');
            return;
        }
        if (file.size > 12 * 1024 * 1024) {
            showStatus('Choose a photo smaller than 12 MB.', 'error');
            return;
        }
        currentImage = file;
        if (imageUrl) URL.revokeObjectURL(imageUrl);
        imageUrl = URL.createObjectURL(file);
        $('meal-photo-preview').src = imageUrl;
        $('meal-photo-preview').classList.remove('hidden');
        $('meal-photo-title').textContent = file.name;
        $('meal-photo-hint').textContent = 'Photo selected. FitCalc will shrink it before sending.';
        showStatus(scanReady ? 'Photo ready. Add a note if it helps, then scan this meal.' : 'Photo ready.');
    }
    $('meal-photo').addEventListener('change', () => handlePhoto($('meal-photo').files?.[0]));
    $('meal-photo-camera').addEventListener('change', () => handlePhoto($('meal-photo-camera').files?.[0]));
    $('meal-choose-photo').addEventListener('click', () => $('meal-photo').click());

    // Live camera: desktop browsers ignore the capture attribute, so open a
    // real preview with getUserMedia and fall back to the camera file input.
    let cameraStream = null;
    const cameraDialog = $('meal-camera-dialog');
    function stopCamera() {
        if (cameraStream) {
            cameraStream.getTracks().forEach((track) => track.stop());
            cameraStream = null;
        }
        $('meal-camera-video').srcObject = null;
        if (cameraDialog.open) cameraDialog.close();
    }
    async function openCamera() {
        if (!navigator.mediaDevices?.getUserMedia) {
            $('meal-photo-camera').click();
            return;
        }
        try {
            cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
            $('meal-camera-video').srcObject = cameraStream;
            if (!cameraDialog.open) cameraDialog.showModal();
            showStatus('Camera open. Frame the meal and capture the photo.');
        } catch (error) {
            stopCamera();
            const blocked = error.name === 'NotAllowedError' || error.name === 'SecurityError';
            showStatus(blocked
                ? 'Camera access is blocked. Allow camera access in your browser, or use “Choose a photo”.'
                : 'No camera found. Use “Choose a photo” instead.', 'error');
        }
    }
    $('meal-take-photo').addEventListener('click', openCamera);
    $('meal-camera-close').addEventListener('click', () => { stopCamera(); showStatus('Camera closed.'); });
    cameraDialog.addEventListener('close', () => {
        if (cameraStream) {
            cameraStream.getTracks().forEach((track) => track.stop());
            cameraStream = null;
        }
        $('meal-camera-video').srcObject = null;
    });
    $('meal-camera-capture').addEventListener('click', () => {
        const video = $('meal-camera-video');
        if (!video.videoWidth || !video.videoHeight) return showStatus('The camera is still starting. Try again in a second.', 'error');
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
        canvas.toBlob((blob) => {
            stopCamera();
            if (!blob) return showStatus('The photo could not be captured. Try again.', 'error');
            handlePhoto(new File([blob], 'camera-photo.jpg', { type: 'image/jpeg' }));
        }, 'image/jpeg', 0.92);
    });

    $('meal-scan-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!scanReady) return showStatus('Photo scanning is not available right now. You can look up a barcode or reload the page.', 'error');
        if (!currentImage) return showStatus('Choose a meal photo first.', 'error');
        const button = $('meal-scan-button');
        const cancel = $('meal-cancel-button');
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');
        button.querySelector('span').textContent = 'Scanning meal…';
        cancel.classList.remove('hidden');
        showStatus('Reading the photo and matching foods… This can take up to a minute.');
        scanController = new AbortController();
        try {
            const image = await compressImage(currentImage);
            const response = await fetch('/api/meal-scan', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ image, notes: $('meal-notes').value.trim() }),
                signal: scanController.signal
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Meal scan failed. Try another photo.');
            draft = normalizeDraft(data);
            if (!draft.items.length) {
                showStatus('No food found in that photo. Try a clearer photo, or add the items yourself below.', 'error');
                return;
            }
            showStatus('Check each food and amount before adding it to your log.', 'ready');
            showDraft();
        } catch (error) {
            showStatus(error.name === 'AbortError' ? 'Scan cancelled. Your photo was not sent.' : (error.message || 'Meal scan failed. Try another photo.'), error.name === 'AbortError' ? '' : 'error');
        } finally {
            scanController = null;
            cancel.classList.add('hidden');
            button.removeAttribute('aria-busy');
            button.querySelector('span').textContent = 'Scan this meal';
            button.disabled = !scanReady;
        }
    });
    $('meal-cancel-button').addEventListener('click', () => { if (scanController) scanController.abort(); });

    $('meal-barcode-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const barcode = $('meal-barcode').value.trim();
        if (!serverReady) return showStatus('Barcode lookup needs the scan service. Check your connection and reload.', 'error');
        if (!barcode) return showStatus('Enter the digits printed under the barcode.', 'error');
        const button = $('meal-barcode-form').querySelector('button'); button.disabled = true;
        showStatus('Looking up this barcode…');
        try {
            const response = await fetch('/api/product-lookup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ barcode }) });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Product lookup failed.');
            if (!draft) draft = { mealName: data.mealName || 'Packaged food', note: 'Label lookup · starting portion is 100 g; adjust it to the amount eaten.', confidence: 'label data', items: [] };
            const candidates = Array.isArray(data.item?.candidates) ? data.item.candidates : [];
            draft.items.push({ ...data.item, baseGrams: 100, rangeLowGrams: 100, rangeHighGrams: 100, candidates, selectedId: candidates[0]?.id || '' });
            $('meal-barcode').value = '';
            showStatus('Found the package label. Check the amount in grams before adding.', 'ready');
            showDraft();
        } catch (error) { showStatus(error.message || 'Barcode lookup failed.', 'error'); }
        finally { button.disabled = !serverReady; }
    });

    // Manual entry for food the scan missed. Values are per 100 g so grams stay editable.
    $('meal-manual-form').addEventListener('submit', (event) => {
        event.preventDefault();
        if (!draft) return;
        const name = $('manual-name').value.trim();
        const grams = Number($('manual-grams').value);
        const calories = Number($('manual-calories').value);
        const protein = Number($('manual-protein').value);
        const carbs = Number($('manual-carbs').value);
        const fat = Number($('manual-fat').value);
        const error = $('manual-error');
        const valid = name && Number.isFinite(grams) && grams >= 1 && grams <= 3000 && [calories, protein, carbs, fat].every((value) => Number.isFinite(value) && value >= 0);
        if (!valid) { error.classList.add('visible'); return; }
        error.classList.remove('visible');
        const per100 = (value) => value / grams * 100;
        const id = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        draft.items.push({
            name,
            amountGrams: grams,
            baseGrams: grams,
            rangeLowGrams: grams,
            rangeHighGrams: grams,
            candidates: [{
                id,
                label: `${name} · your entry`,
                source: 'You',
                nutrients: { calories: per100(calories), protein: per100(protein), carbs: per100(carbs), fat: per100(fat), fiber: null, saturatedFat: null, sodium: null, potassium: null, calcium: null, iron: null, vitaminC: null, vitaminA: null, vitaminB12: null, folate: null }
            }],
            selectedId: id
        });
        $('manual-name').value = '';
        $('manual-calories').value = '';
        $('manual-protein').value = '';
        $('manual-carbs').value = '';
        $('manual-fat').value = '';
        $('manual-grams').value = '100';
        renderItemRows(); recomputeDraft();
        $('meal-search-status').textContent = 'Your entry was added. Check the values before saving.';
    });

    $('meal-add-button').addEventListener('click', () => {
        if (!draft || $('meal-add-button').disabled) return;
        const meal = {
            id: editingMealId || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            date: localDate(), title: draft.mealName, items: draft.items.map((item) => ({ ...item }))
        };
        const entries = getMeals().filter((entry) => entry.id !== meal.id); entries.push(meal);
        if (!safeSet(storageKey, JSON.stringify(entries))) return showStatus('This browser’s storage is full. Delete older FitCalc data before saving this meal.', 'error');
        editingMealId = null;
        dataChanged();
        renderDailyLog();
        clearDraft('Added to today on this device. The photo was not saved.');
    });

    $('meal-clear-draft').addEventListener('click', () => { editingMealId = null; clearDraft(); });
    window.addEventListener('fitcalc:targets-updated', renderDailyLog);
    // A local wipe also cancels a pending Undo, so a removed meal cannot come back.
    window.addEventListener('fitcalc:local-data-cleared', () => { undoState = null; clearTimeout(undoTimer); renderDailyLog(); });
    window.addEventListener('storage', (event) => { if (event.key === storageKey || event.key === 'fitcalc-results') { renderDailyLog(); if (draft) recomputeDraft(); } });
    checkService();
    renderDailyLog();
})();
