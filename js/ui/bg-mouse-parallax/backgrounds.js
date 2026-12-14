"use strict";
/**
 * VFBgMouseParallax: background layer painting and crossfades.
 * Shared between the files in bg-mouse-parallax/ via VFBgMouseParallaxParts.
 */
(function (global) {
    var BG = global.VFBgMouseParallaxParts = global.VFBgMouseParallaxParts || {};
    var parallax = BG.parallax;
    var isHostVisible = BG.isHostVisible;

    var FADE_MS = 420;
    /** Last fully painted BG — used to crossfade across screen handoffs (no black gap). */
    var lastPaintedBg = { img: '', bgColor: '#000' };
    var stageBackdrop = null;

    function ensureStageBackdrop() {
        if (stageBackdrop && stageBackdrop.isConnected) return stageBackdrop;
        stageBackdrop = document.getElementById('vf-bg-stage-backdrop');
        if (!stageBackdrop) {
            stageBackdrop = document.createElement('div');
            stageBackdrop.id = 'vf-bg-stage-backdrop';
            stageBackdrop.setAttribute('aria-hidden', 'true');
            document.documentElement.appendChild(stageBackdrop);
        }
        return stageBackdrop;
    }

    // The page layer behind the bezel shows the FACTION backdrop (the background of <html>, assets/factions/<id>/gui.css),
    // moved by the mouse parallax. The screens' own backgrounds stay inside their screens.
    var COPY = ['backgroundImage', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat', 'backgroundColor'];
    var copied = '';
    function setStageBackdrop() {
        var layer = ensureStageBackdrop();
        var cs = getComputedStyle(document.documentElement);
        var sig = COPY.map(function (k) { return cs[k]; }).join('|');
        if (sig === copied && !layer.hidden) return;
        copied = sig;
        var next = {};
        COPY.forEach(function (k) { next[k] = cs[k]; });
        // Swap only once the new art is decoded, then fade the old picture out over it.
        preloadBg(next.backgroundImage, 2000).then(function () {
            if (copied !== sig) return;                     // a newer faction replaced this one while it loaded
            if (!layer.hidden && layer.style.backgroundImage) fadeOutOld(layer);
            COPY.forEach(function (k) { layer.style[k] = next[k]; });
            layer.hidden = !next.backgroundImage || next.backgroundImage === 'none';
            document.documentElement.toggleAttribute('data-vf-stage-backdrop', !layer.hidden);
        });
    }
    /** The picture shown so far, laid over the layer (it moves with it) and faded away. */
    function fadeOutOld(layer) {
        var old = document.createElement('div');
        old.style.cssText = 'position:absolute;inset:0;transition:opacity ' + FADE_MS + 'ms ease';
        COPY.forEach(function (k) { old.style[k] = layer.style[k]; });
        layer.appendChild(old);
        void old.offsetWidth;
        old.style.opacity = '0';
        setTimeout(function () { old.remove(); }, FADE_MS + 60);
    }
    // Follows a faction change at once, and the stylesheet that arrives after the first paint.
    new MutationObserver(setStageBackdrop).observe(document.documentElement, { attributes: true, attributeFilter: ['data-faction', 'data-vf-faction', 'data-pf'] });
    window.addEventListener('load', setStageBackdrop);
    setInterval(function () { if (!document.hidden) setStageBackdrop(); }, 1000);

    function getPrimaryBase(host) {
        return host.querySelector(':scope > .vf-bg-parallax-base:not(.is-incoming)')
            || host.querySelector(':scope > .vf-bg-parallax-base');
    }

    function clearIncoming(host) {
        var list = host.querySelectorAll(':scope > .vf-bg-parallax-base.is-incoming');
        for (var i = 0; i < list.length; i++) {
            var el = list[i];
            if (el._vfFadeTimer) {
                clearTimeout(el._vfFadeTimer);
                el._vfFadeTimer = 0;
            }
            el.remove();
        }
    }

    function rememberBg(img, bgColor) {
        if (!img || img === 'none') return;
        lastPaintedBg.img = img;
        lastPaintedBg.bgColor = bgColor || '#000';
    }

    function paintBaseInstant(base, img, bgColor) {
        if (!base) return;
        base.style.transition = 'none';
        base.style.opacity = '1';
        base.style.backgroundImage = img;
        base.style.backgroundColor = bgColor;
        void base.offsetWidth;
        base.style.transition = '';
    }

    /**
     * Read cascade BG without toggling vf-bg-parallax-ready
     * (toggling ready paints ::before = hard snap).
     */
    var bgReadCache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
    function readHostBackground(host) {
        // Each read inserts a probe and forces a style recalc; one faction switch asks the same host several times in a row.
        var R = document.documentElement, bz = document.getElementById('vf-bezel');
        var sig = [host.className, host.dataset && host.dataset.hsTab, R.getAttribute('data-pf'), R.getAttribute('data-vf-faction'), R.getAttribute('data-faction'), bz && bz.getAttribute('data-faction')].join('|');
        var now = performance.now(), hit = bgReadCache && bgReadCache.get(host);
        if (hit && hit.sig === sig && now - hit.t < 1000) return { img: hit.v.img, bgColor: hit.v.bgColor };
        var v = readHostBackgroundNow(host);
        if (bgReadCache) bgReadCache.set(host, { sig: sig, t: now, v: v });
        return v;
    }
    function readHostBackgroundNow(host) {
        var probe = document.createElement('div');
        var cls = String(host.className || '')
            .replace(/\bvf-bg-parallax-host\b/g, '')
            .replace(/\bvf-bg-parallax-ready\b/g, '')
            .replace(/\bhidden\b/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        probe.className = cls;
        if (host.dataset && host.dataset.hsTab) {
            probe.dataset.hsTab = host.dataset.hsTab;
        }
        probe.setAttribute('aria-hidden', 'true');
        probe.setAttribute('data-vf-bg-probe', '1');
        probe.style.cssText = [
            'position:fixed',
            'left:-99999px',
            'top:0',
            'width:16px',
            'height:16px',
            'pointer-events:none',
            'visibility:hidden',
            'opacity:0',
            'z-index:-9999',
            'display:block'
        ].join(';');
        document.body.appendChild(probe);

        var cs = getComputedStyle(probe);
        var img = cs.backgroundImage;
        var bgColor = cs.backgroundColor || '#000';
        if (probe.parentNode) probe.parentNode.removeChild(probe);

        if ((!img || img === 'none') && host.parentNode) {
            // Rules that need the host's context: probe as its sibling instead of toggling the host (no ::before snap).
            var sib = probe.cloneNode(false);
            host.parentNode.insertBefore(sib, host);
            var cs2 = getComputedStyle(sib);
            img = cs2.backgroundImage;
            bgColor = cs2.backgroundColor || bgColor;
            sib.remove();
        }
        if (!img || img === 'none') {
            var hadReady = host.classList.contains('vf-bg-parallax-ready');
            if (hadReady) host.classList.remove('vf-bg-parallax-ready');
            cs = getComputedStyle(host);
            img = cs.backgroundImage;
            bgColor = cs.backgroundColor || bgColor;
            if (hadReady) host.classList.add('vf-bg-parallax-ready');
        }

        return { img: img, bgColor: bgColor };
    }

    /** Decoded-image cache: a CSS background whose PNG is still loading paints its fallback layer (the shared room) first. */
    var decoded = {};
    function bgUrls(img) {
        var out = [], re = /url\(\s*["']?([^"')]+)["']?\s*\)/g, m;
        while ((m = re.exec(String(img || '')))) out.push(m[1]);
        return out;
    }
    function preloadUrl(u) {
        if (decoded[u]) return decoded[u];
        decoded[u] = new Promise(function (res) {
            var im = new Image();
            im.onload = im.onerror = function () { res(); };
            im.src = u;
            if (im.decode) im.decode().then(res, res);
            (window.vfBgKeep = window.vfBgKeep || []).push(im);
        });
        return decoded[u];
    }
    /** Resolves once every image of a background-image value is decoded (or after maxMs, never blocking longer). */
    function preloadBg(img, maxMs) {
        var urls = bgUrls(img);
        if (!urls.length) return Promise.resolve();
        return Promise.race([
            Promise.all(urls.map(preloadUrl)),
            new Promise(function (res) { setTimeout(res, maxMs || 700); })
        ]);
    }

    function crossfadeTo(host, base, img, bgColor, ready) {
        if (!ready) {
            host._vfPendingBg = img;
            preloadBg(img).then(function () {
                if (host._vfPendingBg !== img) return;     // a newer target replaced this one while it loaded
                host._vfPendingBg = '';
                crossfadeTo(host, base, img, bgColor, true);
            });
            return;
        }
        var existingIn = host.querySelector(':scope > .vf-bg-parallax-base.is-incoming');
        if (existingIn) {
            if (existingIn.style.backgroundImage === img) {
                // Already fading to this target — don't restart (would stick at 0).
                return;
            }
            clearIncoming(host);
        }

        // Keep current frame fully visible under the incoming fade.
        ensureBaseVisible(base);

        var incoming = document.createElement('div');
        incoming.className = 'vf-bg-parallax-base is-incoming';
        incoming.setAttribute('aria-hidden', 'true');
        incoming.style.backgroundImage = img;
        incoming.style.backgroundColor = bgColor;
        incoming.style.transform = base.style.transform || 'translate3d(0,0,0)';
        incoming.style.transition = 'none';
        incoming.style.opacity = '0';
        host.insertBefore(incoming, base.nextSibling);

        void incoming.offsetWidth;
        requestAnimationFrame(function () {
            if (!incoming.isConnected) return;
            incoming.style.transition = '';
            incoming.style.opacity = '1';
        });

        function finish() {
            if (!incoming.isConnected) return;
            if (incoming._vfFadeTimer) {
                clearTimeout(incoming._vfFadeTimer);
                incoming._vfFadeTimer = 0;
            }
            paintBaseInstant(base, img, bgColor);
            host.setAttribute('data-vf-bg-image', img);
            rememberBg(img, bgColor);
            incoming.remove();
        }

        incoming.addEventListener('transitionend', function onEnd(ev) {
            if (ev.propertyName && ev.propertyName !== 'opacity') return;
            incoming.removeEventListener('transitionend', onEnd);
            finish();
        });
        incoming._vfFadeTimer = setTimeout(finish, FADE_MS + 80);
    }

    function fadeInBase(host, base, img, bgColor) {
        clearIncoming(host);
        base.style.transition = 'none';
        base.style.opacity = '0';
        base.style.backgroundImage = img;
        base.style.backgroundColor = bgColor;
        host.setAttribute('data-vf-bg-image', img);
        rememberBg(img, bgColor);
        void base.offsetWidth;
        requestAnimationFrame(function () {
            if (!base.isConnected) return;
            base.style.transition = '';
            base.style.opacity = '1';
        });
    }

    function ensureBaseVisible(base) {
        if (!base) return;
        var op = base.style.opacity;
        if (op === '' || op === '1') return;
        base.style.transition = '';
        base.style.opacity = '1';
    }

    function hostZ(host) {
        var z = parseFloat(getComputedStyle(host).zIndex);
        return Number.isFinite(z) ? z : 0;
    }

    /** Topmost visible parallax host — only this one may handoff/fade/remember. */
    function getTopVisibleHost(hosts) {
        var list = hosts || parallax.hosts || [];
        var best = null;
        var bestZ = -Infinity;
        for (var i = 0; i < list.length; i++) {
            var h = list[i];
            if (!isHostVisible(h)) continue;
            var z = hostZ(h);
            if (z >= bestZ) {
                bestZ = z;
                best = h;
            }
        }
        return best;
    }

    setStageBackdrop();      // first paint: everything it needs (image cache) is set up by now

    BG.lastPaintedBg = lastPaintedBg;
    BG.setStageBackdrop = setStageBackdrop;
    BG.getPrimaryBase = getPrimaryBase;
    BG.clearIncoming = clearIncoming;
    BG.rememberBg = rememberBg;
    BG.paintBaseInstant = paintBaseInstant;
    BG.readHostBackground = readHostBackground;
    BG.crossfadeTo = crossfadeTo;
    BG.preloadBg = preloadBg;
    BG.fadeInBase = fadeInBase;
    BG.ensureBaseVisible = ensureBaseVisible;
    BG.getTopVisibleHost = getTopVisibleHost;
})(typeof window !== 'undefined' ? window : this);
