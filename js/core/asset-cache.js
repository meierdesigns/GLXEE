"use strict";

/**
 * Boot asset cache: fetches every image once while the boot veil is up and keeps a reference,
 * so later screens paint from memory. URLs come from the stylesheets (exact ?v= stamps),
 * assets/asset-list.json and the faction manifests. window.vfAssetsReady resolves when done
 * or after MAX_WAIT_MS, whichever is first (loading then goes on in the background).
 */
(function () {
    const MAX_WAIT_MS = 5000;
    const PARALLEL = 6;
    const FACTIONS = ['terran', 'kronax', 'voidborn', 'pirate', 'machine'];
    const IMAGE = /\.(png|svg|jpe?g|webp)(\?|$)/i;
    const keep = (window.__vfAssetKeep = window.__vfAssetKeep || new Map());

    function cssUrls(rules, base, out) {
        Array.prototype.forEach.call(rules, function (rule) {
            if (rule.cssRules) cssUrls(rule.cssRules, base, out);
            const text = rule.style ? rule.style.cssText : '';
            const re = /url\(\s*(["']?)(?!data:|#)([^"')]+)\1\s*\)/g;
            let m;
            while ((m = re.exec(text))) {
                const url = new URL(m[2], base).href;
                // Only real art: some legacy rules point outside assets/ and would just 404.
                if (IMAGE.test(m[2]) && url.indexOf('/assets/') !== -1) out.add(url);
            }
        });
    }

    function json(path) {
        return fetch(path).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
    }

    async function collect() {
        const out = new Set();
        Array.prototype.forEach.call(document.styleSheets, function (sheet) {
            try { cssUrls(sheet.cssRules, sheet.href || document.baseURI, out); } catch (e) { /* cross-origin sheet */ }
        });
        const add = function (path) { if (IMAGE.test(path)) out.add(new URL(path, document.baseURI).href); };
        (await json('assets/asset-list.json')).forEach(add);
        await Promise.all(FACTIONS.map(async function (f) {
            const dir = 'assets/factions/' + f + '/';
            (await json(dir + 'manifest.json')).forEach(function (n) { add(dir + n); });
        }));
        return Array.from(out);
    }

    function fetchImage(url) {
        if (keep.has(url)) return Promise.resolve();
        return new Promise(function (resolve) {
            const img = new Image();
            keep.set(url, img);
            img.onload = img.onerror = resolve;
            img.src = url;
        });
    }

    async function warm() {
        const urls = await collect();
        let next = 0;
        async function worker() {
            while (next < urls.length) await fetchImage(urls[next++]);
        }
        await Promise.all(Array.from({ length: PARALLEL }, worker));
    }

    window.vfAssetsReady = new Promise(function (resolve) {
        function start() {
            setTimeout(resolve, MAX_WAIT_MS);
            warm().then(resolve, resolve);
        }
        // After `load`: app.css is attached and the boot requests are out of the way.
        if (document.readyState === 'complete') start();
        else window.addEventListener('load', start, { once: true });
    });
})();
