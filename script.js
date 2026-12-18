/* FitCalc: calorie estimates, macro targets, and private progress tracking. */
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
    const errorText = $('error-text');
    const errorList = $('error-list');
    const calculateButton = $('calculate-btn');
    const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scrollBehavior = () => reduceMotion() ? 'auto' : 'smooth';
    let unit = 'metric';
    let lastResults = null;

    const safeGet = (key) => { try { return localStorage.getItem(key); } catch (_) { return null; } };
    const safeSet = (key, value) => { try { localStorage.setItem(key, value); return true; } catch (_) { return false; } };
    const safeRemove = (key) => { try { localStorage.removeItem(key); } catch (_) {} };

    // Tells the optional account sync that local data changed.
    const dataChanged = () => window.dispatchEvent(new Event('fitcalc:data-changed'));

    // Theme: the head script applies the stored or system theme before paint.
    const themeKey = 'fitcalc-theme';
    function setTheme(theme) {
        document.documentElement.dataset.theme = theme;
        document.documentElement.classList.toggle('theme-dark', theme === 'dark');
        document.documentElement.classList.toggle('theme-light', theme !== 'dark');
        const toggle = $('theme-toggle');
        toggle.setAttribute('aria-pressed', String(theme === 'dark'));
        toggle.querySelector('.theme-toggle-label').textContent = theme === 'dark' ? 'Light' : 'Dark';
        toggle.title = `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`;
        const themeMeta = document.querySelector('meta[name="theme-color"]');
        if (themeMeta) themeMeta.content = theme === 'dark' ? '#151914' : '#f6f3ea';
        safeSet(themeKey, theme);
    }
    const storedTheme = safeGet(themeKey);
    setTheme(storedTheme === 'dark' || storedTheme === 'light' ? storedTheme : (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'));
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

    // Page chrome: sticky masthead state, active section link, scroll reveals.
    const mastheadBar = document.querySelector('.masthead-bar');
    const navLinks = Array.from(document.querySelectorAll('.masthead-nav a[href^="#"]'));
    const trackedSections = navLinks.map((link) => $(link.getAttribute('href').slice(1))).filter(Boolean);
    function updateMasthead() {
        if (mastheadBar) mastheadBar.classList.toggle('is-stuck', window.scrollY > 12);
    }
    updateMasthead();
    window.addEventListener('scroll', updateMasthead, { passive: true });
    if ('IntersectionObserver' in window && trackedSections.length) {
        const ratios = new Map();
        const sectionObserver = new IntersectionObserver((entries) => {
            entries.forEach((entry) => ratios.set(entry.target.id, entry.isIntersecting ? entry.intersectionRatio : 0));
            let activeId = '';
            let best = 0.12;
            trackedSections.forEach((section) => {
                const ratio = ratios.get(section.id) || 0;
                if (ratio > best) { best = ratio; activeId = section.id; }
            });
            navLinks.forEach((link) => {
                const on = Boolean(activeId) && link.getAttribute('href') === `#${activeId}`;
                link.classList.toggle('is-active', on);
                if (on) link.setAttribute('aria-current', 'location'); else link.removeAttribute('aria-current');
            });
        }, { threshold: [0, 0.15, 0.3, 0.5, 0.7], rootMargin: '-72px 0px -35% 0px' });
        trackedSections.forEach((section) => sectionObserver.observe(section));
    }
    const revealTargets = Array.from(document.querySelectorAll('[data-reveal]'));
    if (revealTargets.length && !reduceMotion() && 'IntersectionObserver' in window) {
        const revealObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                entry.target.classList.add('is-visible');
                observer.unobserve(entry.target);
            });
        }, { rootMargin: '0px 0px -6% 0px', threshold: 0.03 });
        revealTargets.forEach((target) => revealObserver.observe(target));
        document.documentElement.classList.add('js-reveal');
    } else revealTargets.forEach((target) => target.classList.add('is-visible'));
    document.querySelectorAll('[data-open-details]').forEach((link) => {
        link.addEventListener('click', () => {
            const details = $(link.dataset.openDetails);
            if (details && details.tagName === 'DETAILS') details.open = true;
        });
    });

    // Units --------------------------------------------------------------
    function cmToFeetInches(cm) {
        const total = cm / 2.54;
        let feet = Math.floor(total / 12);
        let inches = Math.round(total % 12);
        if (inches === 12) { feet += 1; inches = 0; }
        return { feet, inches };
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
                if (cm) { const conv = cmToFeetInches(cm); $('height-ft').value = conv.feet; $('height-in').value = conv.inches; }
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
        unitMetric.tabIndex = imperial ? -1 : 0;
        unitImperial.tabIndex = imperial ? 0 : -1;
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
        clearErrors();
        updateLiveBmi();
        // Rendered results follow the unit switch instead of going stale.
        if (lastResults) { lastResults.unit = unit; renderResults(lastResults); }
    }
    unitMetric.addEventListener('click', () => setUnit('metric'));
    unitImperial.addEventListener('click', () => setUnit('imperial'));
    // Native radio-group keyboard pattern: arrows move selection and focus.
    $('unit-toggle').addEventListener('keydown', (event) => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        const next = unit === 'metric' ? 'imperial' : 'metric';
        setUnit(next);
        (next === 'metric' ? unitMetric : unitImperial).focus();
    });

    // Validation ---------------------------------------------------------
    const sexRadios = Array.from(document.querySelectorAll('input[name="sex-choice"]'));
    function syncSexRadios() {
        const value = $('gender').value;
        sexRadios.forEach((radio) => { radio.checked = radio.value === value; });
    }
    sexRadios.forEach((radio) => radio.addEventListener('change', () => {
        if (!radio.checked) return;
        $('gender').value = radio.value;
        $('gender-error').classList.remove('visible');
        $('sex-options').removeAttribute('aria-invalid');
        if (!formError.classList.contains('hidden') && !document.querySelector('.field-error.visible')) clearErrors();
        markStale();
        updateLiveBmi();
    }));
    const errorFields = {
        age: { control: 'age', error: 'age-error' },
        gender: { control: 'gender', error: 'gender-error' },
        weight: { control: 'weight', error: 'weight-error' },
        heightCm: { control: 'height-cm', error: 'height-cm-error' },
        heightFt: { control: 'height-ft', error: 'height-ft-error' },
        heightIn: { control: 'height-in', error: 'height-in-error' },
        activity: { control: 'activity', error: 'activity-error' },
        goal: { control: 'goal', error: 'goal-error' },
        bodyFat: { control: 'body-fat', error: 'body-fat-error' },
        waist: { control: 'waist', error: 'waist-error' }
    };
    function validateFields() {
        const errors = [];
        const add = (field, message) => errors.push({ ...errorFields[field], field, message });
        const value = (id) => $(id).value.trim();
        const imperial = unit === 'imperial';

        const age = value('age');
        if (!age) add('age', 'Enter your age in years.');
        else if (!Number.isInteger(Number(age))) add('age', 'Use a whole number of years.');
        else if (Number(age) < 18 || Number(age) > 100) add('age', 'This calculator is for adults aged 18 to 100.');

        if (!['male', 'female'].includes($('gender').value)) add('gender', 'Choose the sex used by the formula.');

        const weight = value('weight');
        if (!weight) add('weight', 'Enter your weight.');
        else if (!Number.isFinite(Number(weight)) || (imperial ? Number(weight) < 66 || Number(weight) > 660 : Number(weight) < 30 || Number(weight) > 300)) {
            add('weight', imperial ? 'Enter a weight between 66 and 660 lb.' : 'Enter a weight between 30 and 300 kg.');
        }

        if (imperial) {
            const feet = value('height-ft');
            const inches = value('height-in');
            if (!feet) add('heightFt', 'Enter your height in feet.');
            else if (!Number.isInteger(Number(feet)) || Number(feet) < 3 || Number(feet) > 8) add('heightFt', 'Enter whole feet between 3 and 8.');
            if (inches && (!Number.isInteger(Number(inches)) || Number(inches) < 0 || Number(inches) > 11)) add('heightIn', 'Inches must be a whole number from 0 to 11.');
            const totalCm = ((Number(feet) || 0) * 12 + (Number(inches) || 0)) * 2.54;
            if (!errors.some((item) => item.field === 'heightFt' || item.field === 'heightIn') && (totalCm < 100 || totalCm > 250)) add('heightFt', 'Enter a height between 3 ft 3 in and 8 ft 2 in.');
        } else {
            const height = value('height-cm');
            if (!height) add('heightCm', 'Enter your height in centimetres.');
            else if (!Number.isFinite(Number(height)) || Number(height) < 100 || Number(height) > 250) add('heightCm', 'Enter a height between 100 and 250 cm.');
        }

        if (!Number.isFinite(Number($('activity').value)) || Number($('activity').value) < 1.2) add('activity', 'Choose your activity level.');

        const goal = $('goal').value;
        if (!['fat-loss', 'maintenance', 'muscle-gain'].includes(goal)) add('goal', 'Choose your goal.');

        if (goal === 'fat-loss' || goal === 'muscle-gain') {
            const pace = $('adjustment');
            if (![250, 500].includes(Number(pace.value))) add('goal', 'Choose a goal pace.');
        }

        const bodyFat = value('body-fat');
        if (bodyFat && (!Number.isFinite(Number(bodyFat)) || Number(bodyFat) < 3 || Number(bodyFat) > 70)) add('bodyFat', 'Body fat must be between 3 and 70, or left blank.');

        const waist = value('waist');
        if (waist && (!Number.isFinite(Number(waist)) || (imperial ? Number(waist) < 16 || Number(waist) > 79 : Number(waist) < 40 || Number(waist) > 200))) {
            add('waist', imperial ? 'Enter a waist between 16 and 79 in, or leave it blank.' : 'Enter a waist between 40 and 200 cm, or leave it blank.');
        }
        return errors;
    }
    function clearErrors() {
        document.querySelectorAll('.field-error.visible').forEach((node) => node.classList.remove('visible'));
        form.querySelectorAll('[aria-invalid="true"]').forEach((node) => node.removeAttribute('aria-invalid'));
        formError.classList.add('hidden');
        errorList.replaceChildren();
    }
    function focusField(id, scroll = true) {
        const control = id === 'gender' ? (sexRadios.find((radio) => radio.checked) || sexRadios[0]) : $(id);
        if (!control) return null;
        control.focus({ preventScroll: true });
        if (scroll) control.scrollIntoView({ behavior: 'auto', block: 'center' });
        return control;
    }
    function showErrors(errors, { moveFocus = true } = {}) {
        clearErrors();
        errors.forEach((item) => {
            const control = $(item.control);
            const message = $(item.error);
            if (control && item.control !== 'gender') control.setAttribute('aria-invalid', 'true');
            if (item.control === 'gender') $('sex-options').setAttribute('aria-invalid', 'true');
            if (message) { message.textContent = item.message; message.classList.add('visible'); }
        });
        errorText.textContent = errors.length === 1 ? errors[0].message : `Check ${errors.length} fields before calculating.`;
        errors.forEach((item) => {
            const li = document.createElement('li');
            const link = document.createElement('a');
            link.href = `#${item.control}`;
            // Name the link from the visible <label>, not the field key.
            const labelText = item.control === 'gender'
                ? 'Sex'
                : ($(item.control)?.labels?.[0]?.textContent?.trim()
                    || $(item.control)?.previousElementSibling?.textContent?.trim()
                    || item.field);
            link.textContent = `${labelText}: ${item.message}`;
            link.addEventListener('click', (event) => {
                event.preventDefault();
                focusField(item.control);
            });
            li.appendChild(link);
            errorList.appendChild(li);
        });
        formError.classList.remove('hidden');
        if (!moveFocus) return;
        if (focusField(errors[0].control, false)) formError.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
    }
    form.addEventListener('input', (event) => {
        const control = event.target;
        const field = Object.entries(errorFields).find(([, config]) => config.control === control.id);
        if (field) {
            const message = $(field[1].error);
            if (message) message.classList.remove('visible');
            control.removeAttribute('aria-invalid');
        }
        if (!formError.classList.contains('hidden') && !document.querySelector('.field-error.visible')) clearErrors();
        markStale();
        updateLiveBmi();
    });
    form.addEventListener('change', () => { markStale(); updateLiveBmi(); });

    function bmiCategory(bmi) {
        if (bmi < 18.5) return { label: 'Below typical range (WHO)', color: 'var(--tone-low)' };
        if (bmi < 25) return { label: 'Within typical range (WHO)', color: 'var(--tone-normal)' };
        if (bmi < 30) return { label: 'Above typical range (WHO)', color: 'var(--tone-high)' };
        return { label: 'Well above typical range (WHO)', color: 'var(--tone-obese)' };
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

    const goalNames = { 'fat-loss': 'Lose weight', maintenance: 'Stay at the same weight', 'muscle-gain': 'Gain muscle' };
    const activityNames = { 1.2: 'Mostly sitting', 1.375: 'Light', 1.55: 'Moderate', 1.725: 'Active', 1.9: 'Very active' };
    function weightText(kg, targetUnit = unit) {
        return targetUnit === 'imperial' ? `${(kg * 2.20462).toFixed(1)} lb` : `${kg.toFixed(1)} kg`;
    }
    function heightText(cm, targetUnit = unit) {
        if (targetUnit !== 'imperial') return `${cm.toFixed(1)} cm`;
        const { feet, inches } = cmToFeetInches(cm);
        return `${feet} ft ${inches} in`;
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
        $('healthy-weight-range').textContent = `Typical weight for your height (WHO): ${weightText(minWeightKg, data.unit)}–${weightText(maxWeightKg, data.unit)}`;
        if (Number.isFinite(data.waistCm) && data.waistCm > 0) {
            const ratio = data.waistCm / data.heightCm;
            if (data.bmi >= 35) $('waist-ratio-result').textContent = `Waist-to-height ratio ${ratio.toFixed(2)} · most useful alongside BMI when BMI is below 35 (NICE).`;
            else {
                const range = ratio < 0.4 ? 'below the usual 0.40–0.49 range — read it with your other results' : ratio < 0.5 ? 'within the usual healthy range (0.40–0.49)' : ratio < 0.6 ? 'above the usual healthy range (0.40–0.49)' : 'high (0.60 or more)';
                $('waist-ratio-result').textContent = `Waist-to-height ratio ${ratio.toFixed(2)} · ${range}`;
            }
        } else $('waist-ratio-result').textContent = 'Add a waist measurement in 01 Your details for extra context.';
        const gauge = Math.min(Math.max(data.bmi / 50 * 100, 0), 100);
        $('bmi-gauge-progress').style.strokeDashoffset = 345 - 345 * gauge / 100;
        $('bmi-gauge-progress').style.stroke = data.category.color;
        $('bmr-value').textContent = Math.round(data.bmr).toLocaleString();
        $('tdee-value').textContent = Math.round(data.tdee).toLocaleString();
        $('tdee-description').textContent = data.tdeeSource === 'trend' ? 'Your own estimate, from your weigh-ins and average calories' : 'Formula estimate from your details and activity';
        $('goal-calories-value').textContent = data.target.toLocaleString();
        // Comparison scale: target marker over stacked BMR + activity segments.
        const scaleMax = Math.max(data.tdee, data.target, 1) * 1.04;
        const bmrPct = Math.min(100, Math.max(0, data.bmr / scaleMax * 100));
        const tdeePct = Math.min(100, Math.max(0, data.tdee / scaleMax * 100));
        const targetPct = Math.min(100, Math.max(0, data.target / scaleMax * 100));
        $('scale-bmr-fill').style.width = `${bmrPct}%`;
        $('scale-activity-fill').style.left = `${bmrPct}%`;
        $('scale-activity-fill').style.width = `${Math.max(0, tdeePct - bmrPct)}%`;
        $('scale-target-marker').style.left = `${targetPct}%`;
        $('scale-bmr-value').textContent = `${Math.round(data.bmr).toLocaleString()} kcal`;
        $('scale-activity-value').textContent = `${Math.round(data.tdee - data.bmr).toLocaleString()} kcal`;
        $('scale-target-value').textContent = `${data.target.toLocaleString()} kcal`;
        const scaleGap = data.target - Math.round(data.tdee);
        $('plan-scale-note').textContent = scaleGap === 0 ? 'Your target matches what you burn each day.' : scaleGap < 0 ? `Your target sits ${Math.abs(scaleGap).toLocaleString()} kcal below what you burn.` : `Your target sits ${scaleGap.toLocaleString()} kcal above what you burn.`;
        $('bmi-band-marker').style.left = `${Math.min(100, Math.max(0, (data.bmi - 15) / 25 * 100))}%`;
        const tdeeText = Math.round(data.tdee).toLocaleString();
        if (data.goal === 'maintenance') {
            $('goal-label').textContent = 'Eat about the same as you burn each day to stay at this weight.';
            $('plan-math').textContent = `${tdeeText} kcal burned = ${data.target.toLocaleString()} kcal target`;
        } else {
            const sign = data.goal === 'fat-loss' ? '−' : '+';
            const word = data.goal === 'fat-loss' ? 'less' : 'more';
            $('goal-label').textContent = `Eat ${data.adjustment} kcal ${word} than you burn each day to ${data.goal === 'fat-loss' ? 'lose weight' : 'gain muscle'}.`;
            $('plan-math').textContent = `${tdeeText} kcal burned ${sign} ${data.adjustment} = ${data.target.toLocaleString()} kcal target`;
        }
        $('protein-value').textContent = Math.round(data.protein);
        $('fat-value').textContent = Math.round(data.fat);
        $('carbs-value').textContent = Math.round(data.carbs);
        $('protein-fill').style.width = `${Math.min(100, Math.max(0, data.splits[0] * 100))}%`;
        $('fat-fill').style.width = `${Math.min(100, Math.max(0, data.splits[1] * 100))}%`;
        $('carbs-fill').style.width = `${Math.min(100, Math.max(0, data.splits[2] * 100))}%`;
        document.querySelector('.macro-item.protein .macro-chip').textContent = `${Math.round(data.splits[0] * 100)}%`;
        document.querySelector('.macro-item.fat .macro-chip').textContent = `${Math.round(data.splits[1] * 100)}%`;
        document.querySelector('.macro-item.carbs .macro-chip').textContent = `${Math.round(data.splits[2] * 100)}%`;
        $('results-method').textContent = `Estimated with the ${data.bodyFat === null ? 'Mifflin–St Jeor' : 'Katch–McArdle'} formula × ${Number(data.activity).toFixed(2)} activity level${data.tdeeSource === 'trend' ? ', with daily energy use replaced by your own weigh-in trend' : ''}. An estimate, not a measurement.`;
        const insights = [];
        insights.push({ title: 'How this estimate was calculated', text: data.bodyFat === null ? 'Your resting calories use the Mifflin–St Jeor formula, multiplied by your activity level to estimate what you burn in a day.' : `Your resting calories use the Katch–McArdle formula because you entered body fat (Mifflin–St Jeor would give about ${Math.round(data.mifflin).toLocaleString()} kcal/day), multiplied by your activity level.` });
        insights.push({ title: 'A starting point, not a verdict', text: 'The formula cannot know your body exactly. Logging your weight and food over a few weeks gives you a better personal estimate.' });
        if (data.goal === 'fat-loss' && data.target < (data.sex === 'female' ? 1200 : 1500)) insights.push({ title: 'Review this target', text: 'This target is unusually low for most adults. Check it with a doctor or dietitian before following it; individual needs vary.' });
        if (data.bmi < 18.5 || data.bmi >= 30) insights.push({ title: 'BMI context', text: 'BMI is a screening measure, not a diagnosis, and cannot tell muscle from fat. The ranges shown are WHO adult thresholds; South Asian and some other groups may use lower ones. A clinician can interpret your result alongside other information.' });
        if (data.bmi >= 35) insights.push({ title: 'Waist measurement', text: 'Waist-to-height is harder to interpret when BMI is 35 or above. Ask a doctor or dietitian for individual context.' });
        if (data.tdeeSource === 'trend') insights.push({ title: 'Your trend-based estimate', text: 'This estimate uses the change in your logged weight and the average calories you entered. Water shifts and logging errors can affect the result.' });
        const grid = $('insights-grid');
        grid.textContent = '';
        insights.forEach((item) => {
            const box = document.createElement('div');
            box.className = 'insight-item';
            const title = document.createElement('strong');
            title.textContent = item.title;
            const text = document.createElement('span');
            text.textContent = item.text;
            box.append(title, text);
            grid.append(box);
        });
        $('insights-section').classList.remove('hidden');
        resultsSection.classList.remove('hidden');
        $('contents-numbers').href = '#results-section';
        $('reset-btn').classList.remove('hidden');
        $('share-btn').disabled = false;
        $('nav-numbers').classList.remove('hidden');
        $('resume-note').classList.add('hidden');
        $('stale-note').classList.add('hidden');
        calculateButton.querySelector('.btn-label').textContent = 'Update my targets';
        safeSet('fitcalc-results', JSON.stringify(data));
        window.dispatchEvent(new Event('fitcalc:targets-updated'));
        updateLiveBmi();
        buildPrintSummary();
        updateProgress();
    }
    function markStale() {
        if (!lastResults) return;
        $('stale-note').classList.remove('hidden');
    }
    function updateLiveBmi() {
        const output = $('live-bmi');
        const weight = Number($('weight').value);
        const heightCm = unit === 'metric' ? Number($('height-cm').value) : ((Number($('height-ft').value) || 0) * 12 + (Number($('height-in').value) || 0)) * 2.54;
        const weightKg = unit === 'imperial' ? weight / 2.20462 : weight;
        if (Number.isFinite(weight) && weight > 0 && Number.isFinite(heightCm) && heightCm >= 100 && heightCm <= 250) {
            const bmi = weightKg / ((heightCm / 100) ** 2);
            output.textContent = `Provisional BMI ${bmi.toFixed(1)} · ${bmiCategory(bmi).label}. Finish the form for your daily calorie and protein targets.`;
        } else output.textContent = 'Provisional BMI appears once height and weight are entered.';
    }
    function updatePace() {
        const directional = ['fat-loss', 'muscle-gain'].includes($('goal').value);
        $('adjustment-group').classList.toggle('hidden', !directional);
    }
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        const errors = validateFields();
        if (errors.length) { showErrors(errors); return; }
        clearErrors();
        const input = currentInput();
        renderResults(calculate(input));
        toast('Your estimate is ready.');
        resultsSection.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    });
    $('goal').addEventListener('change', () => { updatePace(); updateLiveBmi(); });

    function resetCalculator() {
        form.reset();
        $('body-fat').value = '';
        $('waist').value = '';
        $('adjustment').value = '500';
        $('macro-style').value = 'balanced';
        calibrationEstimate = null;
        $('calibration-output').classList.add('hidden');
        clearErrors();
        resultsSection.classList.add('hidden');
        $('contents-numbers').href = '#calculator';
        $('insights-section').classList.add('hidden');
        $('reset-btn').classList.add('hidden');
        $('share-btn').disabled = true;
        $('nav-numbers').classList.add('hidden');
        $('stale-note').classList.add('hidden');
        calculateButton.querySelector('.btn-label').textContent = 'Show my targets';
        lastResults = null;
        safeRemove('fitcalc-results');
        updatePace();
        updateLiveBmi();
        buildPrintSummary();
        window.dispatchEvent(new Event('fitcalc:targets-updated'));
    }
    $('reset-btn').addEventListener('click', resetCalculator);

    $('print-btn').addEventListener('click', () => { buildPrintSummary(); window.print(); });
    $('share-btn').addEventListener('click', async () => {
        if (!lastResults) return;
        const data = lastResults;
        const text = `FitCalc estimate (${new Date().toLocaleDateString()}): BMI ${data.bmi.toFixed(1)} (${data.category.label}), calories you burn per day ${Math.round(data.tdee)} kcal, daily target ${data.target} kcal, protein ${Math.round(data.protein)} g. Screening estimate, not medical advice.`;
        try {
            if (navigator.share) await navigator.share({ title: 'My FitCalc estimate', text, url: location.href });
            else { await navigator.clipboard.writeText(text); toast('Summary copied.'); }
        } catch (error) { if (error.name !== 'AbortError') toast('Could not share from this browser.'); }
    });

    // Printable one-page summary ----------------------------------------
    function buildPrintSummary() {
        const host = $('print-summary');
        host.replaceChildren();
        if (!lastResults) return;
        const data = lastResults;
        const rows = [
            ['Date', new Date().toLocaleDateString()],
            ['Age', `${data.age}`],
            ['Sex (for formula)', data.sex === 'male' ? 'Male' : 'Female'],
            ['Weight', weightText(data.weightKg, data.unit)],
            ['Height', heightText(data.heightCm, data.unit)],
            ['Activity', activityNames[data.activity] || String(data.activity)],
            ['Goal', `${goalNames[data.goal]}${data.goal === 'maintenance' ? '' : ` · ${data.adjustment} kcal/day ${data.goal === 'fat-loss' ? 'less' : 'more'}`}`],
            ['BMI', `${data.bmi.toFixed(1)} · ${data.category.label}`],
            ['Typical weight range (WHO)', `${weightText(18.5 * (data.heightCm / 100) ** 2, data.unit)}–${weightText(24.9 * (data.heightCm / 100) ** 2, data.unit)}`],
            ['Calories at rest', `${Math.round(data.bmr).toLocaleString()} kcal/day`],
            ['Calories you burn per day', `${Math.round(data.tdee).toLocaleString()} kcal/day`],
            ['Daily calorie target', `${data.target.toLocaleString()} kcal/day`],
            ['Protein / fat / carbs', `${Math.round(data.protein)} g / ${Math.round(data.fat)} g / ${Math.round(data.carbs)} g`]
        ];
        const history = readHistory().sort((a, b) => a.date.localeCompare(b.date));
        if (history.length > 1) {
            const latest = history[history.length - 1];
            rows.push(['Latest weigh-in', `${latest.date} · ${weightText(latest.kg, data.unit)}`]);
        }
        const title = document.createElement('h1');
        title.textContent = 'FitCalc estimate';
        const sub = document.createElement('p');
        sub.className = 'print-meta';
        sub.textContent = 'Screening estimate, not medical advice.';
        const table = document.createElement('table');
        rows.forEach(([label, value]) => {
            const tr = document.createElement('tr');
            const th = document.createElement('th');
            th.scope = 'row';
            th.textContent = label;
            const td = document.createElement('td');
            td.textContent = value;
            tr.append(th, td);
            table.appendChild(tr);
        });
        const method = document.createElement('p');
        method.className = 'print-note';
        method.textContent = 'Method: BMI is weight in kg divided by height in metres squared. Calories at rest use Mifflin–St Jeor (or Katch–McArdle when body fat is given), multiplied by activity level to estimate what you burn per day; the daily calorie target then applies the chosen pace. WHO adult BMI ranges are shown; NICE NG246 notes lower thresholds for South Asian and other groups.';
        const sources = document.createElement('p');
        sources.className = 'print-note';
        sources.textContent = 'Sources: NHS/CDC/NICE adult guidance; Katori Indian recipe dataset (CC BY 4.0); USDA FoodData Central; Open Food Facts. FitCalc stores details and logs in this browser only.';
        host.append(title, sub, table, method, sources);
    }

    // Local weight log with trend and CSV export. -------------------------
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
        const fill = $('calibration-meter-fill');
        fill.style.width = `${Math.min(100, trend.count / 7 * 100)}%`;
        $('calibration-progress').textContent = `${Math.min(trend.count, 7)} of 7 weigh-ins · ${Math.min(trend.days, 14)} of 14 days`;
        $('calibration-output').classList.toggle('hidden', !calibrationEstimate);
        if (calibrationEstimate) return;
        if (lastResults && lastResults.tdeeSource === 'trend') status.textContent = lastResults.calibrationStale ? 'A new weigh-in was saved. Your targets still use your previous trend estimate — choose "Update my targets" above to refresh them.' : 'Your targets use your own estimate from your weigh-ins. Estimate again after more weigh-ins to refresh it.';
        else if (ready) status.textContent = `Ready: ${trend.count} weigh-ins from ${trend.firstDate} to ${trend.lastDate}. Enter your average daily calories for the same dates.`;
        else if (!trend.count) status.textContent = 'Log your weight on at least 7 different days across 14 or more days to unlock a personal estimate.';
        else status.textContent = `${trend.count} weigh-in${trend.count === 1 ? '' : 's'} across ${trend.days} day${trend.days === 1 ? '' : 's'} so far. Keep logging until you reach 7 weigh-ins across 14+ days.`;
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
            toast('Enter average daily calories between 500 and 8,000.');
            return;
        }
        const tdee = Math.round((averageIntake - trend.slopeKgPerDay * 7700) / 50) * 50;
        if (!Number.isFinite(tdee) || tdee < 500 || tdee > 8000) {
            calibrationEstimate = null;
            $('calibration-output').classList.add('hidden');
            $('calibration-status').textContent = 'That result does not look right. Check your weigh-ins and average calories, then try again.';
            return;
        }
        calibrationEstimate = { tdee, averageIntake, count: trend.count, days: trend.days, firstDate: trend.firstDate, lastDate: trend.lastDate, slopeKgPerDay: trend.slopeKgPerDay };
        safeSet(averageIntakeKey, String(averageIntake));
        $('calibrated-tdee').textContent = tdee.toLocaleString();
        $('calibration-note').textContent = `${trend.count} weigh-ins · ${trend.firstDate} to ${trend.lastDate}. Rough rule: 7,700 calories per kg changed; water shifts and logging errors can affect it.`;
        $('calibration-status').textContent = 'Your personal daily calorie estimate is ready.';
        $('calibration-output').classList.remove('hidden');
    });
    $('apply-calibration').addEventListener('click', () => {
        if (!calibrationEstimate || !lastResults) return;
        lastResults.formulaTdee = Number.isFinite(lastResults.formulaTdee) ? lastResults.formulaTdee : lastResults.tdee;
        lastResults.tdee = calibrationEstimate.tdee;
        lastResults.tdeeSource = 'trend';
        lastResults.calibrationStale = false;
        lastResults.calibration = { ...calibrationEstimate, appliedAt: Date.now() };
        updateTargets(lastResults);
        renderResults(lastResults);
        $('calibration-status').textContent = 'Applied to your targets. Add more weigh-ins, then estimate again to refresh it.';
        toast('Your calorie target now uses your own weigh-in estimate.');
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
        // Every entry is listed; nothing is silently truncated.
        history.slice().reverse().forEach((entry) => {
            const row = document.createElement('div');
            row.className = 'weight-history-row';
            const date = document.createElement('span');
            date.textContent = entry.date;
            const weight = document.createElement('span');
            weight.textContent = `${(unit === 'imperial' ? entry.kg * 2.20462 : entry.kg).toFixed(1)} ${unit === 'imperial' ? 'lb' : 'kg'}`;
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'history-remove';
            remove.textContent = 'Remove';
            remove.setAttribute('aria-label', `Remove weigh-in from ${entry.date}`);
            remove.addEventListener('click', () => {
                const updated = readHistory().filter((item) => item.date !== entry.date);
                safeSet(historyKey, JSON.stringify(updated));
                if (lastResults && lastResults.tdeeSource === 'trend') lastResults.calibrationStale = true;
                updateProgress();
                dataChanged();
                toast(`Removed ${entry.date}.`);
            });
            row.append(date, weight, remove);
            box.appendChild(row);
        });
        const summary = $('progress-summary');
        if (history.length > 1) {
            const first = history[0].kg, latest = history[history.length - 1].kg;
            const diff = unit === 'imperial' ? (latest - first) * 2.20462 : latest - first;
            summary.textContent = `${history.length} weigh-ins · ${diff > 0 ? '+' : ''}${diff.toFixed(1)} ${unit === 'imperial' ? 'lb' : 'kg'} since first entry`;
        } else summary.textContent = history.length ? '1 weigh-in saved. Add another to see your change over time.' : 'Add weigh-ins to see your trend.';
        updateCalibrationStatus();
    }
    function showWeightError(message) {
        const box = $('log-weight-error');
        $('log-weight').setAttribute('aria-invalid', 'true');
        box.textContent = message;
        box.classList.add('visible');
        $('log-weight').focus({ preventScroll: true });
    }
    $('log-weight').addEventListener('input', () => {
        $('log-weight').removeAttribute('aria-invalid');
        $('log-weight-error').classList.remove('visible');
    });
    $('weight-log-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const value = Number($('log-weight').value);
        const kg = unit === 'imperial' ? value / 2.20462 : value;
        if (!Number.isFinite(value) || !$('log-weight').value.trim() || kg < 30 || kg > 300) {
            showWeightError(unit === 'imperial' ? 'Enter a weight between 66 and 660 lb.' : 'Enter a weight between 30 and 300 kg.');
            return;
        }
        const history = readHistory();
        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const index = history.findIndex((entry) => entry.date === today);
        const entry = { date: today, kg };
        if (index >= 0) history[index] = entry; else history.push(entry);
        if (!safeSet(historyKey, JSON.stringify(history))) { showWeightError('This browser’s storage is full. Delete older FitCalc data to keep logging.'); return; }
        dataChanged();
        $('log-weight').value = '';
        $('log-weight').removeAttribute('aria-invalid');
        $('log-weight-error').classList.remove('visible');
        calibrationEstimate = null;
        $('calibration-output').classList.add('hidden');
        // A new weigh-in never silently discards an applied trend estimate.
        if (lastResults && lastResults.tdeeSource === 'trend') { lastResults.calibrationStale = true; safeSet('fitcalc-results', JSON.stringify(lastResults)); updateProgress(); }
        else updateProgress();
        toast('Weigh-in saved on this device.');
    });
    $('clear-history').addEventListener('click', () => {
        const history = readHistory();
        if (!history.length) { toast('There is no weight history to clear.'); return; }
        if (!window.confirm(`Delete all ${history.length} weigh-ins from this browser? This cannot be undone.`)) return;
        safeRemove(historyKey);
        dataChanged();
        calibrationEstimate = null;
        if (lastResults && lastResults.tdeeSource === 'trend') {
            lastResults.tdee = Number.isFinite(lastResults.formulaTdee) ? lastResults.formulaTdee : lastResults.tdee;
            lastResults.tdeeSource = 'formula';
            delete lastResults.calibration;
            delete lastResults.calibrationStale;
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
    $('backup-history').addEventListener('click', () => {
        const payload = { app: 'fitcalc', version: 1, exportedAt: new Date().toISOString(), weight: readHistory(), averageIntake: $('average-intake').value || null };
        const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
        const link = document.createElement('a'); link.href = url; link.download = 'fitcalc-backup.json'; link.click(); URL.revokeObjectURL(url);
    });
    $('import-history').addEventListener('click', () => $('import-history-file').click());
    $('import-history-file').addEventListener('change', async () => {
        const file = $('import-history-file').files?.[0];
        if (!file) return;
        try {
            const payload = JSON.parse(await file.text());
            const incoming = (Array.isArray(payload?.weight) ? payload.weight : []).filter((entry) => entry && Number.isFinite(Number(entry.kg)) && /^\d{4}-\d{2}-\d{2}$/.test(entry.date || ''));
            if (!incoming.length) throw new Error('No weigh-ins found in that file.');
            const merged = new Map(readHistory().map((entry) => [entry.date, entry]));
            incoming.forEach((entry) => merged.set(entry.date, { date: entry.date, kg: Number(entry.kg) }));
            safeSet(historyKey, JSON.stringify([...merged.values()]));
            dataChanged();
            if (payload.averageIntake) { $('average-intake').value = String(payload.averageIntake); safeSet(averageIntakeKey, String(payload.averageIntake)); }
            calibrationEstimate = null;
            updateProgress();
            toast(`Restored ${incoming.length} weigh-in${incoming.length === 1 ? '' : 's'}.`);
        } catch (error) { toast(error.message || 'That file could not be read.'); }
        $('import-history-file').value = '';
    });

    // Privacy and data ---------------------------------------------------
    $('delete-local-data').addEventListener('click', () => {
        if (!window.confirm('Delete everything FitCalc saved in this browser: your details, weight log, food log and saved estimate? This cannot be undone. If you are signed in, your account copy is not deleted and loads again next visit.')) return;
        window.dispatchEvent(new Event('fitcalc:local-data-cleared'));
        ['fitcalc-results', historyKey, averageIntakeKey, 'fitcalc-meal-log-v1'].forEach(safeRemove);
        dataChanged();
        calibrationEstimate = null;
        resetCalculator();
        updateProgress();
        window.dispatchEvent(new Event('fitcalc:targets-updated'));
        toast('All local FitCalc data deleted.');
    });

    // Restore calculator state and inputs consistently. ------------------
    try {
        const saved = JSON.parse(safeGet('fitcalc-results') || 'null');
        if (saved && saved.timestamp && Date.now() - saved.timestamp < 30 * 24 * 60 * 60 * 1000 && Number(saved.age) >= 18) {
            // Upgrade data saved by an earlier version.
            if (!saved.sex) saved.sex = saved.gender;
            if (!Number.isFinite(saved.weightKg) && Number.isFinite(saved.weight)) saved.weightKg = saved.weight;
            if (!Number.isFinite(saved.adjustment)) saved.adjustment = saved.goal === 'fat-loss' || saved.goal === 'muscle-gain' ? 500 : 0;
            if (!saved.macroStyle) saved.macroStyle = 'balanced';
            if (saved.bodyFat == null) saved.bodyFat = null;
            setUnit(saved.unit === 'imperial' ? 'imperial' : 'metric', false);
            $('age').value = saved.age;
            $('gender').value = saved.sex;
            syncSexRadios();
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
            else {
                $('weight').value = (saved.weightKg * 2.20462).toFixed(1);
                const conv = cmToFeetInches(saved.heightCm);
                $('height-ft').value = conv.feet;
                $('height-in').value = conv.inches;
            }
            updatePace();
            renderResults(saved);
            // Tell returning users where their numbers are, instead of leaving them at the top.
            const days = Math.max(0, Math.round((Date.now() - saved.timestamp) / 86400000));
            const when = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
            const note = $('resume-note');
            note.textContent = '';
            const savedNote = document.createElement('span');
            savedNote.textContent = `Estimate saved ${when}.`;
            const reviewLink = document.createElement('a');
            reviewLink.href = '#results-section';
            reviewLink.textContent = 'Review your targets';
            note.append(savedNote, ' ', reviewLink);
            note.classList.remove('hidden');
        } else if (saved) safeRemove('fitcalc-results');
    } catch (_) { safeRemove('fitcalc-results'); }
    updatePace();
    updateLiveBmi();
    updateProgress();
    buildPrintSummary();
    // Synced records arrive in localStorage; re-render without a reload.
    window.addEventListener('fitcalc:sync-applied', updateProgress);
})();
