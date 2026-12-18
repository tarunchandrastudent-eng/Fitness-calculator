/* Optional account: this browser stays the source of truth; the server only mirrors weigh-ins and meals. */
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const weightKey = 'fitcalc-weight-history';
    const mealKey = 'fitcalc-meal-log-v1';
    const metaKey = 'fitcalc-sync-meta';
    const weightPrefix = 'weight:';
    const mealPrefix = 'meal:';
    const batchLimit = 500;
    const maxRounds = 20;

    const statusEl = $('account-status');
    const form = $('account-form');
    const signedInBox = $('account-signed-in');
    const sessionList = $('account-session-list');
    let user = null;
    let meta = null;
    let storageFull = false;
    let syncing = false;
    let queued = false;
    let debounceTimer = null;
    let wasHidden = false;

    function safeGet(key) { try { return localStorage.getItem(key); } catch (_) { return null; } }
    function safeSet(key, value) { try { localStorage.setItem(key, value); return true; } catch (_) { return false; } }
    function safeRemove(key) { try { localStorage.removeItem(key); } catch (_) {} }

    function setStatus(message) { statusEl.textContent = message; }

    async function api(path, body) {
        const options = body === undefined
            ? { cache: 'no-store' }
            : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
        const response = await fetch(path, options);
        let data = null;
        try { data = await response.json(); } catch (_) {}
        if (!response.ok) throw new Error((data && data.error) || 'Something went wrong. Try again.');
        return data || {};
    }

    function readArray(key) {
        try {
            const stored = JSON.parse(safeGet(key) || '[]');
            return Array.isArray(stored) ? stored : [];
        } catch (_) { return []; }
    }
    function validWeight(entry) {
        return Boolean(entry) && Number.isFinite(Number(entry.kg)) && /^\d{4}-\d{2}-\d{2}$/.test(entry.date || '');
    }
    function validMeal(meal) {
        return Boolean(meal) && Boolean(meal.id) && Boolean(meal.date) && Array.isArray(meal.items);
    }

    // Sync bookkeeping lives outside the data arrays so existing renderers keep working.
    function loadMeta() {
        try {
            const stored = JSON.parse(safeGet(metaKey) || 'null');
            if (stored && typeof stored === 'object' && stored.entries && stored.seen && stored.seen.weights && stored.seen.meals) {
                // Null-prototype maps so a record id like __proto__ stays a plain key.
                stored.seen.weights = Object.assign(Object.create(null), stored.seen.weights);
                stored.seen.meals = Object.assign(Object.create(null), stored.seen.meals);
                return stored;
            }
        } catch (_) {}
        return null;
    }
    function saveMeta() {
        if (!meta) return false;
        const ok = safeSet(metaKey, JSON.stringify(meta));
        storageFull = !ok;
        return ok;
    }

    // Never stamp a change behind the server clock, so a slow device clock cannot lose an edit.
    function nextStamp() { return Math.max(Date.now(), (Number(meta.clock) || 0) + 1); }

    // upload: false keeps records already in this browser out of a different account.
    function baseline(email, upload) {
        const stamp = upload ? Date.now() : 0;
        meta = { user: email, cursor: 0, clock: 0, entries: {}, seen: { weights: Object.create(null), meals: Object.create(null) } };
        readArray(weightKey).forEach((entry) => {
            if (!validWeight(entry)) return;
            meta.seen.weights[entry.date] = Number(entry.kg);
            meta.entries[weightPrefix + entry.date] = { updatedAt: stamp, deleted: false, dirty: upload };
        });
        readArray(mealKey).forEach((meal) => {
            if (!validMeal(meal)) return;
            meta.seen.meals[meal.id] = JSON.stringify(meal);
            meta.entries[mealPrefix + meal.id] = { updatedAt: stamp, deleted: false, dirty: upload };
        });
        saveMeta();
    }

    function collectChanges() {
        if (!meta) return;
        const now = nextStamp();
        const weights = Object.create(null);
        const meals = Object.create(null);
        readArray(weightKey).forEach((entry) => {
            if (!validWeight(entry)) return;
            weights[entry.date] = Number(entry.kg);
            if (meta.seen.weights[entry.date] !== weights[entry.date]) {
                meta.entries[weightPrefix + entry.date] = { updatedAt: now, deleted: false, dirty: true };
            }
        });
        Object.keys(meta.seen.weights).forEach((date) => {
            if (!(date in weights)) meta.entries[weightPrefix + date] = { updatedAt: now, deleted: true, dirty: true };
        });
        readArray(mealKey).forEach((meal) => {
            if (!validMeal(meal)) return;
            const json = JSON.stringify(meal);
            meals[meal.id] = json;
            if (meta.seen.meals[meal.id] !== json) {
                meta.entries[mealPrefix + meal.id] = { updatedAt: now, deleted: false, dirty: true };
            }
        });
        Object.keys(meta.seen.meals).forEach((id) => {
            if (!(id in meals)) meta.entries[mealPrefix + id] = { updatedAt: now, deleted: true, dirty: true };
        });
        meta.seen = { weights, meals };
        saveMeta();
    }

    function pushPayload() {
        const weights = new Map();
        readArray(weightKey).forEach((entry) => { if (validWeight(entry)) weights.set(entry.date, entry); });
        const meals = new Map();
        readArray(mealKey).forEach((meal) => { if (validMeal(meal)) meals.set(meal.id, meal); });
        const changes = { weighIns: [], meals: [] };
        let more = false;
        Object.keys(meta.entries).forEach((key) => {
            const entry = meta.entries[key];
            if (!entry || !entry.dirty) return;
            if (key.indexOf(weightPrefix) === 0) {
                if (changes.weighIns.length >= batchLimit) { more = true; return; }
                const date = key.slice(weightPrefix.length);
                const record = weights.get(date);
                changes.weighIns.push(entry.deleted || !record
                    ? { date, deleted: true, updatedAt: entry.updatedAt }
                    : { date, kg: Number(record.kg), updatedAt: entry.updatedAt, deleted: false });
            } else if (key.indexOf(mealPrefix) === 0) {
                if (changes.meals.length >= batchLimit) { more = true; return; }
                const id = key.slice(mealPrefix.length);
                const record = meals.get(id);
                changes.meals.push(entry.deleted || !record
                    ? { id, deleted: true, updatedAt: entry.updatedAt }
                    : { id, date: record.date, title: record.title, items: record.items, updatedAt: entry.updatedAt, deleted: false });
            }
        });
        return { changes, more };
    }

    function applyChanges(response) {
        const changed = new Set();
        const weights = readArray(weightKey);
        const meals = readArray(mealKey);
        let weightsWritten = false;
        let mealsWritten = false;
        const incomingWeights = (response.changes && response.changes.weighIns) || [];
        const incomingMeals = (response.changes && response.changes.meals) || [];

        incomingWeights.forEach((incoming) => {
            if (!incoming || !/^\d{4}-\d{2}-\d{2}$/.test(incoming.date || '')) return;
            if (!Number.isInteger(incoming.updatedAt) || incoming.updatedAt <= 0) return;
            const key = weightPrefix + incoming.date;
            const local = meta.entries[key];
            if (local && local.updatedAt > incoming.updatedAt) return;
            meta.entries[key] = { updatedAt: incoming.updatedAt, deleted: Boolean(incoming.deleted), dirty: false };
            const index = weights.findIndex((entry) => entry && entry.date === incoming.date);
            if (incoming.deleted) {
                delete meta.seen.weights[incoming.date];
                if (index >= 0) { weights.splice(index, 1); weightsWritten = true; }
            } else if (Number.isFinite(Number(incoming.kg))) {
                const record = { date: incoming.date, kg: Number(incoming.kg) };
                if (index >= 0) weights[index] = record; else weights.push(record);
                weightsWritten = true;
                meta.seen.weights[incoming.date] = record.kg;
            }
        });

        incomingMeals.forEach((incoming) => {
            if (!incoming || typeof incoming.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(incoming.id)) return;
            if (!Number.isInteger(incoming.updatedAt) || incoming.updatedAt <= 0) return;
            const key = mealPrefix + incoming.id;
            const local = meta.entries[key];
            if (local && local.updatedAt > incoming.updatedAt) return;
            meta.entries[key] = { updatedAt: incoming.updatedAt, deleted: Boolean(incoming.deleted), dirty: false };
            const index = meals.findIndex((meal) => meal && meal.id === incoming.id);
            if (incoming.deleted) {
                delete meta.seen.meals[incoming.id];
                if (index >= 0) { meals.splice(index, 1); mealsWritten = true; }
            } else if (Array.isArray(incoming.items)) {
                const date = incoming.date || (index >= 0 ? meals[index].date : '');
                if (!date) return;
                const record = { id: incoming.id, date, title: incoming.title || 'Meal', items: incoming.items };
                if (index >= 0) meals[index] = record; else meals.push(record);
                mealsWritten = true;
                meta.seen.meals[incoming.id] = JSON.stringify(record);
            }
        });

        if (weightsWritten) { safeSet(weightKey, JSON.stringify(weights)); changed.add(weightKey); }
        if (mealsWritten) { safeSet(mealKey, JSON.stringify(meals)); changed.add(mealKey); }
        meta.cursor = Number.isFinite(Number(response.cursor)) ? Number(response.cursor) : meta.cursor;
        if (Number.isFinite(Number(response.serverTime))) meta.clock = Math.max(Number(meta.clock) || 0, Number(response.serverTime));
        saveMeta();
        return changed;
    }

    function notify(changed) {
        window.dispatchEvent(new Event('fitcalc:sync-applied'));
        changed.forEach((key) => window.dispatchEvent(new StorageEvent('storage', { key })));
    }

    async function sync() {
        if (!user || !meta) return;
        if (syncing) { queued = true; return; }
        if (!navigator.onLine) { setStatus('Offline — your changes are saved in this browser.'); return; }
        syncing = true;
        setStatus('Saving changes…');
        try {
            collectChanges();
            let rounds = 0;
            let repeat = true;
            while (repeat && rounds < maxRounds) {
                const pushed = pushPayload();
                const response = await api('/api/sync', { since: Number(meta.cursor) || 0, changes: pushed.changes });
                const changed = applyChanges(response);
                if (changed.size) notify(changed);
                repeat = Boolean(response.hasMore) || pushed.more;
                rounds += 1;
            }
            setStatus(storageFull ? 'Synced, but this browser is out of storage — sync may pause.' : 'Synced just now.');
        } catch (_) {
            setStatus(navigator.onLine
                ? 'Sync failed — your changes are saved in this browser and will retry.'
                : 'Offline — your changes are saved in this browser.');
        } finally {
            syncing = false;
            if (queued) { queued = false; sync(); }
        }
    }

    function showUser() {
        const signedIn = Boolean(user);
        signedInBox.classList.toggle('hidden', !signedIn);
        form.classList.toggle('hidden', signedIn);
        $('account-email-label').textContent = signedIn ? user.email : '';
        if (!signedIn) {
            sessionList.replaceChildren();
            const item = document.createElement('li');
            item.className = 'session-row session-muted';
            item.textContent = 'Open this section to see your sessions.';
            sessionList.append(item);
        }
    }

    function sessionDate(value) {
        const date = new Date(Number(value));
        return Number.isFinite(date.getTime()) ? date : null;
    }
    function renderSessions(sessions) {
        sessionList.replaceChildren();
        if (!sessions.length) {
            const item = document.createElement('li');
            item.className = 'session-row session-muted';
            item.textContent = 'No active sessions found.';
            sessionList.append(item);
            return;
        }
        sessions.forEach((session) => {
            const item = document.createElement('li');
            item.className = 'session-row';
            const label = document.createElement('span');
            const name = document.createElement('strong');
            name.textContent = session.current ? 'This device' : 'Signed-in device';
            label.append(name);
            if (session.current) {
                const badge = document.createElement('span');
                badge.className = 'session-current';
                badge.textContent = ' · current';
                label.append(badge);
            }
            const created = sessionDate(session.createdAt);
            const expires = sessionDate(session.expiresAt);
            const meta = document.createElement('time');
            meta.textContent = `${created ? `Started ${created.toLocaleString()}` : 'Start time unknown'}${expires ? ` · expires ${expires.toLocaleDateString()}` : ''}`;
            if (created) meta.dateTime = created.toISOString();
            item.append(label, meta);
            sessionList.append(item);
        });
    }
    async function loadSessions() {
        if (!user) return;
        try {
            const data = await api('/api/account/sessions');
            renderSessions(Array.isArray(data.sessions) ? data.sessions : []);
        } catch (error) {
            sessionList.replaceChildren();
            const item = document.createElement('li');
            item.className = 'session-row session-muted';
            item.textContent = error.message || 'Could not load sessions.';
            sessionList.append(item);
        }
    }

    async function startSession(nextUser) {
        user = nextUser;
        showUser();
        const stored = loadMeta();
        const hasLocal = readArray(weightKey).length > 0 || readArray(mealKey).length > 0;
        let notice = '';
        if (stored && stored.user === user.email) {
            meta = stored;
        } else if (hasLocal) {
            // Never upload existing local records into an account without asking,
            // even when the sync bookkeeping in localStorage is missing.
            const source = stored && stored.user ? `saved from ${stored.user}` : 'saved in this browser';
            const upload = window.confirm(`This browser already has weigh-ins or meals ${source}. Upload them to ${user.email}? Choose Cancel to keep them on this device only.`);
            baseline(user.email, upload);
            if (!upload) notice = 'Signed in. Records already in this browser were not uploaded to this account.';
        } else {
            baseline(user.email, true);
        }
        await sync();
        if (notice) setStatus(notice);
        loadSessions();
    }

    async function submitCredentials(path) {
        const email = $('account-email').value.trim();
        const password = $('account-password').value;
        if (!email || !password) {
            setStatus('Enter your email and password.');
            for (const control of [$('account-email'), $('account-password')]) {
                const empty = !control.value;
                control.setAttribute('aria-invalid', String(empty));
                if (empty) control.setAttribute('aria-describedby', 'account-status');
            }
            return;
        }
        const buttons = [$('account-sign-in'), $('account-register')];
        buttons.forEach((button) => { button.disabled = true; });
        try {
            const data = await api(path, { email, password });
            $('account-password').value = '';
            await startSession(data.user);
        } catch (error) {
            setStatus(error.message);
        } finally {
            buttons.forEach((button) => { button.disabled = false; });
        }
    }

    form.addEventListener('submit', (event) => {
        event.preventDefault();
        submitCredentials('/api/auth/login');
    });
    $('account-register').addEventListener('click', () => submitCredentials('/api/auth/register'));

    $('account-sync-now').addEventListener('click', () => sync());

    $('account-sessions').addEventListener('toggle', () => {
        if ($('account-sessions').open) loadSessions();
    });

    $('account-revoke-others').addEventListener('click', async () => {
        const button = $('account-revoke-others');
        button.disabled = true;
        try {
            const result = await api('/api/account/sessions/revoke-others', {});
            const count = Number(result.revoked) || 0;
            setStatus(count > 0 ? `Signed out ${count} other session${count === 1 ? '' : 's'}.` : 'No other sessions were signed in.');
            await loadSessions();
        } catch (error) {
            setStatus(error.message);
        } finally {
            button.disabled = false;
        }
    });

    $('account-sign-out').addEventListener('click', async () => {
        const button = $('account-sign-out');
        button.disabled = true;
        try {
            await api('/api/auth/logout', {});
        } catch (_) {
            // Keep the signed-in UI: the HttpOnly cookie is still live on the server.
            setStatus('Sign out failed — check your connection and try again.');
            button.disabled = false;
            return;
        }
        user = null;
        showUser();
        setStatus('Signed out. Everything stays in this browser.');
        button.disabled = false;
    });

    $('account-download').addEventListener('click', async () => {
        const button = $('account-download');
        button.disabled = true;
        try {
            const data = await api('/api/account/export');
            const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
            const link = document.createElement('a');
            link.href = url; link.download = 'fitcalc-cloud-copy.json'; link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setStatus('Cloud copy downloaded.');
        } catch (error) {
            setStatus(error.message);
        } finally {
            button.disabled = false;
        }
    });

    $('account-password-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const currentPassword = $('account-current-password').value;
        const newPassword = $('account-new-password').value;
        if (!currentPassword || newPassword.length < 10) {
            setStatus('Enter your current password and a new one of at least 10 characters.');
            return;
        }
        const button = $('account-change-password');
        button.disabled = true;
        try {
            await api('/api/auth/password', { currentPassword, newPassword });
            $('account-current-password').value = '';
            $('account-new-password').value = '';
            setStatus('Password changed. Other devices were signed out.');
            loadSessions();
        } catch (error) {
            setStatus(error.message);
        } finally {
            button.disabled = false;
        }
    });

    $('account-delete-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const password = $('account-delete-password').value;
        if (!password) { setStatus('Enter your password to delete the account.'); return; }
        if (!window.confirm('Delete your account and all synced data? This cannot be undone.')) return;
        const button = $('account-delete');
        button.disabled = true;
        try {
            await api('/api/auth/account/delete', { password });
            safeRemove(metaKey);
            meta = null;
            user = null;
            $('account-delete-password').value = '';
            showUser();
            setStatus('Account deleted. Data in this browser stays until you delete it.');
        } catch (error) {
            setStatus(error.message);
        } finally {
            button.disabled = false;
        }
    });

    window.addEventListener('fitcalc:data-changed', () => {
        if (!user) return;
        collectChanges();
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(sync, 800);
    });
    // A local wipe must not turn into delete tombstones for the account copy.
    window.addEventListener('fitcalc:local-data-cleared', () => {
        safeRemove(metaKey);
        meta = null;
        setStatus(user
            ? 'Local data deleted. Your account copy stays and will load again next visit.'
            : 'All local FitCalc data deleted.');
    });
    window.addEventListener('online', () => { if (user) sync(); });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) { wasHidden = true; return; }
        if (!wasHidden) return;
        wasHidden = false;
        if (user) sync();
    });

    // Ask who is signed in before touching sync state.
    api('/api/auth/me').then((data) => {
        if (data.user) return startSession(data.user);
        showUser();
        setStatus('Signed out. Everything stays in this browser.');
    }).catch(() => {
        showUser();
        setStatus('Couldn’t check your account — reload the page to try again.');
    });
})();
