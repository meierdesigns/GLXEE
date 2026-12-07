"use strict";

/**
 * Savegame on the local dev server (saves/universe.json), shared by every port / address on this machine.
 * Browser storage stays the working copy. This script runs before the game's managers:
 *  - first contact of an origin: its pilots that the server does not know are added to the server save;
 *  - afterwards the server save wins at page load, and every change is written back.
 * Without the dev server (deployed build, file://) it does nothing.
 */
(function () {
    if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return;
    if (navigator.webdriver || /Headless/.test(navigator.userAgent)) return;   // test browsers never touch the save

    var KEYS = ['vf_galaxies_v1', 'vf_planet_configs_v1', 'vf_custom_clusters_v1', 'vf_custom_patterns_v1',
        'vf_faction_state_v1', 'vf_profiles_v1', 'vf_daily_progress_v1'];
    var REV = 'vf_server_save_rev';
    var proto = Storage.prototype, set = proto.setItem, remove = proto.removeItem;
    var rev = 0, synced = '', timer = 0, stopped = false, busy = false;

    function snapshot() {
        var keys = {};
        KEYS.forEach(function (k) {
            var v = localStorage.getItem(k);
            if (v !== null) keys[k] = v;
        });
        return keys;
    }
    function pilots(keys) {
        try { return JSON.parse(keys.vf_profiles_v1).profiles || []; } catch (e) { return []; }
    }
    function warn(text) {
        console.warn('[server save] ' + text);
        var show = function () {
            var n = document.createElement('div');
            n.textContent = text + ' (click to hide)';
            n.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:100000;padding:8px 12px;background:#3a1414;color:#fff;border:1px solid #ff6a5d;font:13px monospace;cursor:pointer';
            n.onclick = function () { n.remove(); };
            document.body.appendChild(n);
        };
        if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
    }

    /** Synchronous on purpose: the save must be in place before the managers read storage. */
    function request(method, body) {
        var x = new XMLHttpRequest();
        x.open(method, '/__save', false);
        if (body) x.setRequestHeader('Content-Type', 'application/json');
        x.send(body || null);
        return x;
    }

    function handle(status, text, sent) {
        var res = {};
        try { res = JSON.parse(text); } catch (e) { /* not the dev server */ }
        if (status === 200 && res.ok) {
            rev = res.rev;
            synced = sent;
            set.call(localStorage, REV, String(rev));
        } else if (status === 409) {
            stopped = true;
            warn('Savegame was changed in another window or port. Reload this page, nothing more is saved from here.');
        } else {
            warn('Savegame could not be written to the server.');
        }
    }

    function push(sync) {
        clearTimeout(timer);
        timer = 0;
        if (stopped || (busy && !sync)) return;
        var keys = snapshot(), sent = JSON.stringify(keys);
        if (sent === synced) return;
        var body = JSON.stringify({ baseRev: rev, keys: keys });
        if (sync) {
            var x = request('POST', body);
            handle(x.status, x.responseText, sent);
            return;
        }
        busy = true;
        fetch('/__save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body })
            .then(function (r) { return r.text().then(function (t) { handle(r.status, t, sent); }); })
            .catch(function () { warn('Savegame server not reachable.'); })
            .then(function () { busy = false; if (JSON.stringify(snapshot()) !== synced) schedule(); });
    }
    function schedule() {
        if (!stopped && !timer) timer = setTimeout(function () { push(false); }, 800);
    }

    try {
        var got = request('GET');
        if (got.status !== 200) return;
        var server = JSON.parse(got.responseText);
        if (!server.ok) return;
        rev = server.rev;
        var local = snapshot();
        if (server.rev > 0) {
            var keys = server.keys;
            if (localStorage.getItem(REV) === null) {
                // First contact of this origin: keep pilots only it has.
                var theirs = pilots(keys), ids = theirs.map(function (p) { return p.id; });
                var extra = pilots(local).filter(function (p) { return ids.indexOf(p.id) < 0; });
                if (extra.length && !theirs.length) {
                    keys = local;
                } else if (extra.length) {
                    var merged = JSON.parse(keys.vf_profiles_v1);
                    merged.profiles = theirs.concat(extra);
                    keys = Object.assign({}, keys, { vf_profiles_v1: JSON.stringify(merged) });
                }
            }
            synced = JSON.stringify(server.keys);
            KEYS.forEach(function (k) {
                if (keys[k] !== undefined) set.call(localStorage, k, keys[k]);
                else remove.call(localStorage, k);
            });
            set.call(localStorage, REV, String(rev));
            if (keys !== server.keys) push(true);
            else synced = JSON.stringify(snapshot());
        } else if (pilots(local).length) {
            push(true);
        }
    } catch (e) {
        console.warn('[server save] off:', e);
        return;
    }

    proto.setItem = function (k, v) { var r = set.apply(this, arguments); if (this === localStorage && KEYS.indexOf(k) >= 0) schedule(); return r; };
    proto.removeItem = function (k) { var r = remove.apply(this, arguments); if (this === localStorage && KEYS.indexOf(k) >= 0) schedule(); return r; };
    window.addEventListener('pagehide', function () { if (timer || busy) push(true); });
    // An empty server save is only started once there is a pilot, so a fresh browser never claims it.
    var write = push;
    push = function (sync) { if (rev === 0 && !pilots(snapshot()).length) { timer = 0; return; } write(sync); };
}());
