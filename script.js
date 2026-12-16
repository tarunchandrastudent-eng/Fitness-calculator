/* FitCalc Pro: calorie estimates, macro targets, and private progress tracking. */
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const form = $('fitness-form');
    const unitMetric = $('btn-metric');
    const unitImperial = $('btn-imperial');
    const metricHeight = $('height-group-metric');
    const imperialHeight = $('height-group-imperial');
    const resultsSection = $('results-section');
    const formError = $('error-message');
    let unit = 'metric';
    let lastResults = null;

    const safeGet = (key) => { try { return localStorage.getItem(key); } catch (_) { return null; } };
    const safeSet = (key, value) => { try { localStorage.setItem(key, value); } catch (_) {} };
    const safeRemove = (key) => { try { localStorage.removeItem(key); } catch (_) {} };

    // Theme
    const themeKey = 'fitcalc-theme';
    function setTheme(theme) {
        document.documentElement.dataset.theme = theme;
        document.documentElement.className = theme === 'dark' ? 'theme-dark' : 'theme-light';
        $('theme-toggle').setAttribute('aria-pressed', String(theme === 'dark'));
        $('theme-toggle').setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
        $('theme-toggle').title = `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`;
        safeSet(themeKey, theme);
    }
    setTheme(safeGet(themeKey) || 'light');
    $('theme-toggle').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));

    function toast(message) {
        const host = $('toast-container');
        if (!host) return;
        const item = document.createElement('div');
        item.className = 'toast';
        item.textContent = message;
        host.appendChild(item);
        setTimeout(() => item.remove(), 3500);
    }
    function setUnit(next, convert = true) {
        if (unit === next) return;
        if (convert) {
            const w = Number($('weight').value);
            const cm = Number($('height-cm').value);
            const ft = Number($('height-ft').value) || 0;
            const inch = Number($('height-in').value) || 0;
            const waist = Number($('waist').value);
            if (unit === 'metric') {
                if (w) $('weight').value = (w * 2.20462).toFixed(1);
                if (cm) { const total = cm / 2.54; $('height-ft').value = Math.floor(total / 12); $('height-in').value = Math.round(total % 12); }
                if (waist) $('waist').value = (waist / 2.54).toFixed(1);
            } else {
                if (w) $('weight').value = (w / 2.20462).toFixed(1);
                if (ft || inch) $('height-cm').value = ((ft * 12 + inch) * 2.54).toFixed(1);
                if (waist) $('waist').value = (waist * 2.54).toFixed(1);
            }
        }
        unit = next;
        const imperial = unit === 'imperial';
        unitMetric.classList.toggle('active', !imperial);
        unitImperial.classList.toggle('active', imperial);
        unitMetric.setAttribute('aria-checked', String(!imperial));
        unitImperial.setAttribute('aria-checked', String(imperial));
        metricHeight.classList.toggle('hidden', imperial);
        imperialHeight.classList.toggle('hidden', !imperial);
        $('weight-unit').textContent = imperial ? 'lbs' : 'kg';
        $('weight').min = imperial ? '66' : '30';
        $('weight').max = imperial ? '660' : '300';
        $('log-weight-unit').textContent = imperial ? 'lbs' : 'kg';
        $('log-weight').min = imperial ? '66' : '30';
        $('log-weight').max = imperial ? '660' : '300';
        $('waist-unit').textContent = imperial ? 'in' : 'cm';
        $('waist').min = imperial ? '16' : '40';
        $('waist').max = imperial ? '79' : '200';
    }
    unitMetric.addEventListener('click', () => setUnit('metric'));
    unitImperial.addEventListener('click', () => setUnit('imperial'));

    function showError(message) {
        $('error-text').textContent = message;
        formError.classList.remove('hidden');
        formError.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    function clearError() { formError.classList.add('hidden'); }
    function bmiCategory(bmi) {
        if (bmi < 18.5) return { label: 'Underweight', color: 'var(--tone-low)' };
        if (bmi < 25) return { label: 'Normal range', color: 'var(--tone-normal)' };
        if (bmi < 30) return { label: 'Overweight range', color: 'var(--tone-high)' };
        return { label: 'Obesity range', color: 'var(--tone-obese)' };
    }
    function validate(data) {
        if (!Number.isInteger(data.age) || data.age < 18 || data.age > 100) return 'This adult calculator is for ages 18 to 100.';
        if (!['male', 'female'].includes(data.sex)) return 'Select the sex used by the BMR equation.';
        if (!Number.isFinite(data.weightKg) || data.weightKg < 30 || data.weightKg > 300) return 'Enter a weight between 30 and 300 kg (66 and 660 lb).';
        if (!Number.isFinite(data.heightCm) || data.heightCm < 100 || data.heightCm > 250) return 'Enter a height between 100 and 250 cm (about 3 ft 3 in to 8 ft 2 in).';
        if (!Number.isFinite(data.activity) || data.activity < 1.2 || data.activity > 1.9) return 'Select an activity level.';
        if (!['fat-loss', 'maintenance', 'muscle-gain'].includes(data.goal)) return 'Select a goal.';
        if (!Number.isFinite(data.adjustment) || ![250, 500].includes(data.adjustment)) return 'Choose a goal pace.';
        if (data.bodyFat !== null && (!Number.isFinite(data.bodyFat) || data.bodyFat < 3 || data.bodyFat > 70)) return 'Body-fat percentage must be between 3 and 70, or left blank.';
        if (data.waistCm !== null && (!Number.isFinite(data.waistCm) || data.waistCm < 40 || data.waistCm > 200)) return 'Enter a waist measurement between 40 and 200 cm (16 and 79 in), or leave it blank.';
        return null;
    }
    function currentInput() {
        const weight = Number($('weight').value);
        let heightCm;
        if (unit === 'metric') heightCm = Number($('height-cm').value);
        else heightCm = ((Number($('height-ft').value) || 0) * 12 + (Number($('height-in').value) || 0)) * 2.54;
        const bodyFatValue = $('body-fat').value.trim();
        const waistValue = $('waist').value.trim();
        return {
            age: Number($('age').value), sex: $('gender').value,
            weightKg: unit === 'imperial' ? weight / 2.20462 : weight,
            heightCm, activity: Number($('activity').value), goal: $('goal').value,
            adjustment: Number($('adjustment').value), bodyFat: bodyFatValue === '' ? null : Number(bodyFatValue),
            waistCm: waistValue === '' ? null : Number(waistValue) * (unit === 'imperial' ? 2.54 : 1),
            macroStyle: $('macro-style').value, unit
        };
    }
    function updateTargets(data) {
        const change = data.goal === 'fat-loss' ? -data.adjustment : data.goal === 'muscle-gain' ? data.adjustment : 0;
        data.target = Math.round(data.tdee + change);
        data.splits = { balanced: [0.30, 0.30, 0.40], 'higher-protein': [0.40, 0.30, 0.30], 'lower-carb': [0.35, 0.40, 0.25] }[data.macroStyle] || data.splits || [0.30, 0.30, 0.40];
        data.protein = data.target * data.splits[0] / 4;
        data.fat = data.target * data.splits[1] / 9;
        data.carbs = data.target * data.splits[2] / 4;
        return data;
    }
    function calculate(input) {
        const bmi = input.weightKg / ((input.heightCm / 100) ** 2);
        const mifflin = 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.age + (input.sex === 'male' ? 5 : -161);
        const bmr = input.bodyFat === null ? mifflin : 370 + 21.6 * input.weightKg * (1 - input.bodyFat / 100);
        const tdee = bmr * input.activity;
        return updateTargets({ ...input, bmi, category: bmiCategory(bmi), mifflin, bmr, tdee, formulaTdee: tdee, tdeeSource: 'formula', timestamp: Date.now() });
    }
    function renderResults(data) {
        data.category = bmiCategory(data.bmi);
        if (!data.splits) {
            const total = data.targetCalories || data.target || 1;
            data.splits = [data.proteinGrams * 4 / total, data.fatGrams * 9 / total, data.carbsGrams * 4 / total];
            data.protein = data.proteinGrams;
            data.fat = data.fatGrams;
            data.carbs = data.carbsGrams;
            data.target = total;
        }
        lastResults = data;
        $('bmi-value').textContent = data.bmi.toFixed(1);
        $('bmi-category').textContent = data.category.label;
        $('bmi-category').style.color = data.category.color;
        const heightM = data.heightCm / 100;
        const minWeightKg = 18.5 * heightM * heightM;
        const maxWeightKg = 24.9 * heightM * heightM;
        const displayWeight = (kg) => data.unit === 'imperial' ? `${(kg * 2.20462).toFixed(1)} lb` : `${kg.toFixed(1)} kg`;
        $('healthy-weight-range').textContent = `Adult BMI reference range: ${displayWeight(minWeightKg)}–${displayWeight(maxWeightKg)}`;
        if (Number.isFinite(data.waistCm) && data.waistCm > 0) {
            const ratio = data.waistCm / data.heightCm;
            if (data.bmi >= 35) $('waist-ratio-result').textContent = `Waist-to-height ratio ${ratio.toFixed(2)} · NICE recommends interpreting this alongside BMI when BMI is below 35.`;
            else {
                const range = ratio < 0.4 ? 'Below 0.40 · interpret with other measures' : ratio < 0.5 ? '0.40–0.49 · healthy central-adiposity range' : ratio < 0.6 ? '0.50–0.59 · increased central adiposity' : '0.60+ · high central adiposity';
                $('waist-ratio-result').textContent = `Waist-to-height ratio ${ratio.toFixed(2)} · ${range}`;
            }
        } else $('waist-ratio-result').textContent = 'Add a waist measurement for extra context.';
        const gauge = Math.min(Math.max(data.bmi / 50 * 100, 0), 100);
        $('bmi-gauge-progress').style.strokeDashoffset = 345 - 345 * gauge / 100;
        $('bmi-gauge-progress').style.stroke = data.category.color;
        $('bmr-value').textContent = Math.round(data.bmr).toLocaleString();
        $('tdee-value').textContent = Math.round(data.tdee).toLocaleString();
        $('tdee-description').textContent = data.tdeeSource === 'trend' ? 'Personal estimate from your intake and logged weight trend' : 'Formula estimate of daily energy use';
        $('goal-calories-value').textContent = data.target.toLocaleString();
        const goalName = { 'fat-loss': 'Fat loss', maintenance: 'Maintenance', 'muscle-gain': 'Muscle gain' }[data.goal];
        $('goal-label').textContent = `${goalName} · ${data.goal === 'maintenance' ? 'maintenance calories' : `${data.adjustment} kcal ${data.goal === 'fat-loss' ? 'deficit' : 'surplus'}`}`;
        $('protein-value').textContent = Math.round(data.protein);
        $('fat-value').textContent = Math.round(data.fat);
        $('carbs-value').textContent = Math.round(data.carbs);
        $('protein-fill').style.width = `${Math.min(100, Math.max(0, data.splits[0] * 100))}%`;
        $('fat-fill').style.width = `${Math.min(100, Math.max(0, data.splits[1] * 100))}%`;
        $('carbs-fill').style.width = `${Math.min(100, Math.max(0, data.splits[2] * 100))}%`;
        document.querySelector('.macro-item.protein .macro-chip').textContent = `${Math.round(data.splits[0] * 100)}%`;
        document.querySelector('.macro-item.fat .macro-chip').textContent = `${Math.round(data.splits[1] * 100)}%`;
        document.querySelector('.macro-item.carbs .macro-chip').textContent = `${Math.round(data.splits[2] * 100)}%`;
        $('carbs-warning').classList.add('hidden');
        const insights = [];
        insights.push({ title: 'How this estimate was calculated', text: data.bodyFat === null ? 'BMR uses the Mifflin–St Jeor equation. Your TDEE is BMR multiplied by your selected activity level.' : `BMR uses Katch–McArdle because you entered body fat. Mifflin–St Jeor estimate: ${Math.round(data.mifflin).toLocaleString()} kcal/day.` });
        insights.push({ title: 'A baseline, not a verdict', text: 'BMR and activity multipliers estimate energy use. Your weight trend and accurately logged intake can help refine the maintenance estimate over time.' });
        if (data.goal === 'fat-loss' && data.target < (data.sex === 'female' ? 1200 : 1500)) insights.push({ title: 'Review this target', text: 'This estimate is unusually low for many adults. Check it with a qualified healthcare professional before acting on it; individual needs vary.' });
        if (data.bmi < 18.5 || data.bmi >= 30) insights.push({ title: 'BMI context', text: 'BMI is a screening measure, not a diagnosis, and cannot distinguish muscle from fat. A healthcare professional can interpret it alongside other information.' });
        if (data.bmi >= 35) insights.push({ title: 'Waist measurement', text: 'Waist-to-height interpretation is most useful alongside BMI when BMI is below 35. Ask a healthcare professional for individualized context.' });
        if (data.tdeeSource === 'trend') insights.push({ title: 'Your trend-based estimate', text: 'This estimate uses the change in your logged weight and the average intake you entered. Water shifts and intake-tracking error can move the result.' });
        $('insights-grid').innerHTML = insights.map((item) => `<div class="insight-item"><strong>${item.title}</strong><span>${item.text}</span></div>`).join('');
        $('insights-section').classList.remove('hidden');
        $('results-section').classList.remove('hidden');
        $('reset-btn').classList.remove('hidden');
        $('share-btn').disabled = false;
        $('carbs-warning').classList.add('hidden');
        safeSet('fitcalc-results', JSON.stringify(data));
        window.dispatchEvent(new Event('fitcalc:targets-updated'));
        updateProgress();
    }
    form.addEventListener('submit', (event) => {
        event.preventDefault(); clearError();
        const input = currentInput();
        const problem = validate(input);
        if (problem) { showError(problem); return; }
        renderResults(calculate(input));
        toast('Your estimate is ready.');
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        resultsSection.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    });
    $('reset-btn').addEventListener('click', () => {
        form.reset();
        $('body-fat').value = '';
        $('waist').value = '';
        $('adjustment').value = '500';
        $('macro-style').value = 'balanced';
        calibrationEstimate = null;
        $('calibration-output').classList.add('hidden');
        clearError();
        resultsSection.classList.add('hidden');
        $('insights-section').classList.add('hidden');
        $('reset-btn').classList.add('hidden');
        $('share-btn').disabled = true;
        lastResults = null;
        safeRemove('fitcalc-results');
        window.dispatchEvent(new Event('fitcalc:targets-updated'));
    });
    $('print-btn').addEventListener('click', () => window.print());
    $('share-btn').addEventListener('click', async () => {
        if (!lastResults) return;
        const text = `My FitCalc Pro estimate: BMI ${lastResults.bmi.toFixed(1)}, TDEE ${Math.round(lastResults.tdee)} kcal/day, target ${lastResults.target} kcal/day. Estimates are for general wellness.`;
        try {
            if (navigator.share) await navigator.share({ title: 'My FitCalc Pro estimate', text, url: location.href });
            else { await navigator.clipboard.writeText(text); toast('Summary copied.'); }
        } catch (error) { if (error.name !== 'AbortError') toast('Could not share from this browser.'); }
    });

    // Local weight log with trend and CSV export.
    const historyKey = 'fitcalc-weight-history';
    function readHistory() {
        try {
            const uniqueByDate = new Map();
            JSON.parse(safeGet(historyKey) || '[]').filter((entry) => Number.isFinite(entry.kg) && /^\d{4}-\d{2}-\d{2}$/.test(entry.date || '')).forEach((entry) => uniqueByDate.set(entry.date, entry));
            return [...uniqueByDate.values()];
        } catch (_) { return []; }
    }
    let calibrationEstimate = null;
    const averageIntakeKey = 'fitcalc-average-intake';
    $('average-intake').value = safeGet(averageIntakeKey) || '';
    function getWeightTrend(entries) {
        const allEntries = entries.slice().sort((a, b) => a.date.localeCompare(b.date));
        const lastDay = allEntries.length ? Date.parse(`${allEntries[allEntries.length - 1].date}T00:00:00Z`) / 86400000 : NaN;
        const history = allEntries.filter((entry) => (lastDay - Date.parse(`${entry.date}T00:00:00Z`) / 86400000) <= 28);
        if (history.length < 2) return { count: history.length, days: 0, slopeKgPerDay: null };
        const dayValues = history.map((entry) => Date.parse(`${entry.date}T00:00:00Z`) / 86400000);
        const days = Math.round(dayValues[dayValues.length - 1] - dayValues[0]);
        const meanDay = dayValues.reduce((sum, value) => sum + value, 0) / dayValues.length;
        const meanWeight = history.reduce((sum, entry) => sum + entry.kg, 0) / history.length;
        const numerator = history.reduce((sum, entry, index) => sum + (dayValues[index] - meanDay) * (entry.kg - meanWeight), 0);
        const denominator = dayValues.reduce((sum, value) => sum + (value - meanDay) ** 2, 0);
        return { count: history.length, days, firstDate: history[0].date, lastDate: history[history.length - 1].date, slopeKgPerDay: denominator ? numerator / denominator : null };
    }
    function updateCalibrationStatus() {
        const trend = getWeightTrend(readHistory());
        const ready = trend.count >= 7 && trend.days >= 14 && Number.isFinite(trend.slopeKgPerDay);
        const status = $('calibration-status');
        $('calibration-output').classList.toggle('hidden', !calibrationEstimate);
        if (calibrationEstimate) return;
        if (lastResults && lastResults.tdeeSource === 'trend') status.textContent = 'Your current targets still use the last applied trend estimate. Calculate again to replace it with updated data.';
        else if (ready) status.textContent = `Trend ready: ${trend.count} weigh-ins from ${trend.firstDate} to ${trend.lastDate}. Enter your average intake across those same dates.`;
        else if (!trend.count) status.textContent = 'Log weight on at least 7 different days across 14 or more days to unlock a trend estimate.';
        else status.textContent = `${trend.count} weigh-in${trend.count === 1 ? '' : 's'} across ${trend.days} day${trend.days === 1 ? '' : 's'} so far. Add at least 7 entries across 14 or more days.`;
    }
    $('average-intake').addEventListener('input', () => {
        calibrationEstimate = null;
        $('calibration-output').classList.add('hidden');
        updateCalibrationStatus();
    });
    $('calibration-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const trend = getWeightTrend(readHistory());
        if (trend.count < 7 || trend.days < 14 || !Number.isFinite(trend.slopeKgPerDay)) {
            toast('Add at least 7 weigh-ins across 14 or more days first.');
            updateCalibrationStatus();
            return;
        }
        const averageIntake = Number($('average-intake').value);
        if (!Number.isFinite(averageIntake) || averageIntake < 500 || averageIntake > 8000) {
            toast('Enter an average intake between 500 and 8,000 kcal/day.');
            return;
        }
        const tdee = Math.round((averageIntake - trend.slopeKgPerDay * 7700) / 50) * 50;
        if (!Number.isFinite(tdee) || tdee < 500 || tdee > 8000) {
            calibrationEstimate = null;
            $('calibration-output').classList.add('hidden');
            $('calibration-status').textContent = 'These inputs produce an out-of-range estimate. Check your weigh-ins and average intake, then try again.';
            return;
        }
        calibrationEstimate = { tdee, averageIntake, count: trend.count, days: trend.days, firstDate: trend.firstDate, lastDate: trend.lastDate, slopeKgPerDay: trend.slopeKgPerDay };
        safeSet(averageIntakeKey, String(averageIntake));
        $('calibrated-tdee').textContent = tdee.toLocaleString();
        $('calibration-note').textContent = `${trend.count} weigh-ins · ${trend.firstDate} to ${trend.lastDate}. Uses a rough 7,700 kcal/kg trend conversion; water shifts and intake logging errors can affect it.`;
        $('calibration-status').textContent = 'Your personal maintenance estimate is ready.';
        $('calibration-output').classList.remove('hidden');
    });
    $('apply-calibration').addEventListener('click', () => {
        if (!calibrationEstimate || !lastResults) return;
        lastResults.formulaTdee = Number.isFinite(lastResults.formulaTdee) ? lastResults.formulaTdee : lastResults.tdee;
        lastResults.tdee = calibrationEstimate.tdee;
        lastResults.tdeeSource = 'trend';
        lastResults.calibration = { ...calibrationEstimate, appliedAt: Date.now() };
        updateTargets(lastResults);
        renderResults(lastResults);
        $('calibration-status').textContent = 'Applied to your targets. Recalculate after logging more weight or changing the intake average.';
        toast('Your targets now use your weight trend.');
    });
    function updateProgress() {
        const history = readHistory().sort((a, b) => a.date.localeCompare(b.date));
        const box = $('weight-history');
        box.replaceChildren();
        const chart = $('weight-trend');
        chart.replaceChildren();
        if (history.length > 1) {
            const values = history.map((entry) => unit === 'imperial' ? entry.kg * 2.20462 : entry.kg);
            const min = Math.min(...values), max = Math.max(...values), spread = max - min || 1;
            const points = values.map((value, index) => `${values.length === 1 ? 300 : 12 + index * 576 / (values.length - 1)},${104 - (value - min) / spread * 84}`).join(' ');
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
            line.setAttribute('points', points); line.setAttribute('fill', 'none'); line.setAttribute('stroke', 'var(--color-primary)'); line.setAttribute('stroke-width', '4'); line.setAttribute('stroke-linecap', 'round'); line.setAttribute('stroke-linejoin', 'round');
            chart.appendChild(line);
        }
        const recent = history.slice(-7).reverse();
        recent.forEach((entry) => {
            const row = document.createElement('div'); row.className = 'weight-history-row';
            const date = document.createElement('span'); date.textContent = entry.date;
            const weight = document.createElement('span'); weight.textContent = `${(unit === 'imperial' ? entry.kg * 2.20462 : entry.kg).toFixed(1)} ${unit === 'imperial' ? 'lb' : 'kg'}`;
            row.append(date, weight); box.appendChild(row);
        });
        const summary = $('progress-summary');
        if (history.length > 1) {
            const first = history[0].kg, latest = history[history.length - 1].kg;
            const diff = unit === 'imperial' ? (latest - first) * 2.20462 : latest - first;
            summary.textContent = `${history.length} weigh-ins · ${diff > 0 ? '+' : ''}${diff.toFixed(1)} ${unit === 'imperial' ? 'lb' : 'kg'} since first entry`;
        } else summary.textContent = history.length ? '1 weigh-in saved. Add another to see your change over time.' : 'Add weigh-ins to see your trend.';
        updateCalibrationStatus();
    }
    $('weight-log-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const value = Number($('log-weight').value);
        const kg = unit === 'imperial' ? value / 2.20462 : value;
        if (!Number.isFinite(value) || kg < 30 || kg > 300) { toast('Enter a weight between 30 and 300 kg (66 and 660 lb).'); return; }
        const history = readHistory();
        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const index = history.findIndex((entry) => entry.date === today);
        const entry = { date: today, kg };
        if (index >= 0) history[index] = entry; else history.push(entry);
        safeSet(historyKey, JSON.stringify(history));
        $('log-weight').value = '';
        calibrationEstimate = null;
        if (lastResults && lastResults.tdeeSource === 'trend') {
            lastResults.tdee = Number.isFinite(lastResults.formulaTdee) ? lastResults.formulaTdee : lastResults.tdee;
            lastResults.tdeeSource = 'formula';
            delete lastResults.calibration;
            updateTargets(lastResults);
            renderResults(lastResults);
        } else updateProgress();
    });
    $('clear-history').addEventListener('click', () => {
        safeRemove(historyKey);
        calibrationEstimate = null;
        if (lastResults && lastResults.tdeeSource === 'trend') {
            lastResults.tdee = Number.isFinite(lastResults.formulaTdee) ? lastResults.formulaTdee : lastResults.tdee;
            lastResults.tdeeSource = 'formula';
            delete lastResults.calibration;
            updateTargets(lastResults);
            renderResults(lastResults);
        } else updateProgress();
        toast('Weight history cleared.');
    });
    $('export-history').addEventListener('click', () => {
        const rows = [['Date', 'Weight (kg)'], ...readHistory().sort((a, b) => a.date.localeCompare(b.date)).map((entry) => [entry.date, entry.kg.toFixed(1)])];
        const csv = rows.map((row) => row.join(',')).join('\r\n');
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
        const link = document.createElement('a'); link.href = url; link.download = 'fitcalc-weight-history.csv'; link.click(); URL.revokeObjectURL(url);
    });

    // Restore calculator state and inputs consistently.
    try {
        const saved = JSON.parse(safeGet('fitcalc-results') || 'null');
        if (saved && saved.timestamp && Date.now() - saved.timestamp < 30 * 24 * 60 * 60 * 1000 && Number(saved.age) >= 18) {
            // Upgrade data saved by the previous version of FitCalc Pro.
            if (!saved.sex) saved.sex = saved.gender;
            if (!Number.isFinite(saved.weightKg) && Number.isFinite(saved.weight)) saved.weightKg = saved.weight;
            if (!Number.isFinite(saved.adjustment)) saved.adjustment = saved.goal === 'fat-loss' || saved.goal === 'muscle-gain' ? 500 : 0;
            if (!saved.macroStyle) saved.macroStyle = 'balanced';
            if (saved.bodyFat == null) saved.bodyFat = null;
            setUnit(saved.unit === 'imperial' ? 'imperial' : 'metric', false);
            $('age').value = saved.age;
            $('gender').value = saved.sex;
            $('activity').value = saved.activity;
            $('goal').value = saved.goal;
            $('adjustment').value = String(saved.adjustment || 500);
            $('body-fat').value = saved.bodyFat ?? '';
            $('waist').value = Number.isFinite(saved.waistCm) ? (unit === 'imperial' ? saved.waistCm / 2.54 : saved.waistCm).toFixed(1) : '';
            $('macro-style').value = saved.macroStyle || 'balanced';
            const savedTrend = getWeightTrend(readHistory());
            if (saved.tdeeSource === 'trend' && (savedTrend.count < 7 || savedTrend.days < 14)) {
                saved.tdee = Number.isFinite(saved.formulaTdee) ? saved.formulaTdee : saved.tdee;
                saved.tdeeSource = 'formula';
                delete saved.calibration;
                updateTargets(saved);
            }
            if (unit === 'metric') { $('weight').value = saved.weightKg; $('height-cm').value = saved.heightCm; }
            else { $('weight').value = (saved.weightKg * 2.20462).toFixed(1); const total = saved.heightCm / 2.54; $('height-ft').value = Math.floor(total / 12); $('height-in').value = Math.round(total % 12); }
            renderResults(saved);
        } else if (saved) safeRemove('fitcalc-results');
    } catch (_) { safeRemove('fitcalc-results'); }
    updateProgress();
})();
