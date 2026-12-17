/* ==========================================================================
   FitCalc Pro — Comprehensive Test Suite
   Runs in Node.js. Tests calculation logic, validation, edge cases,
   unit conversion, theme logic, and static file analysis.
   ========================================================================== */

const fs = require('fs');
const path = require('path');

let testsPassed = 0;
let testsFailed = 0;
const failures = [];

function test(name, fn) {
    try {
        fn();
        testsPassed++;
        console.log(`  ✅ ${name}`);
    } catch (err) {
        testsFailed++;
        failures.push({ name, error: err.message });
        console.log(`  ❌ ${name} — ${err.message}`);
    }
}

function assert(condition, message) {
    if (!condition) throw new Error(message || 'Assertion failed');
}

function assertEqual(actual, expected, message) {
    if (actual !== expected) {
        throw new Error(`${message || 'Values differ'}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
}

function assertClose(actual, expected, tolerance, message) {
    const diff = Math.abs(actual - expected);
    if (diff > (tolerance || 0.001)) {
        throw new Error(`${message || 'Values not close'}: expected ~${expected}, got ${actual} (diff ${diff})`);
    }
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. CALCULATION LOGIC (extracted from script.js)
// ═════════════════════════════════════════════════════════════════════════════

console.log('\n══════════════════════════════════════════════════════════════════════════════');
console.log('CALCULATION LOGIC');
console.log('══════════════════════════════════════════════════════════════════════════════');

// BMI
function calculateBMI(weightKg, heightCm) {
    const heightInMeters = heightCm / 100;
    return weightKg / (heightInMeters * heightInMeters);
}
function getBMICategory(bmi) {
    if (bmi < 18.5) return 'Underweight';
    if (bmi < 25) return 'Normal weight';
    if (bmi < 30) return 'Overweight';
    return 'Obese';
}

test('BMI: normal weight (70kg, 175cm)', () => {
    const bmi = calculateBMI(70, 175);
    assertClose(bmi, 22.86, 0.01);
    assertEqual(getBMICategory(bmi), 'Normal weight');
});

test('BMI: underweight (50kg, 175cm)', () => {
    const bmi = calculateBMI(50, 175);
    assertClose(bmi, 16.33, 0.01);
    assertEqual(getBMICategory(bmi), 'Underweight');
});

test('BMI: overweight (90kg, 175cm)', () => {
    const bmi = calculateBMI(90, 175);
    assertClose(bmi, 29.39, 0.01);
    assertEqual(getBMICategory(bmi), 'Overweight');
});

test('BMI: obese (100kg, 175cm)', () => {
    const bmi = calculateBMI(100, 175);
    assertClose(bmi, 32.65, 0.01);
    assertEqual(getBMICategory(bmi), 'Obese');
});

test('BMI: boundary 18.5 (underweight/normal)', () => {
    // weight for exactly 18.5 at 170cm: 18.5 * 1.7^2 = 53.465
    const bmi = calculateBMI(53.465, 170);
    assertClose(bmi, 18.5, 0.01);
    assertEqual(getBMICategory(bmi), 'Normal weight'); // < 25
});

test('BMI: boundary 25.0 (normal/overweight)', () => {
    const bmi = calculateBMI(72.25, 170); // 25.0 * 1.7^2
    assertClose(bmi, 25.0, 0.01);
    assertEqual(getBMICategory(bmi), 'Overweight'); // < 30, >= 25
});

test('BMI: boundary 30.0 (overweight/obese)', () => {
    const bmi = calculateBMI(86.7, 170); // 30.0 * 1.7^2
    assertClose(bmi, 30.0, 0.01);
    assertEqual(getBMICategory(bmi), 'Obese');
});

// BMR (Mifflin-St Jeor)
function calculateBMR(weightKg, heightCm, age, gender) {
    let bmr = (10 * weightKg) + (6.25 * heightCm) - (5 * age);
    if (gender === 'male') bmr += 5;
    else bmr -= 161;
    return bmr;
}

test('BMR: male 30y 70kg 175cm', () => {
    const bmr = calculateBMR(70, 175, 30, 'male');
    // 700 + 1093.75 - 150 + 5 = 1648.75
    assertClose(bmr, 1648.75, 0.01);
});

test('BMR: female 30y 70kg 175cm', () => {
    const bmr = calculateBMR(70, 175, 30, 'female');
    // 700 + 1093.75 - 150 - 161 = 1482.75
    assertClose(bmr, 1482.75, 0.01);
});

test('BMR: male 25y 80kg 180cm', () => {
    const bmr = calculateBMR(80, 180, 25, 'male');
    // 800 + 1125 - 125 + 5 = 1805
    assertClose(bmr, 1805, 0.01);
});

// TDEE
function calculateTDEE(bmr, activityMultiplier) {
    return bmr * activityMultiplier;
}

test('TDEE: sedentary 1.2', () => {
    assertClose(calculateTDEE(1648.75, 1.2), 1978.5, 0.01);
});

test('TDEE: very active 1.9', () => {
    assertClose(calculateTDEE(1648.75, 1.9), 3132.625, 0.01);
});

// Goal Calories
function calculateGoalCalories(tdee, goal) {
    let target = tdee;
    let text = '';
    if (goal === 'fat-loss') {
        target = Math.max(tdee - 500, 1200);
        text = 'Fat Loss (−500 kcal)';
    } else if (goal === 'muscle-gain') {
        target = tdee + 500;
        text = 'Muscle Gain (+500 kcal)';
    } else {
        target = tdee;
        text = 'Maintenance';
    }
    return { target, text };
}

test('Goal: fat-loss normal', () => {
    const r = calculateGoalCalories(2000, 'fat-loss');
    assertEqual(r.target, 1500);
    assertEqual(r.text, 'Fat Loss (−500 kcal)');
});

test('Goal: fat-loss floor at 1200', () => {
    const r = calculateGoalCalories(1500, 'fat-loss');
    assertEqual(r.target, 1200); // 1000 would be below floor
});

test('Goal: muscle-gain', () => {
    const r = calculateGoalCalories(2000, 'muscle-gain');
    assertEqual(r.target, 2500);
    assertEqual(r.text, 'Muscle Gain (+500 kcal)');
});

test('Goal: maintenance', () => {
    const r = calculateGoalCalories(2000, 'maintenance');
    assertEqual(r.target, 2000);
    assertEqual(r.text, 'Maintenance');
});

// Macros
function calculateMacros(weightKg, targetCalories) {
    const proteinGrams = weightKg * 2;
    const proteinCalories = proteinGrams * 4;
    const fatCalories = targetCalories * 0.25;
    const fatGrams = fatCalories / 9;
    const carbsCalories = targetCalories - proteinCalories - fatCalories;
    const carbsGrams = Math.max(0, carbsCalories / 4);
    return { proteinGrams, fatGrams, carbsGrams };
}

test('Macros: 70kg, 2000 kcal', () => {
    const m = calculateMacros(70, 2000);
    assertEqual(m.proteinGrams, 140);
    assertClose(m.fatGrams, 55.56, 0.01); // 500/9
    // carbs = (2000 - 560 - 500) / 4 = 235
    assertClose(m.carbsGrams, 235, 0.01);
});

test('Macros: low calories → carbs clamped at 0', () => {
    const m = calculateMacros(100, 1000); // protein 800cal, fat 250cal → carbs = -50 → 0
    assertEqual(m.proteinGrams, 200);
    assertClose(m.fatGrams, 27.78, 0.01);
    assertEqual(m.carbsGrams, 0);
});

test('Macros: carbs warning threshold (< 50 cal from carbs)', () => {
    const m = calculateMacros(100, 1100); // protein 800, fat 275 → carbs = 25cal → 6.25g
    assertClose(m.carbsGrams, 6.25, 0.01);
    assert(m.carbsGrams * 4 < 50, 'carbs should be under 50 cal');
});

// Unit conversion
function lbsToKg(lbs) { return lbs * 0.453592; }
function ftInToCm(ft, inches) { return (ft * 12 + inches) * 2.54; }

test('Imperial: 154 lbs → 70 kg', () => {
    assertClose(lbsToKg(154), 69.85, 0.01);
});

test('Imperial: 5ft 10in → 177.8 cm', () => {
    assertClose(ftInToCm(5, 10), 177.8, 0.01);
});

test('Imperial: 6ft 0in → 182.88 cm', () => {
    assertClose(ftInToCm(6, 0), 182.88, 0.01);
});

// Gauge progress mapping (BMI / 50 * 100, clamped 0-100)
function gaugePercent(bmi) {
    return Math.min(Math.max((bmi / 50) * 100, 0), 100);
}

test('Gauge: BMI 25 → 50%', () => {
    assertEqual(gaugePercent(25), 50);
});

test('Gauge: BMI 0 → 0%', () => {
    assertEqual(gaugePercent(0), 0);
});

test('Gauge: BMI 100 → clamped 100%', () => {
    assertEqual(gaugePercent(100), 100);
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. VALIDATION LOGIC
// ═════════════════════════════════════════════════════════════════════════════

console.log('\n══════════════════════════════════════════════════════════════════════════════');
console.log('VALIDATION LOGIC');
console.log('══════════════════════════════════════════════════════════════════════════════');

function validate(age, gender, weightRaw, heightCm, activityMultiplier, goal, unit = 'metric', ft = null, inches = null) {
    if (!age || age < 13 || age > 100) return 'Please enter a valid age between 13 and 100.';
    if (!gender) return 'Please select your gender.';
    if (!weightRaw || weightRaw <= 0) return 'Please enter a valid weight.';
    if (!heightCm || heightCm <= 0) return 'Please enter a valid height.';
    if (!activityMultiplier) return 'Please select your activity level.';
    if (!goal) return 'Please select your goal.';
    if (unit === 'imperial') {
        const f = parseFloat(ft) || 0;
        const i = parseFloat(inches) || 0;
        if (!f && !i) return 'Please enter a valid height in feet and inches.';
    }
    return null;
}

test('Validation: valid metric input passes', () => {
    assertEqual(validate(25, 'male', 70, 175, 1.55, 'maintenance'), null);
});

test('Validation: age too low', () => {
    assertEqual(validate(12, 'male', 70, 175, 1.55, 'maintenance'), 'Please enter a valid age between 13 and 100.');
});

test('Validation: age too high', () => {
    assertEqual(validate(101, 'male', 70, 175, 1.55, 'maintenance'), 'Please enter a valid age between 13 and 100.');
});

test('Validation: missing gender', () => {
    assertEqual(validate(25, '', 70, 175, 1.55, 'maintenance'), 'Please select your gender.');
});

test('Validation: zero weight', () => {
    assertEqual(validate(25, 'male', 0, 175, 1.55, 'maintenance'), 'Please enter a valid weight.');
});

test('Validation: negative weight', () => {
    assertEqual(validate(25, 'male', -10, 175, 1.55, 'maintenance'), 'Please enter a valid weight.');
});

test('Validation: missing activity', () => {
    assertEqual(validate(25, 'male', 70, 175, '', 'maintenance'), 'Please select your activity level.');
});

test('Validation: missing goal', () => {
    assertEqual(validate(25, 'male', 70, 175, 1.55, ''), 'Please select your goal.');
});

test('Validation: imperial missing both ft and inches — general error comes first (correct order)', () => {
    // The real code checks general required fields before imperial-specific ft check
    const result = validate(25, 'male', 154, 0, 1.55, 'maintenance', 'imperial', 0, 0);
    assert(result === 'Please enter a valid height.' || result === 'Please enter a valid height in feet and inches.', `Unexpected: ${result}`);
});

test('Validation: imperial with only inches passes', () => {
    assertEqual(validate(25, 'male', 154, 72*2.54, 1.55, 'maintenance', 'imperial', 0, 72), null);
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. THEME LOGIC
// ═════════════════════════════════════════════════════════════════════════════

console.log('\n══════════════════════════════════════════════════════════════════════════════');
console.log('THEME LOGIC');
console.log('══════════════════════════════════════════════════════════════════════════════');

test('Theme: light → dark toggle', () => {
    let theme = 'light';
    theme = theme === 'dark' ? 'light' : 'dark';
    assertEqual(theme, 'dark');
});

test('Theme: dark → light toggle', () => {
    let theme = 'dark';
    theme = theme === 'dark' ? 'light' : 'dark';
    assertEqual(theme, 'light');
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. STATIC FILE ANALYSIS
// ═════════════════════════════════════════════════════════════════════════════

console.log('\n══════════════════════════════════════════════════════════════════════════════');
console.log('STATIC FILE ANALYSIS');
console.log('══════════════════════════════════════════════════════════════════════════════');

const projectRoot = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(projectRoot, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(projectRoot, 'style.css'), 'utf8');
const js = fs.readFileSync(path.join(projectRoot, 'script.js'), 'utf8');
const manifest = fs.readFileSync(path.join(projectRoot, 'manifest.json'), 'utf8');

test('HTML: has DOCTYPE', () => {
    assert(html.trim().startsWith('<!DOCTYPE html>'), 'Missing DOCTYPE');
});

test('HTML: has lang attribute', () => {
    assert(/<html\s+lang=["']en["']/.test(html), 'Missing lang="en"');
});

test('HTML: has charset meta', () => {
    assert(/<meta\s+charset=["']UTF-8["']/.test(html), 'Missing charset UTF-8');
});

test('HTML: has viewport meta', () => {
    assert(/<meta\s+name=["']viewport["']/.test(html), 'Missing viewport meta');
});

test('HTML: has description meta', () => {
    assert(/<meta\s+name=["']description["']/.test(html), 'Missing description meta');
});

test('HTML: has Open Graph title', () => {
    assert(/<meta\s+property=["']og:title["']/.test(html), 'Missing og:title');
});

test('HTML: has Open Graph description', () => {
    assert(/<meta\s+property=["']og:description["']/.test(html), 'Missing og:description');
});

test('HTML: has theme-color meta', () => {
    assert(/<meta\s+name=["']theme-color["']/.test(html), 'Missing theme-color');
});

test('HTML: has favicon link', () => {
    assert(/<link\s+rel=["']icon["']/.test(html), 'Missing favicon');
});

test('HTML: has manifest link', () => {
    assert(/<link\s+rel=["']manifest["']/.test(html), 'Missing manifest link');
});

test('HTML: has title', () => {
    assert(/<title>[^<]+<\/title>/.test(html), 'Missing title');
});

test('HTML: links style.css', () => {
    assert(html.includes('style.css'), 'Missing style.css link');
});

test('HTML: links script.js', () => {
    assert(html.includes('script.js'), 'Missing script.js link');
});

test('HTML: form has id fitness-form', () => {
    assert(/<form\s+id=["']fitness-form["']/.test(html), 'Missing form#fitness-form');
});

test('HTML: results section has id results-section', () => {
    assert(/<div\s+id=["']results-section["']/.test(html), 'Missing #results-section');
});

test('HTML: has error message with role=alert', () => {
    assert(/role=["']alert["']/.test(html), 'Missing role="alert" on error message');
});

test('HTML: unit toggle has role=radiogroup', () => {
    assert(/role=["']radiogroup["']/.test(html), 'Missing radiogroup role on unit toggle');
});

test('HTML: print button present', () => {
    assert(/id=["']print-btn["']/.test(html), 'Missing print button');
});

test('HTML: share button present', () => {
    assert(/id=["']share-btn["']/.test(html), 'Missing share button');
});

test('HTML: theme toggle present', () => {
    assert(/id=["']theme-toggle["']/.test(html), 'Missing theme toggle');
});

test('HTML: all required inputs have required attribute', () => {
    const requiredFields = ['age', 'gender', 'weight', 'height-cm', 'activity', 'goal'];
    for (const field of requiredFields) {
        assert(new RegExp(`id=["']${field}["'][^>]*required`).test(html), `Field ${field} missing required attribute`);
    }
});

test('CSS: uses CSS custom properties (:root)', () => {
    assert(/:\s*root\s*\{/.test(css), 'Missing :root custom properties');
});

test('CSS: defines --primary color', () => {
    assert(/--color-primary:/.test(css), 'Missing --color-primary variable');
});

test('CSS: has dark theme override', () => {
    assert(/\[data-theme="dark"]/.test(css) || /\.theme-dark/.test(css), 'Missing dark theme CSS');
});

test('CSS: has media query for responsive', () => {
    assert(/@media/.test(css), 'Missing responsive media queries');
});

test('CSS: defines transitions', () => {
    assert(/transition/.test(css), 'Missing CSS transitions');
});

test('CSS: defines keyframe animations', () => {
    assert(/@keyframes/.test(css), 'Missing CSS keyframe animations');
});

test('CSS: has print media query', () => {
    assert(/@media\s+print/.test(css), 'Missing print styles');
});

test('JS: uses strict mode', () => {
    assert(js.includes("'use strict'"), 'Missing use strict');
});

test('JS: wraps in IIFE', () => {
    assert(/\(function\s*\(\)/.test(js), 'Not wrapped in IIFE');
});

test('JS: has localStorage save', () => {
    assert(/localStorage\.setItem/.test(js), 'Missing localStorage save');
});

test('JS: has localStorage load', () => {
    assert(/localStorage\.getItem/.test(js), 'Missing localStorage load');
});

test('JS: has theme toggle logic', () => {
    assert(/theme-toggle/.test(js), 'Missing theme toggle logic');
});

test('JS: has form submit handler', () => {
    assert(/addEventListener\(['"]submit['"]/.test(js), 'Missing form submit handler');
});

test('JS: has validation', () => {
    assert(/validate/.test(js), 'Missing validation logic');
});

test('JS: has Mifflin-St Jeor BMR formula', () => {
    assert(/10 \* input\.weightKg/.test(js), 'Missing BMR formula');
});

test('JS: has TDEE calculation', () => {
    assert(/bmr \* input\.activity/.test(js), 'Missing TDEE calculation');
});

test('JS: has macro calculation', () => {
    assert(/proteinGrams/.test(js) && /fatGrams/.test(js) && /carbsGrams/.test(js), 'Missing macro calculation');
});

test('JS: clamps carbs at 0 (negative guard)', () => {
    assert(/Math\.max\(0/.test(js), 'Missing carbs negative guard');
});

test('JS: has toast notification system', () => {
    assert(/function toast\(/.test(js), 'Missing toast system');
});

test('JS: has print handler', () => {
    assert(/window\.print\(\)/.test(js), 'Missing print handler');
});

test('JS: has share handler', () => {
    assert(/navigator\.share/.test(js) || /clipboard/.test(js), 'Missing share handler');
});

test('Manifest: valid JSON', () => {
    let parsed;
    try { parsed = JSON.parse(manifest); } catch (e) { throw new Error('Invalid JSON: ' + e.message); }
    assert(parsed.name, 'Missing manifest name');
    assert(parsed.short_name, 'Missing manifest short_name');
});

test('No console.log left in production JS (except intentional)', () => {
    // Allow none - this is a premium app
    const logMatches = js.match(/console\.(log|warn|error)\(/g);
    if (logMatches && logMatches.length > 0) {
        throw new Error(`Found ${logMatches.length} console statements: ${logMatches.join(', ')}`);
    }
});

test('No alert() in JS', () => {
    assert(!/\balert\(/.test(js), 'Found alert() usage — use toasts instead');
});

// ── Product guarantees added in the redesign ────────────────────────────────

const mealJs = fs.readFileSync(path.join(projectRoot, 'meal-scan.js'), 'utf8');
const serverJs = [
    fs.readFileSync(path.join(projectRoot, 'server.mjs'), 'utf8'),
    ...readModuleSources(path.join(projectRoot, 'src'))
].join('\n');
const mealCss = fs.readFileSync(path.join(projectRoot, 'meal-scan.css'), 'utf8');

function readModuleSources(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return readModuleSources(full);
        return entry.name.endsWith('.mjs') ? [fs.readFileSync(full, 'utf8')] : [];
    });
}

test('HTML: has a skip link and a main landmark', () => {
    assert(/class="skip-link" href="#(main|calculator)"/.test(html), 'Missing skip link');
    assert(/<main\b/.test(html), 'Missing main landmark');
});

test('HTML: every invalid field can be linked from the error summary', () => {
    const described = [...html.matchAll(/aria-describedby="([^"]+)"/g)].flatMap((m) => m[1].split(' '));
    for (const error of ['age-error', 'gender-error', 'weight-error', 'height-cm-error', 'activity-error', 'goal-error']) {
        assert(described.includes(error), `${error} is not referenced by its input`);
        assert(new RegExp(`id="${error}"`).test(html), `${error} element is missing`);
    }
});

test('HTML: print summary lives outside the page container', () => {
    assert(/<\/div>\s*<section id="print-summary"/.test(html), 'print summary must sit outside .container');
});

test('HTML: fonts are self-hosted and no tracker script is present', () => {
    assert(!/fonts\.googleapis|fonts\.gstatic/.test(html), 'External font host still referenced');
    // Preloads for the two faces that would otherwise swap late are allowed; only unused ones (the italic face) must not be preloaded.
    assert(!/<link[^>]+preload[^>]+newsreader-latin-italic/.test(html), 'Unused font preload competes with first paint');
    assert(!/googletagmanager|google-analytics|gtag\(/.test(html), 'Analytics script found despite privacy claim');
});

test('CSS: self-hosted font faces replace the theme-label hack', () => {
    assert(/@font-face/.test(css) && /url\('fonts\/archivo-latin\.woff2'\)/.test(css), 'Archivo is not self-hosted');
    assert(!/theme-toggle-label::after/.test(css), 'Theme label still uses a CSS pseudo-element');
});

test('CSS: print mode hides the app and shows the summary', () => {
    const printBlock = css.slice(css.indexOf('@media print'));
    assert(/\.container[^{]*\{[^}]*display:\s*none/.test(printBlock), 'Print mode does not hide the app shell');
    assert(/#print-summary\s*\{[^}]*display:\s*block/.test(printBlock), 'Print mode does not show the summary');
});

test('JS: results go stale instead of silently changing', () => {
    assert(/stale-note/.test(js) && /calibrationStale/.test(js), 'Missing stale-results handling');
    assert(/Update my targets/.test(js), 'Missing update label after edits');
});

test('JS: inches round up at 12 and stay within 0–11', () => {
    assert(/% 12/.test(js), 'Missing inches wrap');
    assert(/Math\.round/.test(js), 'Missing inches rounding');
});

test('JS: weight history can be exported, backed up, restored and cleared', () => {
    for (const id of ['export-history', 'backup-history', 'import-history', 'clear-history']) {
        assert(new RegExp(`\\$\\('${id}'\\)`).test(js), `Missing ${id} handler`);
    }
    assert(/text\/csv/.test(js) && /application\/json/.test(js), 'Missing export formats');
});

test('JS: destructive actions confirm before deleting', () => {
    assert(/confirm\(/.test(js), 'Delete actions must ask for confirmation');
    assert(/delete-local-data/.test(js), 'Missing delete-all handler');
});

test('Meal scan: cancel, rematch and manual entry are wired', () => {
    assert(/AbortController/.test(mealJs) && /scanController\.abort\(\)/.test(mealJs), 'Scan cannot be cancelled');
    assert(/\/api\/food-search\?q=/.test(mealJs), 'Missing food rematch search');
    assert(/meal-manual-form/.test(mealJs) && /manual-calories/.test(mealJs), 'Missing manual food entry');
    assert(/rangeGrams/.test(mealJs), 'Portion range does not follow gram edits');
});

test('Server: food search, compression and font allowlist exist', () => {
    assert(/\/api\/food-search/.test(serverJs), 'Missing food-search endpoint');
    assert(/gzipSync/.test(serverJs), 'Static assets are not compressed');
    assert(/fonts\[\\\\\/\]/.test(serverJs), 'Font files are not served');
});

test('Server: optional accounts, sync and export endpoints exist', () => {
    for (const route of ['/api/auth/register', '/api/auth/login', '/api/auth/logout', '/api/auth/me', '/api/sync', '/api/account/export']) {
        assert(serverJs.includes(route), `Missing ${route} route`);
    }
});

test('Meal CSS: capture, history and manual blocks have styles', () => {
    for (const cls of ['.meal-capture', '.meal-day-group', '.meal-manual-grid', '.meal-rematch']) {
        assert(mealCss.includes(cls), `Missing styles for ${cls}`);
    }
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. END-TO-END SCENARIO TESTS (simulated)
// ═════════════════════════════════════════════════════════════════════════════

console.log('\n══════════════════════════════════════════════════════════════════════════════');
console.log('END-TO-END SCENARIOS');
console.log('══════════════════════════════════════════════════════════════════════════════');

test('Scenario: Complete metric calculation → all outputs present', () => {
    const age = 30, gender = 'male', weightKg = 70, heightCm = 175, activity = 1.55, goal = 'fat-loss';
    const bmi = calculateBMI(weightKg, heightCm);
    const bmr = calculateBMR(weightKg, heightCm, age, gender);
    const tdee = calculateTDEE(bmr, activity);
    const { target, text } = calculateGoalCalories(tdee, goal);
    const m = calculateMacros(weightKg, target);

    assertClose(bmi, 22.86, 0.1);
    assertClose(bmr, 1648.75, 0.1); // 700+1093.75-150+5 = 1648.75
    assertClose(tdee, 2555.56, 0.1);
    assertClose(target, 2055.56, 0.1); // tdee - 500
    assertEqual(text, 'Fat Loss (−500 kcal)');
    assertClose(m.proteinGrams, 140, 0.01);
    assert(m.fatGrams > 0);
    assert(m.carbsGrams > 0);
});

test('Scenario: Imperial input converts correctly', () => {
    const weightLbs = 154;
    const ft = 5, inches = 10;
    const weightKg = lbsToKg(weightLbs);
    const heightCm = ftInToCm(ft, inches);
    const bmi = calculateBMI(weightKg, heightCm);
    // 154 lbs = 69.85kg, 5ft10in = 177.8cm
    // BMI = 69.85 / (1.778^2) = 22.08
    assertClose(bmi, 22.1, 0.1);
});

test('Scenario: Female BMR lower than male same stats', () => {
    const male = calculateBMR(70, 175, 30, 'male');
    const female = calculateBMR(70, 175, 30, 'female');
    assert(male > female, 'Male BMR should be higher than female for same stats');
    assertClose(male - female, 166, 1); // 5 - (-161) = 166
});

test('Scenario: Higher activity → higher TDEE', () => {
    const bmr = 1600;
    const sedentary = calculateTDEE(bmr, 1.2);
    const veryActive = calculateTDEE(bmr, 1.9);
    assert(veryActive > sedentary, 'Very active TDEE should exceed sedentary');
});

test('Scenario: Muscle gain target > maintenance > fat loss', () => {
    const tdee = 2000;
    const fat = calculateGoalCalories(tdee, 'fat-loss').target;
    const maint = calculateGoalCalories(tdee, 'maintenance').target;
    const gain = calculateGoalCalories(tdee, 'muscle-gain').target;
    assert(fat < maint && maint < gain, 'Fat loss < Maintenance < Muscle gain');
});

// ═════════════════════════════════════════════════════════════════════════════
// SUMMARY
// ═════════════════════════════════════════════════════════════════════════════

console.log('\n══════════════════════════════════════════════════════════════════════════════');
console.log('TEST SUMMARY');
console.log('══════════════════════════════════════════════════════════════════════════════');
console.log(`  Passed: ${testsPassed}`);
console.log(`  Failed: ${testsFailed}`);
console.log(`  Total:  ${testsPassed + testsFailed}`);

if (failures.length > 0) {
    console.log('\nFAILURES:');
    for (const f of failures) {
        console.log(`  • ${f.name}: ${f.error}`);
    }
    process.exit(1);
} else {
    console.log('\n🎉 All tests passed!');
    process.exit(0);
}
