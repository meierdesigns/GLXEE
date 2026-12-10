"use strict";

/**
 * Animations always run, also when the OS asks for reduced motion (ON, default).
 * AUTO follows the OS again. Loaded in <head> before everything that reads the setting.
 * window.vfAnimDebug() (or Alt+Shift+A) shows why something might not be moving.
 */
(function () {
    const KEY = "animMode"; // per browser: no "vf" prefix, so it is not shipped with the dev settings
    const QUERY = /\(\s*prefers-reduced-motion\s*(:\s*(reduce|no-preference)\s*)?\)/;
    let mode = "ON";
    try { if (localStorage.getItem(KEY) === "AUTO") mode = "AUTO"; } catch (e) { /* storage blocked */ }

    const nativeMatch = window.matchMedia ? window.matchMedia.bind(window) : null;
    const osReduce = () => !!(nativeMatch && nativeMatch("(prefers-reduced-motion: reduce)").matches);
    let patchedRules = 0;

    // CSS: switch every reduced-motion @media block off (and "no-preference" blocks on).
    function patchRules(rules) {
        for (const rule of rules) {
            if (rule.media && rule.media.mediaText && QUERY.test(rule.media.mediaText) && !rule.styleSheet) {
                rule.media.mediaText = /no-preference/.test(rule.media.mediaText) ? "all" : "not all";
                patchedRules++;
            }
            if (rule.styleSheet) patchSheet(rule.styleSheet);
            else if (rule.cssRules) patchRules(rule.cssRules);
        }
    }
    function patchSheet(sheet) {
        try { patchRules(sheet.cssRules); } catch (e) { /* cross-origin or not loaded yet */ }
    }
    function sweep() {
        if (mode === "ON") Array.from(document.styleSheets).forEach(patchSheet);
    }

    if (mode === "ON") {
        document.documentElement.setAttribute("data-vf-motion", "on");
        // JS: every matchMedia("(prefers-reduced-motion…)") answers as if the OS had no restriction.
        if (nativeMatch) {
            window.matchMedia = (q) => (QUERY.test(String(q))
                ? nativeMatch(/no-preference/.test(q) ? "all" : "not all")
                : nativeMatch(q));
        }
        // Stylesheets arrive at different times (deferred bundle, editor CSS, injected <style>).
        document.addEventListener("load", (e) => { if (e.target && e.target.tagName === "LINK") sweep(); }, true);
        document.addEventListener("DOMContentLoaded", () => {
            sweep();
            new MutationObserver(sweep).observe(document.head, { childList: true });
        });
        window.addEventListener("load", sweep);
    }

    function copy(text) {
        const legacy = () => {
            const ta = document.createElement("textarea");
            ta.value = text;
            ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand("copy"); } catch (e) { /* optional */ }
            ta.remove();
        };
        // Sandboxed iframes (itch.io) block the Clipboard API.
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(legacy);
        else legacy();
    }

    // Script errors since boot: a crashed loop looks like "nothing moves".
    const errors = [];
    const note = (msg) => { if (errors.length < 20) errors.push(String(msg).slice(0, 240)); };
    window.addEventListener("error", (e) => note((e.message || "error") + " @ " + String(e.filename || "").split("/").pop() + ":" + e.lineno));
    window.addEventListener("unhandledrejection", (e) => note("promise: " + ((e.reason && e.reason.message) || e.reason)));

    const attempt = (fn) => { try { return fn(); } catch (e) { return "error: " + e.message; } };

    function canvasHash(c) {
        try {
            const url = c.toDataURL();
            let h = url.length;
            for (let i = 0; i < url.length; i += 5) h = (h * 31 + url.charCodeAt(i)) | 0;
            return h;
        } catch (e) { return null; }
    }

    /** Two samples 2s apart: frames, timers, canvases and CSS animations that really advanced. */
    function probe() {
        const canvases = Array.from(document.querySelectorAll("canvas"))
            .filter((c) => c.getClientRects().length && c.width > 32 && c.height > 32)
            .sort((a, b) => b.width * b.height - a.width * a.height)
            .slice(0, 12)
            .map((c) => ({ el: c, hash: canvasHash(c) }));
        const anims = (document.getAnimations ? document.getAnimations() : []).map((a) => ({ a: a, t: Number(a.currentTime) || 0 }));
        let frames = 0;
        let timers = 0;
        let done = false;
        const tick = () => { if (done) return; frames++; requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
        const timer = setInterval(() => { timers++; }, 100);
        const t0 = performance.now();
        return new Promise((resolve) => setTimeout(() => {
            done = true;
            clearInterval(timer);
            const secs = (performance.now() - t0) / 1000;
            resolve({
                fps: Math.round(frames / secs),
                timersPerSecond: Math.round(timers / secs),
                canvases: canvases.map((c) => ({
                    name: c.el.id || c.el.className || (c.el.parentElement && c.el.parentElement.className) || "canvas",
                    size: c.el.width + "x" + c.el.height,
                    changed: c.hash === null ? "unreadable" : canvasHash(c.el) !== c.hash
                })),
                css: {
                    total: anims.length,
                    advanced: anims.filter((x) => (Number(x.a.currentTime) || 0) !== x.t).length,
                    paused: anims.filter((x) => x.a.playState === "paused").length,
                    names: Array.from(new Set(anims.map((x) => x.a.animationName || "transition"))).slice(0, 25)
                }
            });
        }, 2000));
    }

    function showReport(text) {
        const old = document.getElementById("vf-anim-report");
        if (old) old.remove();
        const box = document.createElement("div");
        box.id = "vf-anim-report";
        box.style.cssText = "position:fixed;z-index:2147483647;left:8px;bottom:8px;width:min(460px,92vw);padding:8px;background:#05060a;border:2px solid #7dff9a;color:#d7e6f7;font:12px monospace";
        const area = document.createElement("textarea");
        area.readOnly = true;
        area.value = text;
        area.style.cssText = "display:block;width:100%;height:min(320px,50vh);box-sizing:border-box;background:#0e0e12;color:#d7e6f7;border:0;font:11px monospace;user-select:text";
        const bar = document.createElement("div");
        bar.style.cssText = "display:flex;justify-content:space-between;gap:8px;margin-top:6px";
        const button = (label, run) => {
            const el = document.createElement("button");
            el.type = "button";
            el.textContent = label;
            el.style.cssText = "padding:4px 14px;background:#12151d;color:#d7e6f7;border:1px solid #7dff9a;font:12px monospace;cursor:pointer";
            el.addEventListener("click", run);
            bar.appendChild(el);
            return el;
        };
        button("CLOSE", () => box.remove());
        const copyBtn = button("COPY", () => { area.select(); copy(text); copyBtn.textContent = "COPIED"; });
        box.append(area, bar);
        document.body.appendChild(box);
    }

    window.vfAnimDebug = async function () {
        sweep();
        const root = document.documentElement;
        const perf = window.vfPerf || {};
        const old = document.getElementById("vf-anim-report");
        if (old) old.remove();
        const live = await probe();
        const hero = attempt(() => {
            const h = typeof profileSelectionManager !== "undefined" && profileSelectionManager._heroPlanetBackdrop;
            if (!h || !h.el.isConnected) return "not on screen";
            return { loopScheduled: !!(h._raf || h._idleTimer), reduceMotion: h._reduceMotion, visible: !!h.el.offsetParent, spinFrames: Object.keys(h._frameCache).length };
        });
        const info = {
            time: new Date().toISOString(),
            host: location.host,
            embedded: window.self !== window.top,
            browser: navigator.userAgent,
            animationMode: mode,
            osReduceMotion: osReduce(),
            reducedMotionCssBlocksDisabled: patchedRules,
            appCssLoaded: attempt(() => !!document.getElementById("vf-app-css").sheet),
            fxAnimation: perf.anim,
            sway: perf.sway,
            heavyFx: perf.heavy,
            mapQuality: perf.map,
            performanceMode: root.hasAttribute("data-vf-performance"),
            htmlAttributes: Array.from(root.attributes).filter((a) => a.name !== "style").map((a) => a.name + "=" + String(a.value).slice(0, 80)),
            cpuCores: navigator.hardwareConcurrency,
            deviceMemoryGB: navigator.deviceMemory || "unknown",
            viewport: innerWidth + "x" + innerHeight + " @" + window.devicePixelRatio,
            pageVisible: document.visibilityState,
            pageFocused: document.hasFocus(),
            planetSpinAllowed: attempt(() => (typeof planetSVGManager !== "undefined" ? planetSVGManager.isPlanetSpinAllowed() : "not loaded")),
            planetBackdrop: hero,
            live: live,
            parallaxLayers: typeof parallaxManager !== "undefined" ? parallaxManager.layers.length : "combat bundle not loaded",
            levelInfoManager: typeof levelInfoManager !== "undefined" && !!levelInfoManager,
            errors: errors.slice()
        };
        const text = JSON.stringify(info, null, 2);
        console.info("[GLXEE ANIM] " + text);
        showReport(text);
        return info;
    };

    // Works on every screen, without opening the settings.
    window.addEventListener("keydown", (e) => {
        if (e.altKey && e.shiftKey && e.code === "KeyA") {
            e.preventDefault();
            e.stopPropagation();
            window.vfAnimDebug();
        }
    }, true);

    window.vfMotion = {
        get mode() { return mode; },
        set(next) {
            if ((next !== "ON" && next !== "AUTO") || next === mode) return;
            try { localStorage.setItem(KEY, next); } catch (e) { return; }
            window.location.reload();
        }
    };
})();
