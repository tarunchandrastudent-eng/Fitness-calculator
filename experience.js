/* experience.js — FitCalc: progressive enhancement layer. Observes the existing UI only; owns exp-* nodes and data-exp-* attributes. */
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const docEl = document.documentElement;

    function el(tag, className) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        return node;
    }
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isImperial = () => { const button = $('btn-imperial'); return Boolean(button) && button.classList.contains('active'); };
    const fieldValue = (id) => { const node = $(id); return node ? node.value.trim() : ''; };

    function run(init) {
        try { init(); } catch (error) { console.warn('[fitcalc] feature failed', error); }
    }

    // 1. Theme: follow the OS until the user picks a theme, and crossfade the change.
    function initThemeObserver() {
        const choiceKey = 'fitcalc-theme-choice';
        let chosen = false;
        try { chosen = localStorage.getItem(choiceKey) === '1'; } catch (_) {}

        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        const followSystem = () => {
            if (chosen) return;
            const wanted = mq.matches ? 'dark' : 'light';
            if (docEl.dataset.theme !== wanted) {
                const toggle = $('theme-toggle');
                // Synthetic click: script.js flips and saves the theme, isTrusted=false keeps it unchosen.
                if (toggle) toggle.click();
            }
        };
        if (typeof mq.addEventListener === 'function') mq.addEventListener('change', followSystem);
        else if (typeof mq.addListener === 'function') mq.addListener(followSystem);

        let fadeTimer = 0;
        window.addEventListener('click', (event) => {
            const target = event.target;
            const toggle = target instanceof Element ? target.closest('#theme-toggle') : null;
            if (!toggle || !event.isTrusted) return;
            chosen = true;
            try { localStorage.setItem(choiceKey, '1'); } catch (_) {}
            if (reducedMotion()) return;
            clearTimeout(fadeTimer);
            docEl.classList.add('theme-fading');
            fadeTimer = setTimeout(() => docEl.classList.remove('theme-fading'), 420);
        }, true);
    }

    // 2. Elastic overscroll at the page edges (wheel and touch), transform on .container.
    function initElasticOverscroll() {
        const container = document.querySelector('.container');
        if (!container) return;
        if (!window.CSS || typeof window.CSS.supports !== 'function' || !window.CSS.supports('overscroll-behavior-y', 'none')) return;

        const MAX_TOP = 56;
        const MAX_BOTTOM = 28;
        const C = 0.55;
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

        let edge = '';          // active edge: 'top' | 'bottom' | ''
        let raw = 0;            // accumulated pull, 0..400
        let offset = 0;         // last painted translateY in px
        let returning = false;  // true while the spring-back transition runs
        let fallback = 0;
        let endHandler = null;
        let touch = null;

        const atTop = () => window.scrollY <= 0;
        const atBottom = () => window.scrollY + window.innerHeight >= docEl.scrollHeight - 1;
        const dim = () => Math.min(window.innerHeight, 800);
        const band = (pull, which) => {
            const d = dim();
            if (!(d > 0) || !(pull > 0)) return 0;
            const limit = which === 'top' ? MAX_TOP : MAX_BOTTOM;
            return Math.min(C * d * pull / (d + C * pull), limit);
        };
        // Inverse of band(), so an interrupted spring-back continues from the live offset.
        const rawFor = (px, which) => {
            const d = dim();
            if (!(px > 0) || !(d > px)) return 0;
            return clamp(px * d / (C * (d - px)), 0, 400);
        };

        function detachEnd() {
            if (!endHandler) return;
            container.removeEventListener('transitionend', endHandler);
            endHandler = null;
        }

        function paint(value) {
            const next = Number.isFinite(value) ? value : 0;
            clearTimeout(fallback);
            fallback = 0;
            detachEnd();
            returning = false;
            offset = next;
            if (!next) edge = '';
            container.classList.remove('is-elastic-returning');
            container.style.transform = next ? 'translate3d(0,' + next.toFixed(2) + 'px,0)' : '';
        }

        function liveOffset() {
            const current = getComputedStyle(container).transform;
            if (!current || current === 'none') return offset;
            try {
                const matrix = new DOMMatrixReadOnly(current);
                return Number.isFinite(matrix.m42) ? matrix.m42 : offset;
            } catch (_) { return offset; }
        }

        function interrupt() {
            if (!returning) return;
            const live = liveOffset();
            returning = false;
            clearTimeout(fallback);
            fallback = 0;
            detachEnd();
            container.classList.remove('is-elastic-returning');
            offset = live;
            container.style.transform = 'translate3d(0,' + live.toFixed(2) + 'px,0)';
            raw = rawFor(Math.abs(live), edge || 'top');
        }

        function release(animate) {
            raw = 0;
            if (!animate || reduce.matches || (!returning && !offset)) { paint(0); return; }
            if (returning) return;
            returning = true;
            container.classList.add('is-elastic-returning');
            container.style.transform = 'translate3d(0,0,0)';
            clearTimeout(fallback);
            fallback = setTimeout(() => { if (returning) paint(0); }, 520);
            endHandler = (event) => {
                if (event.target === container && event.propertyName === 'transform' && returning) paint(0);
            };
            container.addEventListener('transitionend', endHandler);
        }

        function blocked(target) {
            if (document.querySelector('dialog[open]')) return true;
            if (!(target instanceof Element)) return false;
            if (target.closest('input, textarea, select, [contenteditable]')) return true;
            for (let node = target; node && node !== document.body && node !== docEl; node = node.parentElement) {
                const overflowY = getComputedStyle(node).overflowY;
                if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 1) return true;
            }
            return false;
        }

        function onWheel(event) {
            if (event.ctrlKey || event.defaultPrevented || reduce.matches) return;
            let dy = event.deltaY;
            if (!dy || !Number.isFinite(dy)) return;
            if (event.deltaMode === 1) dy *= 16;
            else if (event.deltaMode === 2) dy *= window.innerHeight;
            if (!dy) return;

            const next = dy < 0 && atTop() ? 'top' : dy > 0 && atBottom() ? 'bottom' : '';
            if (!next) {
                if (returning || offset) release(true);
                return;
            }
            if (blocked(event.target)) return;
            event.preventDefault();
            if (returning) interrupt();
            if (edge && edge !== next) raw = 0;
            edge = next;
            raw = clamp(raw + clamp(Math.abs(dy), 0, 160) * 0.6, 0, 400);
            const pulled = band(raw, next);
            paint(next === 'top' ? pulled : -pulled);
        }

        function onTouchStart(event) {
            touch = null;
            if (reduce.matches || event.touches.length !== 1) return;
            if (blocked(event.target)) return;
            const top = atTop();
            const bottom = atBottom();
            if (!top && !bottom) return;
            const point = event.touches[0];
            touch = { top, bottom, startX: point.clientX, startY: point.clientY, lastY: point.clientY, edge: '', pulling: false };
        }

        function onTouchMove(event) {
            if (!touch || event.touches.length !== 1) return;
            const point = event.touches[0];
            if (!touch.edge) {
                const dx = point.clientX - touch.startX;
                const dy = point.clientY - touch.startY;
                if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
                if (Math.abs(dx) > Math.abs(dy)) { touch = null; return; }
                const next = dy > 0 ? 'top' : 'bottom';
                if (!touch[next]) { touch = null; return; }
                touch.edge = next;
                touch.lastY = touch.startY;
                if (returning) interrupt();
                if (edge !== next) raw = 0;
                edge = next;
                touch.pulling = true;
            }
            if (!touch.pulling) return;
            const step = point.clientY - touch.lastY;
            touch.lastY = point.clientY;
            if (!event.cancelable) { touch = null; release(true); return; }
            event.preventDefault();
            raw = clamp(raw + (touch.edge === 'top' ? step : -step), 0, 400);
            if (raw <= 0) { touch = null; release(false); return; }
            const pulled = band(raw, touch.edge);
            paint(touch.edge === 'top' ? pulled : -pulled);
        }

        function onTouchEnd() {
            if (!touch && !returning && !offset) return;
            touch = null;
            release(true);
        }

        function onScroll() {
            if (!edge || (!returning && !offset)) return;
            if ((edge === 'top' && !atTop()) || (edge === 'bottom' && !atBottom())) release(false);
        }

        function applyReduce() {
            docEl.classList.toggle('elastic-ready', !reduce.matches);
            if (reduce.matches) { touch = null; release(false); }
        }

        window.addEventListener('wheel', onWheel, { passive: false });
        window.addEventListener('touchstart', onTouchStart, { passive: true });
        window.addEventListener('touchmove', onTouchMove, { passive: false });
        window.addEventListener('touchend', onTouchEnd, { passive: true });
        window.addEventListener('touchcancel', onTouchEnd, { passive: true });
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', () => release(false), { passive: true });
        document.addEventListener('visibilitychange', () => { if (document.hidden) release(false); });
        if (typeof reduce.addEventListener === 'function') reduce.addEventListener('change', applyReduce);
        else if (typeof reduce.addListener === 'function') reduce.addListener(applyReduce);
        applyReduce();
    }

    // 3. Scroll progress hairline at the end of <body>.
    function initScrollProgress() {
        const bar = el('div', 'exp-scroll-progress');
        bar.id = 'exp-scroll-progress';
        bar.setAttribute('aria-hidden', 'true');
        const fill = el('span');
        fill.id = 'exp-scroll-progress-fill';
        bar.appendChild(fill);
        document.body.appendChild(bar);

        let frame = 0;
        const update = () => {
            frame = 0;
            const max = Math.max(1, docEl.scrollHeight - window.innerHeight);
            const progress = clamp(window.scrollY / max, 0, 1);
            fill.style.transform = 'scaleX(' + progress + ')';
        };
        const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
        window.addEventListener('scroll', schedule, { passive: true });
        window.addEventListener('resize', schedule, { passive: true });
        update();
    }

    // Shared predicates mirroring script.js validateFields; optional fields are valid only when non-empty and in range.
    function getValidityMap() {
        const imperial = isImperial();
        const map = {
            age: false, sex: false, weight: false, heightMetric: false, heightImperial: false,
            activity: false, goal: false, bodyFat: false, waist: false
        };

        const age = fieldValue('age');
        if (age) { const n = Number(age); map.age = Number.isInteger(n) && n >= 18 && n <= 100; }

        const gender = $('gender');
        map.sex = Boolean(gender) && (gender.value === 'male' || gender.value === 'female');

        const weight = fieldValue('weight');
        if (weight) { const n = Number(weight); map.weight = Number.isFinite(n) && (imperial ? n >= 66 && n <= 660 : n >= 30 && n <= 300); }

        const heightCm = fieldValue('height-cm');
        if (heightCm) { const n = Number(heightCm); map.heightMetric = Number.isFinite(n) && n >= 100 && n <= 250; }

        const feet = fieldValue('height-ft');
        const inches = fieldValue('height-in');
        let feetOk = false;
        if (feet) { const f = Number(feet); feetOk = Number.isInteger(f) && f >= 3 && f <= 8; }
        let inchesOk = true;
        if (inches) { const i = Number(inches); inchesOk = Number.isInteger(i) && i >= 0 && i <= 11; }
        if (feetOk && inchesOk) {
            const totalCm = ((Number(feet) || 0) * 12 + (Number(inches) || 0)) * 2.54;
            map.heightImperial = totalCm >= 100 && totalCm <= 250;
        }

        const activity = $('activity');
        map.activity = Boolean(activity) && Number.isFinite(Number(activity.value)) && Number(activity.value) >= 1.2;

        const goal = $('goal');
        map.goal = Boolean(goal) && ['fat-loss', 'maintenance', 'muscle-gain'].includes(goal.value);

        const bodyFat = fieldValue('body-fat');
        if (bodyFat) { const n = Number(bodyFat); map.bodyFat = Number.isFinite(n) && n >= 3 && n <= 70; }

        const waist = fieldValue('waist');
        if (waist) { const n = Number(waist); map.waist = Number.isFinite(n) && (imperial ? n >= 16 && n <= 79 : n >= 40 && n <= 200); }

        return map;
    }

    // 4. Form completion meter (6 required details).
    function initCompletionMeter() {
        const form = $('fitness-form');
        const actions = form ? form.querySelector('.form-actions') : null;
        if (!form || !actions || !actions.parentNode) return;

        const meter = el('div', 'exp-completion');
        meter.id = 'exp-completion';
        const text = el('p', 'exp-completion-text');
        text.id = 'exp-completion-text';
        text.setAttribute('role', 'status');
        text.setAttribute('aria-live', 'polite');
        text.setAttribute('aria-atomic', 'true');
        text.textContent = '0 of 6 details filled';
        const track = el('div', 'exp-completion-track');
        track.setAttribute('aria-hidden', 'true');
        const fill = el('span', 'exp-completion-fill');
        fill.id = 'exp-completion-fill';
        track.appendChild(fill);
        meter.append(text, track);
        actions.parentNode.insertBefore(meter, actions);

        function update() {
            const map = getValidityMap();
            const heightOk = isImperial() ? map.heightImperial : map.heightMetric;
            const count = (map.age ? 1 : 0) + (map.sex ? 1 : 0) + (map.weight ? 1 : 0)
                + (heightOk ? 1 : 0) + (map.activity ? 1 : 0) + (map.goal ? 1 : 0);
            const label = count + ' of 6 details filled';
            if (text.textContent !== label) text.textContent = label;
            fill.style.transform = 'scaleX(' + (count / 6) + ')';
            meter.dataset.filled = String(count);
            if (count === 6) meter.dataset.complete = 'true';
            else delete meter.dataset.complete;
        }

        let timer = 0;
        const debounced = () => { clearTimeout(timer); timer = setTimeout(update, 120); };
        const immediate = () => { clearTimeout(timer); timer = 0; update(); };

        form.addEventListener('input', debounced);
        form.addEventListener('change', immediate);
        form.addEventListener('focusout', immediate);
        form.addEventListener('reset', () => { clearTimeout(timer); setTimeout(immediate, 0); });
        const unitToggle = $('unit-toggle');
        if (unitToggle) {
            unitToggle.addEventListener('click', immediate);
            unitToggle.addEventListener('keydown', immediate);
        }
        window.addEventListener('fitcalc:targets-updated', immediate);
        update();
    }

    // 5. Live field validation ticks (valid-only, never error UI).
    function initValidationTicks() {
        const form = $('fitness-form');
        if (!form) return;
        const age = $('age');
        const sex = $('sex-options');
        const weight = $('weight');
        const groups = [
            ['age', age && age.closest('.input-group')],
            ['sex', sex && sex.closest('.input-group')],
            ['weight', weight && weight.closest('.input-group')],
            ['heightMetric', $('height-group-metric')],
            ['heightImperial', $('height-group-imperial')],
            ['activity', $('activity-group')],
            ['goal', $('goal-group')],
            ['bodyFat', $('body-fat-group')],
            ['waist', $('waist-group')]
        ];

        function update() {
            const map = getValidityMap();
            groups.forEach(([key, group]) => {
                if (!group) return;
                if (map[key]) group.dataset.expValid = 'true';
                else delete group.dataset.expValid;
            });
        }

        let timer = 0;
        const debounced = () => { clearTimeout(timer); timer = setTimeout(update, 150); };
        const immediate = () => { clearTimeout(timer); timer = 0; update(); };

        form.addEventListener('input', debounced);
        form.addEventListener('change', immediate);
        form.addEventListener('focusout', immediate);
        form.addEventListener('reset', () => { clearTimeout(timer); setTimeout(immediate, 0); });
        const unitToggle = $('unit-toggle');
        if (unitToggle) {
            unitToggle.addEventListener('click', immediate);
            unitToggle.addEventListener('keydown', immediate);
        }
        window.addEventListener('fitcalc:targets-updated', immediate);
        update();
    }

    // 6. Live BMI state attribute, mirrored from #live-bmi text.
    function initLiveBmiState() {
        const output = $('live-bmi');
        if (!output) return;
        const sync = () => {
            const text = output.textContent || '';
            let state = '';
            if (text.includes('Well above')) state = 'obese';
            else if (text.includes('Above typical')) state = 'high';
            else if (text.includes('Within typical')) state = 'normal';
            else if (text.includes('Below typical')) state = 'low';
            if (state) output.dataset.expState = state;
            else delete output.dataset.expState;
        };
        new MutationObserver(sync).observe(output, { childList: true, characterData: true, subtree: true });
        sync();
    }

    // 7. Meal scan and barcode progress + scan skeleton (observers only).
    function buildProgress(id, message) {
        const box = el('div', 'exp-progress hidden');
        box.id = id;
        box.setAttribute('aria-hidden', 'true');
        const head = el('div', 'exp-progress-head');
        const text = el('span', 'exp-progress-text');
        text.textContent = message;
        head.appendChild(text);
        const track = el('div', 'exp-indeterminate');
        track.setAttribute('aria-hidden', 'true');
        track.appendChild(el('span'));
        box.append(head, track);
        return box;
    }

    function initScanFeedback() {
        const actions = document.querySelector('.meal-capture-details .meal-scan-actions');
        const scanForm = $('meal-scan-form');
        const scanButton = $('meal-scan-button');
        const analysis = $('meal-analysis');
        const barcodeForm = $('meal-barcode-form');
        const mealStatus = $('meal-service-status');

        let scanProgress = null;
        let skeleton = null;
        let barcodeProgress = null;

        if (actions && actions.parentNode) {
            scanProgress = buildProgress('exp-scan-progress', 'Reading the photo and matching foods…');
            actions.parentNode.insertBefore(scanProgress, actions.nextSibling);
        }
        if (scanForm && scanForm.parentNode) {
            skeleton = el('div', 'exp-meal-skeleton hidden');
            skeleton.id = 'exp-meal-skeleton';
            skeleton.setAttribute('aria-hidden', 'true');
            for (let i = 0; i < 3; i += 1) {
                const row = el('div', 'exp-sk-item');
                row.append(el('span', 'exp-skeleton exp-sk-name'), el('span', 'exp-skeleton exp-sk-amt'), el('span', 'exp-skeleton exp-sk-kcal'));
                skeleton.appendChild(row);
            }
            scanForm.parentNode.insertBefore(skeleton, scanForm.nextSibling);
        }
        if (barcodeForm && barcodeForm.parentNode) {
            barcodeProgress = buildProgress('exp-barcode-progress', 'Looking up the package label…');
            barcodeForm.parentNode.insertBefore(barcodeProgress, barcodeForm.nextSibling);
        }

        if (scanButton && (scanProgress || skeleton)) {
            const syncScan = () => {
                const busy = scanButton.getAttribute('aria-busy') === 'true';
                const analysisHidden = !analysis || analysis.classList.contains('hidden');
                if (scanProgress) scanProgress.classList.toggle('hidden', !busy);
                if (skeleton) skeleton.classList.toggle('hidden', !(busy && analysisHidden));
            };
            new MutationObserver(syncScan).observe(scanButton, { attributes: true, attributeFilter: ['aria-busy', 'disabled'] });
            if (analysis) new MutationObserver(syncScan).observe(analysis, { attributes: true, attributeFilter: ['class'] });
            syncScan();
        }
        if (barcodeProgress && mealStatus) {
            const syncBarcode = () => {
                const looking = (mealStatus.textContent || '').includes('Looking up this barcode');
                barcodeProgress.classList.toggle('hidden', !looking);
            };
            new MutationObserver(syncBarcode).observe(mealStatus, { childList: true, characterData: true, subtree: true });
            syncBarcode();
        }
    }

    // 8. Account pending states: initial status busy flag and per-button aria-busy mirrors.
    function initAccountPending() {
        const status = $('account-status');
        const syncStatus = () => {
            if (!status) return;
            const text = status.textContent.trim();
            if (text !== 'Checking your account…') status.removeAttribute('aria-busy');
            const syncNow = $('account-sync-now');
            if (!syncNow) return;
            if (text === 'Saving changes…') syncNow.setAttribute('aria-busy', 'true');
            else syncNow.removeAttribute('aria-busy');
        };
        if (status) {
            new MutationObserver(syncStatus).observe(status, { childList: true, characterData: true, subtree: true });
            syncStatus();
        }

        const pendingIds = ['account-sign-in', 'account-register', 'account-sign-out', 'account-download', 'account-revoke-others', 'account-change-password', 'account-delete'];
        pendingIds.forEach((id) => {
            const button = $(id);
            if (!button) return;
            const syncButton = () => {
                if (button.disabled) button.setAttribute('aria-busy', 'true');
                else button.removeAttribute('aria-busy');
            };
            new MutationObserver(syncButton).observe(button, { attributes: true, attributeFilter: ['disabled'] });
            syncButton();
        });
    }

    // 9. Sessions skeleton while account.js fetches the list.
    function initSessionsSkeleton() {
        const details = $('account-sessions');
        const list = $('account-session-list');
        if (!details || !list) return;

        let sentinel = null;
        let observer = null;
        let timer = 0;
        function cleanup() {
            clearTimeout(timer);
            timer = 0;
            if (observer) { observer.disconnect(); observer = null; }
            list.removeAttribute('aria-busy');
            sentinel = null;
        }

        details.addEventListener('toggle', () => {
            if (!details.open) return;
            cleanup();
            list.setAttribute('aria-busy', 'true');
            list.replaceChildren();
            for (let i = 0; i < 2; i += 1) {
                const row = el('li', 'session-row exp-skeleton-row');
                row.setAttribute('aria-hidden', 'true');
                row.append(el('span', 'exp-skeleton exp-sk-40'), el('span', 'exp-skeleton exp-sk-25'));
                list.appendChild(row);
            }
            sentinel = list.firstElementChild;
            if (!sentinel) { cleanup(); return; }
            observer = new MutationObserver(() => {
                if (sentinel && sentinel.isConnected) return;
                cleanup();
            });
            observer.observe(list, { childList: true });
            timer = setTimeout(cleanup, 8000);
        });
    }

    // 10. Password strength meters (register form when creating an account, and change-password form).
    function initPasswordMeters() {
        const registerInput = $('account-password');
        const changeInput = $('account-new-password');
        if (!registerInput && !changeInput) return;

        function buildMeter(id, input) {
            const group = input.closest('.input-group');
            if (!group) return null;
            const wrap = el('div', 'exp-strength hidden');
            wrap.id = id;
            wrap.dataset.score = '0';
            const bars = el('div', 'exp-strength-bars');
            bars.setAttribute('aria-hidden', 'true');
            for (let i = 0; i < 4; i += 1) bars.appendChild(el('span'));
            const text = el('p', 'exp-strength-text');
            text.setAttribute('role', 'status');
            text.setAttribute('aria-live', 'polite');
            text.setAttribute('aria-atomic', 'true');
            const prefix = el('span', 'visually-hidden');
            prefix.textContent = 'Password strength: ';
            const label = el('span');
            label.dataset.expLabel = '';
            label.textContent = 'Weak';
            text.append(prefix, label);
            wrap.append(bars, text);
            const hint = group.querySelector('.field-hint');
            if (hint) hint.parentNode.insertBefore(wrap, hint.nextSibling);
            else group.appendChild(wrap);
            return { wrap, label };
        }

        const registerMeter = registerInput ? buildMeter('exp-strength-register', registerInput) : null;
        const changeMeter = changeInput ? buildMeter('exp-strength-change', changeInput) : null;
        if (!registerMeter && !changeMeter) return;

        const labels = ['Weak', 'Weak', 'Fair', 'Good', 'Strong'];
        function scorePassword(value) {
            if (value.length < 10) return 0;
            let score = 1;
            if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
            if (/\d/.test(value)) score += 1;
            if (/[^A-Za-z0-9\s]/.test(value)) score += 1;
            return score;
        }
        function apply(meter, value, visible) {
            const score = visible ? scorePassword(value) : 0;
            meter.wrap.classList.toggle('hidden', !visible);
            meter.wrap.dataset.score = String(score);
            const label = labels[score];
            if (meter.label.textContent !== label) meter.label.textContent = label;
        }

        let registerIntent = false;
        function refresh() {
            if (registerMeter && registerInput) apply(registerMeter, registerInput.value, registerIntent && registerInput.value !== '');
            if (changeMeter && changeInput) apply(changeMeter, changeInput.value, changeInput.value !== '');
        }

        if (registerMeter && registerInput) registerInput.addEventListener('input', refresh);
        if (changeMeter && changeInput) changeInput.addEventListener('input', refresh);
        const registerButton = $('account-register');
        if (registerButton) registerButton.addEventListener('click', () => { registerIntent = true; refresh(); });
        const accountForm = $('account-form');
        if (accountForm) accountForm.addEventListener('submit', () => { registerIntent = false; refresh(); });
        const signOutButton = $('account-sign-out');
        if (signOutButton) signOutButton.addEventListener('click', () => { registerIntent = false; refresh(); });
        refresh();
    }

    // 11. Meal notes character counter.
    function initNotesCounter() {
        const notes = $('meal-notes');
        if (!notes) return;
        let help = notes.nextElementSibling;
        while (help && !help.classList.contains('meal-help')) help = help.nextElementSibling;
        if (!help) return;
        help.classList.add('exp-notes-help');
        const counter = el('span', 'exp-counter');
        counter.id = 'exp-notes-count';
        counter.setAttribute('aria-hidden', 'true');
        counter.textContent = '0 / 280';
        help.appendChild(counter);

        function update() {
            const length = notes.value.length;
            counter.textContent = length + ' / 280';
            counter.classList.toggle('is-near', length >= 260);
        }
        notes.addEventListener('input', update);
        const mealStatus = $('meal-service-status');
        if (mealStatus) new MutationObserver(update).observe(mealStatus, { childList: true, characterData: true, subtree: true });
        update();
    }

    run(initThemeObserver);
    run(initElasticOverscroll);
    run(initScrollProgress);
    run(initCompletionMeter);
    run(initValidationTicks);
    run(initLiveBmiState);
    run(initScanFeedback);
    run(initAccountPending);
    run(initSessionsSkeleton);
    run(initPasswordMeters);
    run(initNotesCounter);
})();
