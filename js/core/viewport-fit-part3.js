"use strict";

// viewport-fit part 3 of 4: continues viewport-fit.js (shared scope: window.vfFitScope).
(function (NS) {
    const vfs = NS.vfs || (NS.vfs = {}); // shared mutable state (formerly closure lets)
    const { CTX_MENU_ICON, FRAME_EDIT_ICON, FS_OFF, FS_ON, FXOPEN_KEY, FX_ICON, HUD_ICON, LAYOUT_CANCEL_ICON, LAYOUT_ICON, MUSIC_ICON, MUTE_OFF, MUTE_ON, POWER, RESET_ICON, RES_ICON, ROOT, SAVE_ICON, applyFrameStyle, clamp, ensureVolPlate, getUi, perf, readCssNumber, reduceMotion, saveFrameStyles, setFxOpen } = NS; // from earlier parts
    // Question-mark icon for the WIKI / README key (same 16px pixel-stroke style as the other bezel keys).
    const WIKI_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" shape-rendering="geometricPrecision" aria-hidden="true"><path d="M9 9a3.2 3.2 0 1 1 5.3 2.4c-1.6 1.2-2.3 1.8-2.3 3.6"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/></svg>';
    // Bezel key strip position: top (default) or bottom right, switched by the arrow key at its far right.
    const TOOLS_POS_KEY = 'vf-bezel-tools-pos';
    const TOOL_LAYOUT_KEY = 'vf-bezel-tool-layout-v2';
    const TOOL_LAYOUT_DEFAULT = { x: 79, y: 0, scale: 1, buttons: {} };
    function clampToolLayout(value) {
        const v = Object.assign({}, TOOL_LAYOUT_DEFAULT, value || {});
        const buttons = {};
        if (v.buttons && typeof v.buttons === 'object') {
            Object.keys(v.buttons).forEach(function (key) {
                const p = v.buttons[key];
                if (!p || typeof p !== 'object') return;
                buttons[key] = {
                    x: Math.max(-10000, Math.min(10000, Number(p.x) || 0)),
                    y: Math.max(-10000, Math.min(10000, Number(p.y) || 0))
                };
            });
        }
        return {
            x: Math.max(0, Math.min(95, Number(v.x) || 0)),
            y: Math.max(0, Math.min(15, Number(v.y) || 0)),
            scale: Math.max(0.7, Math.min(1.5, Number(v.scale) || 1)),
            buttons: buttons
        };
    }
    let bezelToolLayout = TOOL_LAYOUT_DEFAULT;
    try { bezelToolLayout = clampToolLayout(JSON.parse(localStorage.getItem(TOOL_LAYOUT_KEY) || 'null')); } catch (e) { /* defaults */ }
    let bezelToolEditMode = false;
    let activeToolDrag = null;
    let editBasePositions = null;
    function applyBezelToolLayout(frame) {
        if (!frame) return;
        frame.style.setProperty('--vf-tools-x', bezelToolLayout.x + '%');
        frame.style.setProperty('--vf-tools-y', bezelToolLayout.y + '%');
        frame.style.setProperty('--vf-tools-scale', String(bezelToolLayout.scale));
        frame.style.setProperty('--vf-tools-key-w', String(52 * bezelToolLayout.scale));
        frame.style.setProperty('--vf-tools-key-h', String(62 * bezelToolLayout.scale));
        frame.style.setProperty('--vf-tools-icon-size', String(36 * bezelToolLayout.scale));
        frame.classList.toggle('vf-bezel-tools-editing', bezelToolEditMode);
        const frameRect = frame.getBoundingClientRect();
        const frameScale = frame.offsetWidth ? frameRect.width / frame.offsetWidth : 1;
        frame.style.setProperty('--vf-tools-frame-left', frameRect.left + 'px');
        frame.style.setProperty('--vf-tools-frame-top', frameRect.top + 'px');
        frame.style.setProperty('--vf-tools-ui-scale', String(frameScale || 1));
        const tray = frame.querySelector('.vf-bezel-tools:not(.vf-bezel-devbar)');
        if (tray) tray.querySelectorAll(':scope > button[data-tool]').forEach(function (button) {
            const p = bezelToolLayout.buttons[button.dataset.tool];
            const base = bezelToolEditMode && editBasePositions ? editBasePositions[button.dataset.tool] : null;
            if (bezelToolEditMode) {
                const pos = p || base || { x: 0, y: 0 };
                button.style.setProperty('--vf-tool-button-x', pos.x + 'px');
                button.style.setProperty('--vf-tool-button-y', pos.y + 'px');
            } else if (p) {
                // Measure the normal flex slot without the previous custom translation.
                button.style.setProperty('--vf-tool-button-dx', '0px');
                button.style.setProperty('--vf-tool-button-dy', '0px');
                const fr = frame.getBoundingClientRect();
                const br = button.getBoundingClientRect();
                const sx = frame.offsetWidth ? fr.width / frame.offsetWidth : 1;
                const sy = frame.offsetHeight ? fr.height / frame.offsetHeight : 1;
                const baseX = (br.left - fr.left) / (sx || 1);
                const baseY = (br.top - fr.top) / (sy || 1);
                button.style.setProperty('--vf-tool-button-dx', (p.x - baseX) + 'px');
                button.style.setProperty('--vf-tool-button-dy', (p.y - baseY) + 'px');
            } else {
                button.style.removeProperty('--vf-tool-button-dx');
                button.style.removeProperty('--vf-tool-button-dy');
            }
            if (!bezelToolEditMode) {
                button.style.removeProperty('--vf-tool-drag-x');
                button.style.removeProperty('--vf-tool-drag-y');
            }
            button.classList.toggle('vf-tool-button-custom-position', !!p);
        });
    }
    function setBezelToolLayout(patch) {
        bezelToolLayout = clampToolLayout(Object.assign({}, bezelToolLayout, patch || {}));
        try { localStorage.setItem(TOOL_LAYOUT_KEY, JSON.stringify(bezelToolLayout)); } catch (e) { /* optional */ }
        applyBezelToolLayout(document.getElementById('vf-bezel'));
        return Object.assign({}, bezelToolLayout);
    }
    function setBezelToolEditMode(on) {
        const frame = document.getElementById('vf-bezel');
        const tray = frame && frame.querySelector('.vf-bezel-tools:not(.vf-bezel-devbar)');
        if (!!on && !bezelToolEditMode && frame && tray) {
            // Seed positions only once. Saved positions remain authoritative on later entries.
            const fr = frame.getBoundingClientRect();
            const sx = frame.offsetWidth ? fr.width / frame.offsetWidth : 1;
            const sy = frame.offsetHeight ? fr.height / frame.offsetHeight : 1;
            editBasePositions = Object.assign({}, bezelToolLayout.buttons);
            tray.querySelectorAll(':scope > button[data-tool]:not([hidden])').forEach(function (button) {
                if (editBasePositions[button.dataset.tool]) return;
                const r = button.getBoundingClientRect();
                editBasePositions[button.dataset.tool] = { x: (r.left - fr.left) / (sx || 1), y: (r.top - fr.top) / (sy || 1) };
            });
            bezelToolLayout.buttons = Object.assign({}, editBasePositions);
            try { localStorage.setItem(TOOL_LAYOUT_KEY, JSON.stringify(bezelToolLayout)); } catch (e) { /* optional */ }
        } else if (!on) {
            editBasePositions = null;
        }
        bezelToolEditMode = !!on;
        applyBezelToolLayout(document.getElementById('vf-bezel'));
        return bezelToolEditMode;
    }
    function setBezelToolButtonPosition(key, x, y) {
        const buttons = Object.assign({}, bezelToolLayout.buttons);
        buttons[key] = { x: x, y: y };
        bezelToolLayout = clampToolLayout(Object.assign({}, bezelToolLayout, { buttons: buttons }));
        try { localStorage.setItem(TOOL_LAYOUT_KEY, JSON.stringify(bezelToolLayout)); } catch (e) { /* optional */ }
        applyBezelToolLayout(document.getElementById('vf-bezel'));
        return Object.assign({}, bezelToolLayout);
    }
    function normalizeToolButtonPositions(tray) {
        if (!tray) return;
        const keys = Array.from(tray.querySelectorAll(':scope > button[data-tool]:not([hidden])')).map(function (b) { return b.dataset.tool; });
        const buttons = Object.assign({}, bezelToolLayout.buttons);
        const occupied = new Set();
        const cell = Math.round(60 * bezelToolLayout.scale);
        keys.forEach(function (key) {
            const p = buttons[key];
            if (!p) return;
            let slot = Math.max(0, Math.round(p.x / cell));
            while (occupied.has(slot)) slot++;
            occupied.add(slot);
            buttons[key] = { x: slot * cell, y: 0 };
        });
        bezelToolLayout = clampToolLayout(Object.assign({}, bezelToolLayout, { buttons: buttons }));
        try { localStorage.setItem(TOOL_LAYOUT_KEY, JSON.stringify(bezelToolLayout)); } catch (e) { /* optional */ }
        applyBezelToolLayout(tray.closest('.vf-bezel'));
    }
    function resetBezelToolButton(key) {
        const buttons = Object.assign({}, bezelToolLayout.buttons);
        delete buttons[key];
        return setBezelToolLayout({ buttons: buttons });
    }
    function snapBezelToolButtons(tray, movedButton) {
        if (!tray) return;
        const trayRect = tray.getBoundingClientRect();
        const frame = tray.closest('.vf-bezel');
        const frameRect = frame && frame.getBoundingClientRect();
        if (!trayRect.width || !trayRect.height || !frameRect || !frameRect.width || !frameRect.height) return;
        const maxX = frameRect.right - trayRect.left;
        const maxY = frameRect.bottom - trayRect.top;
        const positions = {};
        tray.querySelectorAll(':scope > button[data-tool]').forEach(function (button) {
            if (button.hidden) return;
            const key = button.dataset.tool;
            const p = bezelToolLayout.buttons[key];
            if (!p) return;
            const buttonRect = button.getBoundingClientRect();
            const buttonW = buttonRect.width;
            const buttonH = buttonRect.height;
            positions[key] = { x: Math.round(p.x / 2) * 2, y: Math.round(p.y / 2) * 2 };
            // Keep each key's full rectangle within the bezel instead of clipping it at an edge.
            const baseX = buttonRect.left - trayRect.left;
            const baseY = buttonRect.top - trayRect.top;
            positions[key].x = Math.max(-baseX, Math.min(maxX - baseX - buttonW, positions[key].x));
            positions[key].y = Math.max(-baseY, Math.min(maxY - baseY - buttonH, positions[key].y));
        });
        const keys = Object.keys(positions);
        for (let i = 0; i < keys.length; i++) {
            for (let j = i + 1; j < keys.length; j++) {
                const a = positions[keys[i]], b = positions[keys[j]];
                const ai = tray.querySelector('[data-tool="' + keys[i] + '"]');
                const bi = tray.querySelector('[data-tool="' + keys[j] + '"]');
                const ar = ai.getBoundingClientRect(), br = bi.getBoundingClientRect();
                const aw = ar.width, ah = ar.height;
                const bw = br.width, bh = br.height;
                const ax = ar.left - trayRect.left + a.x, ay = ar.top - trayRect.top + a.y;
                const bx = br.left - trayRect.left + b.x, by = br.top - trayRect.top + b.y;
                const overlapX = Math.min(ax + aw, bx + bw) - Math.max(ax, bx);
                const overlapY = Math.min(ay + ah, by + bh) - Math.max(ay, by);
                if (overlapX > 0 && overlapY > 0 && (keys[i] === movedButton || keys[j] === movedButton)) {
                    const moving = keys[i] === movedButton ? a : b;
                    const fixed = keys[i] === movedButton ? b : a;
                    const movingEl = keys[i] === movedButton ? ai : bi;
                    const fixedEl = keys[i] === movedButton ? bi : ai;
                    const mr = movingEl.getBoundingClientRect(), fr = fixedEl.getBoundingClientRect();
                    const mw = mr.width, mh = mr.height;
                    const fw = fr.width;
                    const fx = fr.left - trayRect.left + fixed.x;
                    const fy = fr.top - trayRect.top + fixed.y;
                    const mx0 = mr.left - trayRect.left + moving.x;
                    const my0 = mr.top - trayRect.top + moving.y;
                    const moveRight = Math.abs((mx0 + mw) - fx) <= Math.abs(mx0 - (fx + fw));
                    moving.x = moveRight ? fx + fw - (mr.left - trayRect.left) : fx - mw - (mr.left - trayRect.left);
                    moving.y = Math.max(-(mr.top - trayRect.top), Math.min(maxY - (mr.top - trayRect.top) - mh, my0 < fy ? fy - mh - (mr.top - trayRect.top) : fy + mh - (mr.top - trayRect.top)));
                    moving.x = Math.max(-(mr.left - trayRect.left), Math.min(maxX - (mr.left - trayRect.left) - mw, moving.x));
                    continue;
                }
            }
        }
        bezelToolLayout = clampToolLayout(Object.assign({}, bezelToolLayout, { buttons: Object.assign({}, bezelToolLayout.buttons, positions) }));
        try { localStorage.setItem(TOOL_LAYOUT_KEY, JSON.stringify(bezelToolLayout)); } catch (e) { /* optional */ }
        applyBezelToolLayout(frame);
    }
    window.vfBezelToolsLayout = {
        get: function () { return Object.assign({}, bezelToolLayout); },
        set: setBezelToolLayout,
        setEditing: setBezelToolEditMode,
        setButtonPosition: setBezelToolButtonPosition,
        resetButton: resetBezelToolButton,
        isEditing: function () { return bezelToolEditMode; },
        reset: function () { return setBezelToolLayout(TOOL_LAYOUT_DEFAULT); },
        resetButtons: function () { return setBezelToolLayout({ buttons: {} }); }
    };
    function bindBezelToolDrag(frame, tools) {
        if (tools.dataset.vfLayoutDragBound === '1') return;
        tools.dataset.vfLayoutDragBound = '1';
        tools.addEventListener('pointerdown', function (e) {
            if (!bezelToolEditMode || e.button !== 0) return;
            const button = e.target.closest('button[data-tool]');
            if (!button || !tools.contains(button)) return;
            e.preventDefault();
            e.stopPropagation();
            const buttonRect = button.getBoundingClientRect();
            const pointerOffsetX = e.clientX - buttonRect.left;
            const pointerOffsetY = e.clientY - buttonRect.top;
            let dragging = false, ended = false;
            const startX = e.clientX, startY = e.clientY;
            function capture() {
                if (dragging) return;
                dragging = true;
                activeToolDrag = button;
                button.classList.add('is-layout-dragging');
                try { button.setPointerCapture(e.pointerId); } catch (err) { /* window listeners still track pointer */ }
            }
            function move(ev) {
                if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return;
                capture();
                // Convert pointer coordinates into the transformed bezel's local CSS pixels.
                const tr = tools.getBoundingClientRect();
                const sx = tools.offsetWidth ? tr.width / tools.offsetWidth : 1;
                const sy = tools.offsetHeight ? tr.height / tools.offsetHeight : 1;
                const dragX = (ev.clientX - pointerOffsetX - tr.left) / (sx || 1);
                const dragY = (ev.clientY - pointerOffsetY - tr.top) / (sy || 1);
                button.style.setProperty('--vf-tool-drag-x', dragX + 'px');
                button.style.setProperty('--vf-tool-drag-y', dragY + 'px');
            }
            function stop(ev) {
                if (ended) return;
                ended = true;
                if (ev && ev.type === 'pointerup' && dragging) {
                    const tr = tools.getBoundingClientRect();
                    const sx = tools.offsetWidth ? tr.width / tools.offsetWidth : 1;
                    const sy = tools.offsetHeight ? tr.height / tools.offsetHeight : 1;
                    const rawX = (ev.clientX - pointerOffsetX - tr.left) / (sx || 1);
                    const rawY = (ev.clientY - pointerOffsetY - tr.top) / (sy || 1);
                    const w = button.getBoundingClientRect().width / (sx || 1);
                    const h = button.getBoundingClientRect().height / (sy || 1);
                    const finalX = Math.max(0, Math.min(frame.offsetWidth - w, rawX));
                    const finalY = Math.max(0, Math.min(frame.offsetHeight - h, rawY));
                    if (editBasePositions) editBasePositions[button.dataset.tool] = { x: finalX, y: finalY };
                    button.style.removeProperty('--vf-tool-drag-x');
                    button.style.removeProperty('--vf-tool-drag-y');
                    setBezelToolButtonPosition(button.dataset.tool, finalX, finalY);
                }
                button.classList.remove('is-layout-dragging');
                activeToolDrag = null;
                window.removeEventListener('pointermove', move, true);
                window.removeEventListener('pointerup', stop, true);
                window.removeEventListener('pointercancel', stop, true);
                window.setTimeout(function () { button.removeEventListener('click', suppressClick, true); }, 0);
            }
            window.addEventListener('pointermove', move, true);
            window.addEventListener('pointerup', stop, { capture: true });
            window.addEventListener('pointercancel', stop, { capture: true });
            // Suppress the subsequent click after an actual drag; a simple click remains inert in edit mode.
            function suppressClick(ev) {
                if (dragging) { ev.preventDefault(); ev.stopImmediatePropagation(); }
                button.removeEventListener('click', suppressClick, true);
            }
            button.addEventListener('click', suppressClick, true);
        }, true);
    }
    function loadToolsPos() {
        try { return localStorage.getItem(TOOLS_POS_KEY) === 'bottom' ? 'bottom' : 'top'; } catch (e) { return 'top'; }
    }
    function applyToolsPos(pos) {
        const root = document.documentElement;
        if (pos === 'bottom') root.setAttribute('data-vf-tools-pos', 'bottom');
        else root.removeAttribute('data-vf-tools-pos');
    }
    // The toolbar is now anchored in the upper-right bezel area; ignore the retired
    // top/bottom toggle preference from older saves.
    applyToolsPos('top');
    const CTX_MENU_KEY = 'vf_dev_ctx_menu_v1';
    function loadCtxMenuPref() {
        try { return localStorage.getItem(CTX_MENU_KEY) === 'true'; } catch (e) { return false; }
    }
    function saveCtxMenuPref(on) {
        try { localStorage.setItem(CTX_MENU_KEY, on ? 'true' : 'false'); } catch (e) { /* ignore */ }
        window.vfAllowBrowserCtxMenu = !!on;
    }
    // Honor a saved DevMode preference as soon as this module loads (flag stays false until DevMode).
    window.vfAllowBrowserCtxMenu = false;
    Object.assign(NS, { guiZoom, onFxEsc, placeResPlate, sizesClose, startSway, syncBezelTools, syncPilotPlate, toggleFrameEdit, phSetFr, phFrValue, isFrameEditOn, renderFrameEditGrips }); // functions (hoisted)
    function isFrameEditOn() { return !!vfs.frameEditOn; }

    // Measure the combined effect of the stage's stacked scale layers (CSS zoom, transform:
    // scale, …) directly rather than tracking down each factor by name — same technique as
    // hud-layout-editor.js's measureScale(). Used by the frame-edit grips to convert a pointer
    // delta in real screen px back into authored CSS px.
    function measureFrameScale(referenceEl) {
        const parent = referenceEl && referenceEl.nodeType === 1 ? referenceEl : document.body;
        const probe = document.createElement('div');
        probe.style.cssText = 'position:absolute;left:0;top:0;width:2000px;height:2000px;margin:0;border:0;padding:0;visibility:hidden;pointer-events:none;';
        parent.appendChild(probe);
        const w = probe.getBoundingClientRect().width;
        probe.remove();
        return w > 0 ? w / 2000 : 1;
    }

    function swayLoop(now) {
        const plate = document.getElementById('vf-fx');
        if (!plate || !vfs.fxOpen) { vfs.swayRaf = 0; if (plate) plate.style.transform = ''; vfs.swayAmp = 0; return; }
        const dt = Math.min(0.1, (now - vfs.swayLast) / 1000 || 0.016);
        vfs.swayLast = now;
        vfs.swayT += dt;
        // Pixel Size / heavy UI: skip continuous remote sway (rAF transform thrash).
        let pixelOn = false;
        try { pixelOn = document.documentElement.getAttribute('data-vf-pixel-size') === 'on'; } catch (e) { /* */ }
        const target = (vfs.swayHover || pixelOn || perf.sway === 'OFF' || (perf.sway === 'AUTO' && reduceMotion) || !plate.classList.contains('is-in') || plate.classList.contains('is-dragging')) ? 0 : 1;
        vfs.swayAmp += (target - vfs.swayAmp) * Math.min(1, dt * 5); // ease toward held / swaying
        const t = vfs.swayT;
        const x = (Math.sin(t * 0.9) * 1.2 + Math.sin(t * 1.7 + 1) * 0.6) * vfs.swayAmp;
        const y = (Math.sin(t * 1.1 + 2) * 1.0 + Math.sin(t * 2.3) * 0.5) * vfs.swayAmp;
        const r = (Math.sin(t * 0.8 + 0.5) * 0.35 + Math.sin(t * 1.9) * 0.15) * vfs.swayAmp;
        plate.style.transform = 'translate(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px) rotate(' + r.toFixed(3) + 'deg)';
        vfs.swayRaf = requestAnimationFrame(swayLoop);
    }
    function startSway() {
        if (vfs.swayRaf) return;
        vfs.swayLast = performance.now();
        vfs.swayRaf = requestAnimationFrame(swayLoop);
    }
    // Do not auto-restore the FX remote after reload: an open remote runs swayLoop
    // and keeps a heavy sidebar live (runtime lag with PIXEL SIZE on). User can reopen via FX.

    function onFxEsc(e) {
        if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); setFxOpen(false); }
    }
    function placeFxPlate() { /* the sidebar is docked to the window edge */ }

    // "DEVMODE" badge in the bezel's top strip, shown whenever startScreenManager.devMode is on —
    // on every screen (menu, station, combat), not just the one it happened to be eyeballed on.
    // Deliberately independent of syncBezelTools()/`#vf-bezel`: that function returns immediately
    // when `#vf-bezel` isn't found (e.g. a screen that renders its own separate bezel-like chrome,
    // such as the embedded home station), which silently skipped this badge too when it was called
    // from inside there — devMode could be genuinely on with nothing ever flipping `hidden` back to
    // false. Hide/show only ever needs `document.body`, so it's resolved on its own.
    // Positioned immediately to the LEFT of the tool icon row — never the pilot wallet, a loot
    // chip, or anything else that may or may not be there, since those differ by screen and kept
    // putting the badge somewhere wrong (overlapping or stacked below) depending on which neighbor
    // happened to be present. Save/reset only exist in the DOM while actively editing the layout
    // (they're not just `hidden`, see hud-layout-editor.js), so the row is genuinely narrower until
    // then — space for both is reserved unconditionally so starting/stopping an edit never shifts
    // the badge sideways, rather than only reserving it once they happen to already be there.
    // Vertically centered on the icon row's own height. An earlier version tried matching
    // `.vf-pilot-ress` (the pilot resource bar) instead, on the idea that the two aren't always at
    // the same baseline — but that element isn't reliably the one actually on screen next to the
    // icons (a leftover/hidden instance elsewhere pulled the badge to an unrelated height), and the
    // badge sits directly beside the icon row regardless, so matching ITS height is both the
    // simpler measurement and the one that's actually true of what's visually next to it.
    //
    // `document.body` itself carries a `transform: scale(...)` (part of the stage's own stacked
    // scale layers — see the comment on ui-tooltip.js's `position()`, "body carries the stage scale
    // transform"). A `transform` on an element makes it the containing block for its `position:
    // fixed` descendants too, not just `absolute` ones — so this badge, a direct child of body, was
    // never actually fixed to the viewport at all despite the CSS; it was fixed to body's own
    // (scaled) box. `getBoundingClientRect()` still correctly reports the icon row in real viewport
    // pixels, so every px value computed from it was being fed to a containing block operating in a
    // DIFFERENT, scaled coordinate system — the exact mismatch behind the badge landing at a
    // plausible-looking but always-slightly-wrong height no matter which element it was measured
    // against. Fix: work in fractions of body's own rendered box, not raw px — a CSS percentage for
    // a fixed/absolute child resolves against the containing block's (body's) OWN authored size,
    // and a pure scale preserves proportions within that box, so the same fraction lands in the
    // same visual spot regardless of whatever body's transform's scale factor actually is.
    let devBadgeKey = null;
    function syncDevBadge() {
        const devOn = typeof startScreenManager !== 'undefined' && !!startScreenManager.devMode;
        let badge = document.querySelector('.vf-bezel-devmode');
        if (!badge) {
            badge = document.createElement('span');
            badge.className = 'vf-bezel-devmode';
            badge.textContent = 'DEVMODE';
            document.body.appendChild(badge);
        }
        badge.hidden = !devOn;
        if (!devOn) { devBadgeKey = null; return; }
        const tools = document.querySelector('#vf-bezel .vf-bezel-tools:not(.vf-bezel-devbar)');
        if (!tools) return; // CSS fallback position (part-19.css) still applies
        const toolsRect = tools.getBoundingClientRect();
        if (!toolsRect.width) return;
        const bodyRect = document.body.getBoundingClientRect();
        if (!bodyRect.width || !bodyRect.height) return;
        const btn = tools.querySelector('button:not([hidden])');
        const btnRect = btn ? btn.getBoundingClientRect() : null;
        const gap = parseFloat(getComputedStyle(tools).columnGap || getComputedStyle(tools).gap) || 0;
        const saveBtn = tools.querySelector('[data-tool="save"]');
        const saveVisible = !!(saveBtn && !saveBtn.hidden);
        // 2 slots (save + reset) reserved whenever they're not currently shown themselves.
        const reserve = (btnRect && !saveVisible) ? 2 * (btnRect.width + gap) : 0;
        const editing = !!(document.getElementById('vf-bezel') && document.getElementById('vf-bezel').classList.contains('vf-bezel-tools-editing'));
        const visibleButtons = Array.from(tools.querySelectorAll(':scope > button[data-tool]:not([hidden])'));
        const leftPx = editing && visibleButtons.length
            ? Math.min.apply(null, visibleButtons.map(function (b) { return b.getBoundingClientRect().left; })) - (badge.getBoundingClientRect().width || 70) - gap
            : toolsRect.left - reserve;
        const topPx = editing && visibleButtons.length
            ? visibleButtons[0].getBoundingClientRect().top + visibleButtons[0].getBoundingClientRect().height / 2
            : toolsRect.top + toolsRect.height / 2;
        const key = Math.round(leftPx) + ':' + Math.round(topPx);
        if (key === devBadgeKey) return;
        devBadgeKey = key;
        const leftPct = ((leftPx - bodyRect.left) / bodyRect.width) * 100;
        const topPct = ((topPx - bodyRect.top) / bodyRect.height) * 100;
        badge.style.right = 'auto';
        badge.style.left = leftPct + '%';
        badge.style.top = topPct + '%';
        badge.style.transform = 'translate(-100%, -50%) translateX(-12px)';
    }
    // Keep badge hide/show honest even if a toggle missed dispatching vf-bezel-tools-sync.
    setInterval(function () {
        try { syncDevBadge(); } catch (e) { /* ignore */ }
    }, 2000);

    // Dev key bar: drag by its grip. It always floats over the page (fixed px) inside a host that carries the bezel's
    // classes, so it keeps its look, never changes size over the bezel and is not clipped by the stage.
    const DEVBAR_POS_KEY = 'vf-bezel-devbar-pos';
    function floatHost() {
        let h = document.getElementById('vf-devbar-float');
        if (!h) {
            h = document.createElement('div');
            h.id = 'vf-devbar-float';
            h.className = 'vf-bezel vf-bezel-floathost';
            document.documentElement.appendChild(h);
        }
        return h;
    }
    /** Window position for a bar without one: its old in-bezel percent, else where the bezel layout puts it. */
    function bezelSpot(frame, bar, pos) {
        const fr = frame.getBoundingClientRect();
        if (pos && pos.l != null) return fr.width ? { fx: fr.left + pos.l / 100 * fr.width, fy: fr.top + pos.t / 100 * fr.height } : null;
        if (bar.parentNode !== frame) frame.appendChild(bar);
        bar.style.left = ''; bar.style.top = ''; bar.style.right = ''; bar.style.bottom = '';
        const br = bar.getBoundingClientRect();
        return br.width ? { fx: br.left, fy: br.top } : null;
    }
    function applyDevBarPos(frame, bar, pos) {
        if (!pos || pos.fx == null) pos = bezelSpot(frame, bar, pos);
        if (pos) {
            const h = floatHost();
            // Same on-screen size as in the bezel: measure the bezel's unit (it is fitted to the stage, not the window).
            // Only when the bar enters the host or the bezel changed size — never on every pointer move.
            if (bar.parentNode !== h || h._unitFor == null) try {
                h._unitFor = 1;
                const pr = document.createElement('i');
                pr.style.cssText = 'position:absolute;visibility:hidden;width:calc(100 * var(--bz-u));height:0';
                frame.appendChild(pr);
                const w = pr.getBoundingClientRect().width / 100;
                pr.remove();
                if (w > 0.05) h.style.setProperty('--bz-u', w.toFixed(4) + 'px');
            } catch (e) { /* keep default */ }
            if (bar.parentNode !== h) h.appendChild(bar);
            bar.style.right = 'auto';
            bar.style.bottom = 'auto';
            // Window-relative when cached (survives window / zoom changes); always kept fully on screen.
            const bwid = bar.offsetWidth * (bar.getBoundingClientRect().width / Math.max(1, bar.offsetWidth) || 1);
            const bhei = bar.offsetHeight * (bar.getBoundingClientRect().height / Math.max(1, bar.offsetHeight) || 1);
            let fxp = pos.rx != null ? pos.rx * innerWidth : pos.fx;
            let fyp = pos.ry != null ? pos.ry * innerHeight : pos.fy;
            fxp = Math.max(0, Math.min(Math.max(0, innerWidth - bwid), fxp));
            fyp = Math.max(0, Math.min(Math.max(0, innerHeight - bhei), fyp));
            const lx = Math.round(fxp) + 'px', ly = Math.round(fyp) + 'px';
            if (bar.style.left !== lx) bar.style.left = lx;
            if (bar.style.top !== ly) bar.style.top = ly;
        }
    }
    /** Re-seat the cached position for the current window size (called on resize / after the bar changed size). */
    function refitDevBar(frame, bar) {
        if (!frame || !bar || bar.hidden || bar.classList.contains('is-docked') || bar.classList.contains('is-dragging')) return;
        let raw = null, saved = null;
        try { raw = localStorage.getItem(DEVBAR_POS_KEY); saved = JSON.parse(raw || 'null'); } catch (e) { /* ignore */ }
        if (!saved) {
            // Never moved: lift it out of the bezel once it can be measured.
            if (!bar.parentNode || bar.parentNode.id !== 'vf-devbar-float') applyDevBarPos(frame, bar, null);
            return;
        }
        // Only re-seat when something that matters changed: refitting on every tick made the bar twitch.
        const fk = [innerWidth, innerHeight, Math.round(frame.getBoundingClientRect().width), bar.offsetWidth, bar.offsetHeight, bar.parentNode && bar.parentNode.id, raw].join('|');
        if (bar._fitKey === fk) return;
        bar._fitKey = fk;
        const h = document.getElementById('vf-devbar-float');
        if (h) h._unitFor = null;
        applyDevBarPos(frame, bar, saved);
    }
    NS.refitDevBar = refitDevBar;
    function bindDevBarDrag(frame, bar) {
        let rf = 0;
        window.addEventListener('resize', function () {
            if (rf) return;
            rf = requestAnimationFrame(function () { rf = 0; refitDevBar(frame, bar); });
        });
        try {
            const saved = JSON.parse(localStorage.getItem(DEVBAR_POS_KEY) || 'null');
            if (saved && ((isFinite(saved.l) && isFinite(saved.t)) || (isFinite(saved.fx) && isFinite(saved.fy)))) { applyDevBarPos(frame, bar, saved); requestAnimationFrame(function () { refitDevBar(frame, bar); }); }
        } catch (e) { /* ignore */ }
        const grip = bar.querySelector('.vf-devbar-grip');
        grip.addEventListener('dblclick', function (e) {
            e.stopPropagation();
            try { localStorage.removeItem(DEVBAR_POS_KEY); } catch (err) { /* ignore */ }
            applyDevBarPos(frame, bar, null);
        });
        grip.addEventListener('pointerdown', function (e) {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            const br = bar.getBoundingClientRect();
            const offX = e.clientX - br.left;
            const offY = e.clientY - br.top;
            let cur = null;
            bar.classList.add('is-dragging');
            try { grip.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            const bw = { width: br.width, height: br.height };
            let raf = 0, last = null;
            const step = function () {
                raf = 0;
                const m = last;
                if (!m) return;
                const x = Math.max(0, Math.min(innerWidth - bw.width, m.clientX - offX));
                const y = Math.max(0, Math.min(innerHeight - bw.height, m.clientY - offY));
                cur = { fx: Math.round(x), fy: Math.round(y), rx: Math.round(x / innerWidth * 10000) / 10000, ry: Math.round(y / innerHeight * 10000) / 10000 };
                applyDevBarPos(frame, bar, cur);
            };
            const move = function (m) { last = m; if (!raf) raf = requestAnimationFrame(step); };
            const up = function () {
                grip.removeEventListener('pointermove', move);
                grip.removeEventListener('pointerup', up);
                grip.removeEventListener('pointercancel', up);
                if (raf) { cancelAnimationFrame(raf); raf = 0; step(); }
                bar.classList.remove('is-dragging');
                if (cur) { try { localStorage.setItem(DEVBAR_POS_KEY, JSON.stringify(cur)); } catch (err) { /* ignore */ } }
                bar._fitKey = null;
            };
            grip.addEventListener('pointermove', move);
            grip.addEventListener('pointerup', up);
            grip.addEventListener('pointercancel', up);
        });
    }
    // Bezel tools (top strip): RES icon (opens the slider), fullscreen (every screen),
    // logout (station only). Fullscreen / logout mirror the real buttons.
    function syncBezelTools() {
        const frame = document.getElementById('vf-bezel');
        if (!frame) return;
        applyBezelToolLayout(frame);
        let tools = frame.querySelector('.vf-bezel-tools');
        // All four keys exist from the first build on and are only updated in place, so
        // nothing pops in one after another. An unavailable key is an empty socket.
        const handlers = {
            res: function (btn) {
                vfs.resOpen = !vfs.resOpen;
                btn.classList.toggle('is-open', vfs.resOpen);
                placeResPlate();
            },
            fx: function () { setFxOpen(!vfs.fxOpen); },
            mute: function (btn) {
                vfs.volOpen = !vfs.volOpen;
                btn.classList.toggle('is-open', vfs.volOpen);
                placeVolPlate();
                // Opening the plate is a gesture: if VOL/MUS are up, start music
                // (stale musicEnabled=false or never-unlocked AudioContext).
                if (vfs.volOpen && typeof volumeControlsManager !== 'undefined'
                    && volumeControlsManager.kickMusicIfWanted) {
                    volumeControlsManager.kickMusicIfWanted();
                }
            },
            soundtrack: function () {
                if (typeof soundtrackEditorUI !== 'undefined') soundtrackEditorUI.show();
            },
            wiki: function (btn) {
                if (typeof readmeModal === 'undefined') return;
                if (readmeModal.isVisible()) readmeModal.hide(); else readmeModal.show();
                if (btn) { btn.classList.add('is-open'); setTimeout(function () { btn.classList.remove('is-open'); }, 300); }
            },
            fs: function () {
                const src = document.querySelector('#vfFullscreenBtn') || document.querySelector('.home-station-overlay .hs-fullscreen-btn');
                if (src) src.click();
                else if (typeof vfFullscreen !== 'undefined') vfFullscreen.toggle();
            },
            logout: function () {
                if (typeof homeStationUI !== 'undefined' && homeStationUI.isVisible && homeStationUI.logout) {
                    homeStationUI.logout();
                    return;
                }
                const lo = document.querySelector('.home-station-overlay #hsLogout');
                if (lo) { lo.click(); return; }
                if (typeof profileManager !== 'undefined') profileManager.logout();
                if (typeof startScreenManager !== 'undefined') startScreenManager.show({ forceMenu: true });
            },
            layout: function (btn) {
                if (typeof hudLayoutEditor === 'undefined') return;
                hudLayoutEditor.toggleEdit();
                btn.classList.toggle('is-open', hudLayoutEditor.isEditing());
            },
            hud: function () { setPhOpen(!vfs.phOpen); },
            frameEdit: function (btn) {
                toggleFrameEdit();
                btn.classList.toggle('is-open', !!vfs.frameEditOn);
                // Frame edit lives in Bezel Editor — open FRAME tab when grips turn on.
                if (vfs.frameEditOn && typeof bezelEditorUI !== 'undefined') {
                    if (bezelEditorUI.showTab) bezelEditorUI.showTab('frame');
                    else if (bezelEditorUI.show) bezelEditorUI.show();
                }
            },
            ctxMenu: function (btn) {
                const on = !loadCtxMenuPref();
                saveCtxMenuPref(on);
                btn.classList.toggle('is-open', on);
            },
            save: function (btn) {
                if (typeof hudLayoutEditor === 'undefined') return;
                hudLayoutEditor.save();
                btn.classList.add('is-open');
                setTimeout(function () { btn.classList.remove('is-open'); }, 500);
            },
            reset: function () {
                if (typeof hudLayoutEditor === 'undefined') return;
                hudLayoutEditor.resetLayout();
            },
        };
        const meta = {
            save: ['Save layout', SAVE_ICON], reset: ['Reset layout', RESET_ICON], layout: ['Layout edit', LAYOUT_ICON],
            hud: ['HUD remote', HUD_ICON], frameEdit: ['Frame edit', FRAME_EDIT_ICON],
            ctxMenu: ['Browser context menu', CTX_MENU_ICON],
            res: ['Resolution', RES_ICON], mute: ['Volume', MUTE_ON], soundtrack: ['Music settings', MUSIC_ICON],
            fs: ['Fullscreen', FS_OFF], wiki: ['Wiki / README', WIKI_ICON], fx: ['Settings', FX_ICON], logout: ['Logout', POWER]
        };
        // The keys are static markup in index.html (painted with the first frame); this
        // only wires them. Built here as a fallback if the markup is missing.
        if (!tools) {
            tools = document.createElement('div');
            tools.className = 'vf-bezel-tools';
            Object.keys(meta).forEach(function (key) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.dataset.tool = key;
                btn.title = meta[key][0];
                btn.setAttribute('aria-label', meta[key][0]);
                btn.innerHTML = meta[key][1];
                if (key === 'hud' || key === 'layout' || key === 'save' || key === 'reset' || key === 'frameEdit' || key === 'ctxMenu' || key === 'soundtrack') btn.hidden = true;
                tools.appendChild(btn);
            });
            frame.appendChild(tools);
        }
        // Dev-mode key bar: its own overlay bar (never widens the main strip), draggable by its grip,
        // position cached per machine (percent of the bezel, so it survives resizes / zoom).
        let devBar = frame.querySelector('.vf-bezel-devbar') || document.querySelector('.vf-bezel-devbar'); // may live in the docked sidebar
        if (!devBar) {
            devBar = document.createElement('div');
            devBar.className = 'vf-bezel-tools vf-bezel-devbar';
            devBar.hidden = true;
            devBar.style.pointerEvents = 'auto';
            devBar.innerHTML = '<span class="vf-devbar-grip" title="Drag to move (double-click: reset)" aria-label="Move dev keys"><i></i><i></i><i></i></span>';
            frame.appendChild(devBar);
            bindDevBarDrag(frame, devBar);
        }
        const tq = function (sel) { return tools.querySelector(sel) || devBar.querySelector(sel); };
        bindBezelToolDrag(frame, tools);
        requestAnimationFrame(function () { refitDevBar(frame, devBar); });
        // Older saves / markup without the HUD key: inject it after layout.
        if (!tq('[data-tool="hud"]') && meta.hud) {
            const hudBtn = document.createElement('button');
            hudBtn.type = 'button';
            hudBtn.dataset.tool = 'hud';
            hudBtn.title = meta.hud[0];
            hudBtn.setAttribute('aria-label', meta.hud[0]);
            hudBtn.innerHTML = meta.hud[1];
            hudBtn.hidden = true;
            const after = tq('[data-tool="layout"]');
            if (after && after.nextSibling) after.parentNode.insertBefore(hudBtn, after.nextSibling);
            else devBar.appendChild(hudBtn);
            tools.dataset.wired = '0'; // re-bind so the new key gets a click handler
        }
        // Older saves / markup without the frame-edit key: inject it after HUD.
        if (!tq('[data-tool="frameEdit"]') && meta.frameEdit) {
            const feBtn = document.createElement('button');
            feBtn.type = 'button';
            feBtn.dataset.tool = 'frameEdit';
            feBtn.title = meta.frameEdit[0];
            feBtn.setAttribute('aria-label', meta.frameEdit[0]);
            feBtn.innerHTML = meta.frameEdit[1];
            feBtn.hidden = true;
            const after = tq('[data-tool="hud"]');
            if (after && after.nextSibling) after.parentNode.insertBefore(feBtn, after.nextSibling);
            else devBar.appendChild(feBtn);
            tools.dataset.wired = '0';
        }
        // DevMode: browser context-menu toggle (Inspect / Reload) after frame-edit.
        if (!tq('[data-tool="ctxMenu"]') && meta.ctxMenu) {
            const ctxBtn = document.createElement('button');
            ctxBtn.type = 'button';
            ctxBtn.dataset.tool = 'ctxMenu';
            ctxBtn.title = meta.ctxMenu[0];
            ctxBtn.setAttribute('aria-label', meta.ctxMenu[0]);
            ctxBtn.innerHTML = meta.ctxMenu[1];
            ctxBtn.hidden = true;
            const after = tq('[data-tool="frameEdit"]') || tq('[data-tool="hud"]');
            if (after && after.nextSibling) after.parentNode.insertBefore(ctxBtn, after.nextSibling);
            else devBar.appendChild(ctxBtn);
            tools.dataset.wired = '0';
        }
        // Sound style (music theme) + game speed live in the mute/volume dropdown (#vf-vol).
        tools.querySelectorAll('[data-tool="style"]').forEach(function (n) { n.remove(); });
        tools.querySelectorAll('.vf-bezel-speed').forEach(function (n) { n.remove(); });
        // Older saves / markup without the mute key: inject it just before fullscreen.
        if (!tq('[data-tool="mute"]') && meta.mute) {
            const muteBtn = document.createElement('button');
            muteBtn.type = 'button';
            muteBtn.dataset.tool = 'mute';
            muteBtn.title = meta.mute[0];
            muteBtn.setAttribute('aria-label', meta.mute[0]);
            muteBtn.innerHTML = meta.mute[1];
            const fsSlot = tq('[data-tool="fs"]');
            if (fsSlot) tools.insertBefore(muteBtn, fsSlot);
            else tools.appendChild(muteBtn);
            tools.dataset.wired = '0';
        }
        // Older saves / markup without the soundtrack key: inject it just after mute.
        if (!tq('[data-tool="soundtrack"]') && meta.soundtrack) {
            const stBtn = document.createElement('button');
            stBtn.type = 'button';
            stBtn.dataset.tool = 'soundtrack';
            stBtn.title = meta.soundtrack[0];
            stBtn.setAttribute('aria-label', meta.soundtrack[0]);
            stBtn.innerHTML = meta.soundtrack[1];
            stBtn.hidden = true;
            const muteSlot = tq('[data-tool="mute"]');
            if (muteSlot && muteSlot.nextSibling) tools.insertBefore(stBtn, muteSlot.nextSibling);
            else tools.appendChild(stBtn);
            tools.dataset.wired = '0';
        }
        // Wiki (README modal) key: between fullscreen and the settings remote (mute → fs → wiki → fx → logout).
        if (!tq('[data-tool="wiki"]') && meta.wiki) {
            const wikiBtn = document.createElement('button');
            wikiBtn.type = 'button';
            wikiBtn.dataset.tool = 'wiki';
            wikiBtn.title = meta.wiki[0];
            wikiBtn.setAttribute('aria-label', meta.wiki[0]);
            wikiBtn.innerHTML = meta.wiki[1];
            const fsKey = tq('[data-tool="fs"]');
            if (fsKey && fsKey.nextSibling) tools.insertBefore(wikiBtn, fsKey.nextSibling);
            else tools.appendChild(wikiBtn);
            tools.dataset.wired = '0';
        }
        // Settings remote is the LAST (rightmost) key: mute → fs → wiki → logout → fx.
        const fxSlot = tq('[data-tool="fx"]');
        if (fxSlot && tools.lastElementChild !== fxSlot) {
            tools.appendChild(fxSlot);
        }
        // Retire the old top/bottom switch from existing saved markup.
        frame.querySelectorAll('[data-tool="dock"]').forEach(function (btn) { btn.remove(); });
        if (fxSlot && fxSlot.dataset.icon !== 'remote') {
            fxSlot.dataset.icon = 'remote';
            fxSlot.innerHTML = FX_ICON;
            fxSlot.title = meta.fx[0];
            fxSlot.setAttribute('aria-label', meta.fx[0]);
        }
        // Labelled custom dropdowns (trigger carries the label; no native <select>).
        // Menus are portaled to <html> while open: .vf-bezel is pointer-events:none, so an
        // absolutely positioned panel below the 40px host would not receive hits over the stage.
        const bezelDdMenu = function (host) {
            return host._ddMenu || host.querySelector('.vf-bezel-dd-menu');
        };
        const parkBezelDdMenu = function (host) {
            const menu = bezelDdMenu(host);
            if (!menu) return;
            host._ddMenu = menu;
            menu.classList.remove('is-open');
            menu.style.position = '';
            menu.style.left = '';
            menu.style.top = '';
            menu.style.minWidth = '';
            menu.style.maxHeight = '';
            menu.style.zIndex = '';
            if (menu.parentElement !== host) host.appendChild(menu);
        };
        const placeBezelDdMenu = function (host) {
            const btn = host.querySelector('.vf-bezel-dd-btn');
            const menu = bezelDdMenu(host);
            if (!btn || !menu) return;
            host._ddMenu = menu;
            const r = btn.getBoundingClientRect();
            const edit = menu.classList.contains('vf-bezel-dd-edit');
            const minW = edit ? Math.max(Math.round(r.width), 400) : Math.round(r.width);
            let left = Math.round(r.left);
            const maxLeft = Math.max(8, window.innerWidth - minW - 8);
            if (left > maxLeft) left = maxLeft;
            if (left < 8) left = 8;
            menu.classList.add('is-open');
            menu.style.position = 'fixed';
            menu.style.left = left + 'px';
            menu.style.top = Math.round(r.bottom + 2) + 'px';
            menu.style.minWidth = minW + 'px';
            menu.style.maxHeight = '';
            menu.style.zIndex = '100060';
            if (menu.parentElement !== document.documentElement) document.documentElement.appendChild(menu);
            // Flip above the trigger when the panel would run off the bottom of the viewport.
            const mr = menu.getBoundingClientRect();
            const spaceBelow = window.innerHeight - r.bottom - 8;
            const spaceAbove = r.top - 8;
            if (mr.height > spaceBelow && spaceAbove > spaceBelow) {
                const top = Math.max(8, Math.round(r.top - mr.height - 2));
                menu.style.top = top + 'px';
                menu.style.maxHeight = Math.min(mr.height, spaceAbove) + 'px';
            } else if (mr.height > spaceBelow) {
                menu.style.maxHeight = Math.max(120, spaceBelow) + 'px';
            }
        };
        const closeBezelDd = function (except) {
            document.querySelectorAll('.vf-bezel-voxel.is-open, .vf-bezel-editors.is-open').forEach(function (el) {
                if (el === except) return;
                el.classList.remove('is-open');
                const b = el.querySelector('.vf-bezel-dd-btn');
                if (b) b.setAttribute('aria-expanded', 'false');
                parkBezelDdMenu(el);
            });
        };
        if (!vfs._bezelDdDoc) {
            vfs._bezelDdDoc = 1;
            document.addEventListener('pointerdown', function (e) {
                if (e.target.closest('.vf-bezel-voxel, .vf-bezel-editors, .vf-bezel-dd-menu')) return;
                closeBezelDd();
            }, true);
            window.addEventListener('resize', function () {
                document.querySelectorAll('.vf-bezel-voxel.is-open, .vf-bezel-editors.is-open').forEach(placeBezelDdMenu);
            });
        }
        const wireBezelDdToggle = function (host) {
            const btn = host.querySelector('.vf-bezel-dd-btn');
            if (!btn || btn.dataset.ddBound === '1') return;
            btn.dataset.ddBound = '1';
            host._ddMenu = host.querySelector('.vf-bezel-dd-menu');
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                const open = !host.classList.contains('is-open');
                closeBezelDd(host);
                host.classList.toggle('is-open', open);
                btn.setAttribute('aria-expanded', open ? 'true' : 'false');
                if (open) placeBezelDdMenu(host);
                else parkBezelDdMenu(host);
            });
            ['keydown', 'keyup', 'mousedown'].forEach(function (t) {
                host.addEventListener(t, function (e) { e.stopPropagation(); });
            });
        };
        // DevMode: Voxel Size — trigger reads "VOXEL 0.75×".
        let voxelLab = tq('.vf-bezel-voxel');
        if (voxelLab && !voxelLab.querySelector('.vf-bezel-dd-btn')) {
            voxelLab.remove();
            voxelLab = null;
        }
        if (!voxelLab) {
            voxelLab = document.createElement('div');
            voxelLab.className = 'vf-bezel-voxel';
            voxelLab.title = 'Voxel Size';
            voxelLab.hidden = true;
            voxelLab.innerHTML = '<button type="button" class="vf-bezel-dd-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="Voxel Size">' +
                '<em>VOXEL</em><b>1×</b></button><div class="vf-bezel-dd-menu" role="listbox"></div>';
            tools.insertBefore(voxelLab, tools.firstChild);
            wireBezelDdToggle(voxelLab);
            voxelLab.querySelector('.vf-bezel-dd-menu').addEventListener('click', function (e) {
                const opt = e.target.closest('[data-v]');
                if (!opt) return;
                e.stopPropagation();
                closeBezelDd();
                if (typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.setVoxelSize) {
                    uiAppearanceManager.setVoxelSize(opt.getAttribute('data-v'));
                }
            });
        } else {
            wireBezelDdToggle(voxelLab);
        }
        // DevMode: Editors — trigger is the label "EDIT"; clustered icon tiles.
        let edLab = tq('.vf-bezel-editors');
        // Menu may be portaled to <html> while open — look via _ddMenu, not only host children.
        {
            const edMenu = edLab && bezelDdMenu(edLab);
            const edOk = edLab && edLab.querySelector('.vf-bezel-dd-btn')
                && edMenu && edMenu.querySelector('.vf-bezel-dd-tile');
            if (edLab && !edOk) {
                if (edMenu && edMenu.parentElement === document.documentElement) edMenu.remove();
                edLab.remove();
                edLab = null;
            }
        }
        if (!edLab) {
            const edSvg = function (body) {
                return '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter">' + body + '</svg>';
            };
            const ED_ICONS = {
                backdropEditor: edSvg('<rect x="2" y="3" width="12" height="10"/><circle cx="11" cy="6" r="1.5"/><path d="M2 11l4-3 3 2 2-1 3 2"/>'),
                bezelEditor: edSvg('<rect x="2" y="2" width="12" height="12"/><rect x="5" y="5" width="6" height="6"/>'),
                hudLayoutEditor: HUD_ICON || edSvg('<rect x="2" y="3" width="12" height="10"/><circle cx="6" cy="7" r="2"/><path d="M10 5h2M10 8h2M10 11h2"/>'),
                themeEditor: edSvg('<circle cx="8" cy="8" r="5"/><path d="M8 3v10M3 8h10"/><circle cx="8" cy="8" r="2"/>'),
                faceEditor: edSvg('<circle cx="8" cy="7" r="4"/><path d="M6 6.5h1M9 6.5h1M6.5 9c.8.8 2.2.8 3 0"/><path d="M3 13c1.5-2 8.5-2 10 0"/>'),
                shotBehavior: edSvg('<path d="M2 8h9"/><path d="M11 5l4 3-4 3z"/>'),
                difficultyEditor: edSvg('<path d="M3 13V8a5 5 0 0110 0v5zM6 9h1M9 9h1M6 13v-2M8 13v-2M10 13v-2"/>'),
                abilityEditor: edSvg('<path d="M8 1l2 5h5l-4 3 2 5-5-3-5 3 2-5-4-3h5z"/>'),
                soundtrackEditor: MUSIC_ICON || edSvg('<circle cx="5" cy="12" r="2"/><circle cx="11" cy="10" r="2"/><path d="M7 12V3l6-1v8"/>'),
                startupSound: edSvg('<path d="M3 8h2l3-3v10L5 11H3z"/><path d="M11 5v6M13 3v10"/>'),
                factionCommand: edSvg('<path d="M8 2l5 3v4c0 3-2.5 5-5 6-2.5-1-5-3-5-6V5z"/>'),
                transmissionEditor: edSvg('<path d="M2 8h4M10 8h4M8 4v8"/><circle cx="8" cy="8" r="2"/>'),
                planetEditor: edSvg('<circle cx="8" cy="8" r="5"/><path d="M3 8h10M8 3c2 2 2 8 0 10M8 3c-2 2-2 8 0 10"/>'),
                shipEditor: edSvg('<path d="M8 2l5 12H3z"/><path d="M5 10h6"/>'),
                enemyEditor: edSvg('<path d="M3 6l2-3h6l2 3-2 7H5z"/><path d="M6 7h1M9 7h1M6.5 10h3"/>'),
                componentEditor: edSvg('<rect x="3" y="3" width="4" height="4"/><rect x="9" y="3" width="4" height="4"/><rect x="3" y="9" width="4" height="4"/><path d="M10 10h3v3"/>'),
                assetGen: edSvg('<path d="M3 12V5l5-3 5 3v7l-5 3z"/><path d="M8 2v13M3 5l5 3 5-3"/>'),
                assetGenFaction: edSvg('<path d="M8 2l2 4h4l-3 3 1 4-4-2-4 2 1-4-3-3h4z"/>'),
                assetGenFactionShips: edSvg('<path d="M2 11l3-7h2l3 7M9 11l2-5h2l2 5"/><path d="M3 11h12"/>'),
                storyPurposeEditor: edSvg('<path d="M3 2h8l3 3v9H3z"/><path d="M8 6v4M8 12v.5"/>'),
                menuLayoutEditor: edSvg('<rect x="2" y="3" width="12" height="10"/><path d="M2 7h12M6 7v6M10 7v6"/>'),
                cardLayoutEditor: edSvg('<rect x="2" y="3" width="12" height="10"/><path d="M2 7h12M6 7v6"/>'),
                saveDevDefaults: edSvg('<path d="M3 2h8l3 3v9H3z"/><path d="M5 2v4h5V2M5 14v-5h6v5"/>'),
                devLibraryEditor: edSvg('<path d="M3 2h8l3 3v9H3z"/><path d="M5 6h6M5 9h6M5 12h4"/>'),
                balanceEditor: edSvg('<path d="M2 14h12"/><path d="M3 11V8h2v3zM7 11V4h2v7zM11 11V6h2v5z"/>')
            };
            const EDITOR_CLUSTERS = [
                ['SHELL', [
                    ['bezelEditor', 'BEZEL'],
                    ['backdropEditor', 'BACKDROP'],
                    ['hudLayoutEditor', 'HUD'],
                    ['themeEditor', 'COLORS'],
                    ['menuLayoutEditor', 'MENU LAYOUT'],
                    ['cardLayoutEditor', 'CARDS']
                ]],
                ['COMBAT', [
                    ['shotBehavior', 'SHOT'],
                    ['abilityEditor', 'ABILITY'],
                    ['difficultyEditor', 'DIFFICULTY']
                ]],
                ['SHIPS', [
                    ['shipEditor', 'SHIP'],
                    ['enemyEditor', 'ENEMY'],
                    ['componentEditor', 'PART']
                ]],
                ['WORLD', [
                    ['factionCommand', 'FACTION'],
                    ['planetEditor', 'PLANET'],
                    ['transmissionEditor', 'TX'],
                    ['storyPurposeEditor', 'PURPOSE']
                ]],
                ['SOUND', [
                    ['soundtrackEditor', 'SOUNDTRACK']
                ]],
                ['GEN', [
                    ['assetGen', 'ASSETS'],
                    ['faceEditor', 'PORTRAITS']
                ]],
                ['TOOLS', [
                    ['balanceEditor', 'BALANCE'],
                    ['devLibraryEditor', 'LIBRARY']
                ]]
            ];
            const clusterHtml = EDITOR_CLUSTERS.map(function (cl) {
                return '<section class="vf-bezel-dd-cluster" data-cluster="' + cl[0] + '">' +
                    '<h4>' + cl[0] + '</h4>' +
                    '<div class="vf-bezel-dd-tiles">' +
                    cl[1].map(function (o) {
                        return '<button type="button" class="vf-bezel-dd-tile" role="menuitem" data-tools-action="' + o[0] +
                            '" title="' + o[1] + '" aria-label="' + o[1] + '">' +
                            (ED_ICONS[o[0]] || '') + '<span>' + o[1] + '</span></button>';
                    }).join('') +
                    '</div></section>';
            }).join('');
            const floatToggleHtml = '<button type="button" class="vf-bezel-dd-tile" role="menuitemcheckbox" data-devbar-toggle title="Toggle floating Devbar" aria-label="Toggle floating Devbar" aria-checked="false">' +
                '<span>SHOW DEVBAR</span>' + edSvg('<path d="M2 3h12v8H2zM5 13h6M8 11v2"/><path d="M4 6h2M7 6h1M10 6h2M4 8h1M7 8h2M10 8h2"/>') + '</button>';
            const settingsHtml = '<button type="button" class="vf-bezel-dd-tile" role="menuitem" data-tools-action="devSettings" title="DEV SETTINGS" aria-label="DEV SETTINGS">' +
                edSvg('<circle cx="8" cy="8" r="3"/><path d="M8 1v3M8 12v3M1 8h3M12 8h3M3 3l2 2M11 11l2 2M13 3l-2 2M5 11l-2 2"/>') + '<span>DEV SETTINGS</span></button>';
            const saveHtml = '<footer class="vf-bezel-dd-foot">' + floatToggleHtml + settingsHtml + '<button type="button" class="vf-bezel-dd-tile" role="menuitem" data-tools-action="saveDevDefaults" title="SAVE" aria-label="SAVE">' +
                ED_ICONS.saveDevDefaults + '<span>SAVE</span></button>' +
                '<button type="button" class="vf-bezel-dd-tile" role="menuitem" data-tools-action="deployZipDialog" title="EXPORT DEPLOY ZIP" aria-label="EXPORT DEPLOY ZIP">' +
                edSvg('<path d="M8 2v8M5 7l3 3 3-3M3 12v2h10v-2"/>') + '<span>DEPLOY ZIP</span></button></footer>';
            edLab = document.createElement('div');
            edLab.className = 'vf-bezel-editors';
            edLab.title = 'Editors';
            edLab.hidden = true;
            edLab.innerHTML = '<button type="button" class="vf-bezel-dd-btn" aria-haspopup="menu" aria-expanded="false" aria-label="Editors">' +
                '<em>EDIT</em></button>' +
                '<div class="vf-bezel-dd-menu vf-bezel-dd-edit" role="menu">' +
                '<header class="vf-bezel-dd-head"><em>EDIT</em><span>DEV</span></header>' +
                '<div class="vf-bezel-dd-clusters">' + clusterHtml + '</div>' + saveHtml +
                '</div>';
            const grip = devBar.querySelector('.vf-devbar-grip');
            if (grip && grip.nextSibling) devBar.insertBefore(edLab, grip.nextSibling);
            else if (grip) grip.insertAdjacentElement('afterend', edLab);
            else devBar.appendChild(edLab);
            wireBezelDdToggle(edLab);
            edLab.querySelector('.vf-bezel-dd-menu').addEventListener('click', function (e) {
                const floatToggle = e.target.closest('[data-devbar-toggle]');
                if (floatToggle) {
                    e.stopPropagation();
                    const on = document.documentElement.classList.contains('vf-show-floating-devbar');
                    try { localStorage.setItem('devBarFloatVisible', on ? '0' : '1'); } catch (err) { /* optional */ }
                    syncFloatBar();
                    floatToggle.setAttribute('aria-checked', on ? 'false' : 'true');
                    return;
                }
                const item = e.target.closest('[data-tools-action]');
                if (!item) return;
                e.stopPropagation();
                closeBezelDd();
                if (typeof NS.runToolsAction === 'function') NS.runToolsAction(item.getAttribute('data-tools-action'));
            });
        } else {
            wireBezelDdToggle(edLab);
        }
        // EDIT remote: PIN docks the clustered editor list as a left sidebar; opened editors sit to its right.
        {
            const DOCK_KEY = 'vf-edit-dock';
            const DOCK_W_KEY = 'vf-edit-dock-w';
            const DOCK_SIDE_KEY = 'vf-edit-dock-side';
            const COLL_KEY = 'vf-edit-dock-collapsed';
            const FLOAT_BAR_KEY = 'devBarFloatVisible';
            const syncFloatBar = function () {
                const on = localStorage.getItem(FLOAT_BAR_KEY) === '1';
                document.documentElement.classList.toggle('vf-show-floating-devbar', on);
                const button = document.querySelector('#vf-edit-dock .vf-edit-dock-floatbar');
                if (button) { button.setAttribute('aria-pressed', on ? 'true' : 'false'); button.title = on ? 'Hide floating Devbar' : 'Show floating Devbar'; }
                document.querySelectorAll('[data-devbar-toggle]').forEach(function (item) {
                    item.setAttribute('aria-checked', on ? 'true' : 'false');
                    item.classList.toggle('is-active', on);
                    item.title = on ? 'Hide floating Devbar' : 'Show floating Devbar';
                    const label = item.querySelector('span');
                    if (label) label.textContent = on ? 'HIDE DEVBAR' : 'SHOW DEVBAR';
                });
            };
            syncFloatBar();
            // Top / bottom is always the icon bar.
            const isFlat = function () { const s = dockSide(); return s === 'top' || s === 'bottom'; };
            const isColl = function () { if (isFlat()) return true; try { return localStorage.getItem(COLL_KEY) === '1'; } catch (err) { return false; } };
            const dockW = function () {
                if (isColl()) return 52;
                let w = 176;
                try { w = parseInt(localStorage.getItem(DOCK_W_KEY), 10) || 176; } catch (err) { /* default */ }
                return Math.max(120, Math.min(480, w));
            };
            const dockSide = function () { try { const s = localStorage.getItem(DOCK_SIDE_KEY); return ['right', 'top', 'bottom'].indexOf(s) >= 0 ? s : 'left'; } catch (err) { return 'left'; } };
            const devOnNow = function () { return typeof startScreenManager !== 'undefined' && !!startScreenManager.devMode; };
            const isDocked = function () { try { return localStorage.getItem(DOCK_KEY) === '1'; } catch (err) { return false; } };
            // Dragging the fold button moves the bar to the side of the screen the pointer is on.
            const dragSide = function (e) {
                if (e.button !== 0) return;
                const x0 = e.clientX, y0 = e.clientY;
                let target = null, zones = null;
                // The nearest screen edge wins.
                const edgeAt = function (x, y) {
                    const d = { left: x / window.innerWidth, right: 1 - x / window.innerWidth, top: y / window.innerHeight, bottom: 1 - y / window.innerHeight };
                    return Object.keys(d).sort(function (a, b) { return d[a] - d[b]; })[0];
                };
                const move = function (m) {
                    if (!zones) {
                        if (Math.hypot(m.clientX - x0, m.clientY - y0) < 8) return;
                        zones = document.createElement('div');
                        zones.id = 'vf-dock-zones';
                        zones.innerHTML = [['top', 'OBEN'], ['bottom', 'UNTEN'], ['left', 'LINKS'], ['right', 'RECHTS']].map(function (z) {
                            return '<div data-zone="' + z[0] + '"><b>' + z[1] + '</b></div>';
                        }).join('');
                        document.documentElement.appendChild(zones);
                        document.documentElement.classList.add('vf-dock-moving');
                        const fly = document.getElementById('vf-dock-fly');
                        if (fly) fly.remove();
                    }
                    target = edgeAt(m.clientX, m.clientY);
                    Array.from(zones.children).forEach(function (z) { z.classList.toggle('is-on', z.dataset.zone === target); });
                };
                const up = function (u) {
                    window.removeEventListener('pointermove', move, true);
                    window.removeEventListener('pointerup', up, true);
                    window.removeEventListener('pointercancel', up, true);
                    window.removeEventListener('keydown', esc, true);
                    if (!zones) return;
                    zones.remove();
                    document.documentElement.classList.remove('vf-dock-moving');
                    if (u && u.type === 'pointerup' && target !== dockSide()) {
                        try { localStorage.setItem(DOCK_SIDE_KEY, target); } catch (err) { /* optional */ }
                        syncDock();
                    }
                    // The release must not also count as a click (it would fold the bar).
                    const swallow = function (c) { c.stopPropagation(); c.preventDefault(); };
                    window.addEventListener('click', swallow, true);
                    setTimeout(function () { window.removeEventListener('click', swallow, true); }, 0);
                };
                const esc = function (k) { if (k.key === 'Escape') { k.stopPropagation(); up(); } };
                window.addEventListener('pointermove', move, true);
                window.addEventListener('pointerup', up, true);
                window.addEventListener('pointercancel', up, true);
                window.addEventListener('keydown', esc, true);
            };
            NS.dragDockSide = dragSide;
            const buildDock = function () {
                let dock = document.getElementById('vf-edit-dock');
                if (dock) return dock;
                const menu = bezelDdMenu(edLab);
                const clusters = menu && menu.querySelector('.vf-bezel-dd-clusters');
                if (!clusters) return null;
                dock = document.createElement('aside');
                dock.id = 'vf-edit-dock';
                dock.innerHTML = '<header class="vf-edit-dock-head"><em>EDIT</em>' +
                    '<span class="vf-edit-dock-btns"><button type="button" class="vf-edit-dock-coll" title="Collapse to icons" aria-label="Collapse">&#9664;</button><button type="button" class="vf-edit-dock-side" title="Switch side" aria-label="Switch side">&#8644;</button>' +
                    '<button type="button" class="vf-edit-dock-unpin" title="Unpin sidebar" aria-label="Unpin">UNPIN</button></span>' +
                    '<button type="button" class="vf-edit-dock-exit" title="Exit DevMode (Shift+C)" aria-label="Exit DevMode"><b>&#10005;</b><span>EXIT DEVMODE</span></button></header>' +
                    '<div class="vf-edit-dock-body">' + clusters.outerHTML + '</div>' +
                    (menu.querySelector('.vf-bezel-dd-foot') || { outerHTML: '' }).outerHTML +
                    '<div class="vf-edit-dock-scale" title="Drag: size of the icon column (double-click: full)"></div>' +
                    '<div class="vf-edit-dock-grip" title="Drag to resize"></div>' +
                    '';
                syncFloatBar();
                // CARDS only works on the faction step of pilot creation: kept in the dropdown, not in the sidebar.
                dock.querySelectorAll('[data-tools-action="cardLayoutEditor"]').forEach(function (t) { t.remove(); });
                // Collapsed, the icon bar fills the whole height: each group gets room by its number of buttons.
                dock.querySelectorAll('.vf-edit-dock-body .vf-bezel-dd-cluster').forEach(function (c) {
                    c.style.setProperty('--vf-tiles', c.querySelectorAll('.vf-bezel-dd-tile').length);
                });
                // Local only (no vf prefix): share of the free height the collapsed icon column takes.
                const scale = dock.querySelector('.vf-edit-dock-scale');
                const setIconK = function (k) {
                    k = Math.max(0.4, Math.min(1, Number.isFinite(k) ? k : 1));
                    dock.style.setProperty('--vf-icon-k', k.toFixed(3));
                    dock.style.setProperty('--vf-ico', Math.round(14 + (k - 0.4) * 10) + 'px');
                    try { localStorage.setItem('devDockIconK', k.toFixed(3)); } catch (err) { /* optional */ }
                };
                try { setIconK(parseFloat(localStorage.getItem('devDockIconK'))); } catch (err) { /* default */ }
                scale.addEventListener('pointerdown', function (e) {
                    if (e.button !== 0) return;
                    e.preventDefault();
                    scale.setPointerCapture(e.pointerId);
                    const top = dock.querySelector('.vf-edit-dock-body').getBoundingClientRect().top;
                    const move = function (m) { setIconK((m.clientY - top) / (dock.clientHeight - 150)); };
                    const up = function () {
                        scale.removeEventListener('pointermove', move);
                        scale.removeEventListener('lostpointercapture', up);
                    };
                    scale.addEventListener('pointermove', move);
                    scale.addEventListener('lostpointercapture', up);
                });
                scale.addEventListener('dblclick', function () { setIconK(1); });
                const fold = dock.querySelector('.vf-edit-dock-coll');
                fold.title = 'Drag: move the bar to any screen edge';
                fold.setAttribute('aria-label', 'Move the bar');
                fold.addEventListener('pointerdown', function (e) { e.preventDefault(); dragSide(e); });
                const grip = dock.querySelector('.vf-edit-dock-grip');
                grip.addEventListener('pointerdown', function (e) {
                    if (e.button !== 0) return;
                    e.preventDefault();
                    try { grip.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
                    let raf = 0;
                    const startX = e.clientX, wasColl = isColl();
                    let dragged = false;
                    const move = function (m) {
                        if (Math.abs(m.clientX - startX) > 4) dragged = true;
                        if (!dragged) return;
                        // Pulled narrow = icons only, pulled wide = labelled list.
                        const raw = dockSide() === 'right' ? window.innerWidth - m.clientX : m.clientX;
                        const narrow = raw < 100;
                        if (narrow !== isColl()) {
                            try { localStorage.setItem(COLL_KEY, narrow ? '1' : '0'); } catch (err) { /* optional */ }
                            syncDock();
                        }
                        if (narrow) return;
                        const w = Math.max(120, Math.min(480, raw));
                        document.documentElement.style.setProperty('--vf-dock-w', w + 'px');
                        try { localStorage.setItem(DOCK_W_KEY, String(Math.round(w))); } catch (err) { /* optional */ }
                        if (!raf) raf = requestAnimationFrame(function () { raf = 0; window.dispatchEvent(new Event('resize')); });
                    };
                    const up = function (u) {
                        // Off first, with a style flush: while it is set the width would jump instead of glide.
                        document.documentElement.classList.remove('vf-dock-resizing');
                        void dock.offsetWidth;
                        // A plain click on the handle opens / folds the bar.
                        if (!dragged && u.type === 'pointerup') {
                            try { localStorage.setItem(COLL_KEY, wasColl ? '0' : '1'); } catch (err) { /* optional */ }
                            syncDock();
                        }
                        grip.removeEventListener('pointermove', move);
                        grip.removeEventListener('pointerup', up);
                        grip.removeEventListener('pointercancel', up);
                    };
                    document.documentElement.classList.add('vf-dock-resizing');
                    grip.addEventListener('pointermove', move);
                    grip.addEventListener('pointerup', up);
                    grip.addEventListener('pointercancel', up);
                });
                dock.addEventListener('click', function (e) {
                    e.stopPropagation();
                    if (e.target.closest('[data-devbar-toggle]')) {
                        const on = document.documentElement.classList.contains('vf-show-floating-devbar');
                        try { localStorage.setItem(FLOAT_BAR_KEY, on ? '0' : '1'); } catch (err) { /* optional */ }
                        syncFloatBar();
                        return;
                    }
                    if (e.target.closest('.vf-edit-dock-exit')) {
                        if (devOnNow()) startScreenManager.toggleDevMode();
                        return;
                    }
                    if (e.target.closest('.vf-edit-dock-unpin')) { setDock(false); return; }
                    // Like the column strips: a click on free space folds / unfolds, not only the arrow.
                    if (!e.target.closest('button, a, input, select, label, [data-tools-action], .vf-edit-dock-grip, .vf-edit-dock-scale')) {
                        try { localStorage.setItem(COLL_KEY, isColl() ? '0' : '1'); } catch (err) { /* optional */ }
                        syncDock();
                        return;
                    }
                    if (e.target.closest('.vf-edit-dock-side')) {
                        try { localStorage.setItem(DOCK_SIDE_KEY, dockSide() === 'right' ? 'left' : 'right'); } catch (err) { /* optional */ }
                        syncDock();
                        return;
                    }
                    const item = e.target.closest('[data-tools-action]');
                    if (item && item.closest('.vf-bezel-dd-foot')) { // action only: keep the open editor marked
                        if (typeof NS.runToolsAction === 'function') NS.runToolsAction(item.getAttribute('data-tools-action'));
                        return;
                    }
                    if (item && typeof NS.runToolsAction === 'function') {
                        NS.runToolsAction(item.getAttribute('data-tools-action'));
                    }
                });
                ['pointerdown', 'mousedown', 'keydown', 'keyup'].forEach(function (t) { dock.addEventListener(t, function (e) { e.stopPropagation(); }); });
                // The width glides: fit the stage and the accent bar again once it has arrived.
                dock.addEventListener('transitionend', function (e) {
                    if (e.target !== dock || e.propertyName !== 'width') return;
                    window.dispatchEvent(new Event('resize'));
                    syncDockActive();
                });
                if (window.vfDevRemote) window.vfDevRemote.applyMenu(dock);
                document.documentElement.appendChild(dock); // outside the scaled stage
                // Folding is animated only once the page has settled: nothing glides in on a reload.
                setTimeout(function () { document.documentElement.classList.add('vf-dock-anim'); }, 1500);
                // After a reload the last editor is marked at once and stays marked while it is restored.
                let last = null;
                try { last = localStorage.getItem('vf_open_editor_v1'); } catch (err) { /* optional */ }
                const tile = last && dock.querySelector('.vf-edit-dock-body [data-tools-action="' + last + '"]');
                if (tile) {
                    tile.classList.add('is-active');
                    dock.dataset.currentEditor = last;
                    NS._dockClickAt = Date.now();
                }
                return dock;
            };
            // Which editor is really open right now (opened from the sidebar, the dropdown, a restore after reload, ...).
            const isOpenUi = function (ui) {
                if (!ui) return false;
                try {
                    if (typeof ui.isOpen === 'function') return !!ui.isOpen();
                    if (typeof ui.isVisible === 'function') return !!ui.isVisible();
                    return ui.visible === true || ui.isVisible === true || ui.active === true;
                } catch (err) { return false; }
            };
            // Editors without a visible flag: judge by their overlay element.
            const OVERLAY_IDS = { soundtrackEditor: 'soundtrackEditorOverlay', startupSound: 'startupSoundOverlay',
                transmissionEditor: 'transmissionEditorOverlay', storyPurposeEditor: 'storyPurposeOverlay', planetEditor: 'planetEditorOverlay',
                shipEditor: 'shipEditorOverlay', enemyEditor: 'enemyEditorOverlay', difficultyEditor: 'difficultyEditorOverlay', abilityEditor: 'abilityEditorOverlay',
                factionCommand: 'factionCommandOverlay', backdropEditor: 'backdropEditorOverlay', devLibraryEditor: 'devLibraryOverlay', balanceEditor: 'balanceEditorOverlay' };
            const overlayShown = function (action) {
                const el = OVERLAY_IDS[action] && document.getElementById(OVERLAY_IDS[action]);
                if (!el || el.classList.contains('hidden') || el.hidden) return false;
                const cs = getComputedStyle(el);
                return cs.display !== 'none' && cs.visibility !== 'hidden';
            };
            const openEditorActions = function () {
                const out = [];
                const add = function (action, ui) { if (isOpenUi(ui) || overlayShown(action)) out.push(action); };
                if (vfs.phOpen || (typeof hudLayoutEditor !== 'undefined' && hudLayoutEditor && hudLayoutEditor.isOpen && hudLayoutEditor.isOpen())) out.push('hudLayoutEditor');
                add('shotBehavior', typeof shotBehaviorEditorUI !== 'undefined' ? shotBehaviorEditorUI : null);
                add('difficultyEditor', typeof difficultyEditorUI !== 'undefined' ? difficultyEditorUI : null);
                add('abilityEditor', typeof abilityEditorUI !== 'undefined' ? abilityEditorUI : null);
                add('themeEditor', typeof themeEditorUI !== 'undefined' ? themeEditorUI : null);
                add('shipEditor', typeof shipEditorUI !== 'undefined' ? shipEditorUI : null);
                add('enemyEditor', typeof enemyEditorUI !== 'undefined' ? enemyEditorUI : null);
                add('planetEditor', typeof planetEditorUI !== 'undefined' ? planetEditorUI : null);
                add('transmissionEditor', typeof transmissionEditorUI !== 'undefined' ? transmissionEditorUI : null);
                add('storyPurposeEditor', typeof storyPurposeEditorUI !== 'undefined' ? storyPurposeEditorUI : null);
                add('factionCommand', typeof factionCommandUI !== 'undefined' ? factionCommandUI : null);
                add('soundtrackEditor', typeof soundtrackEditorUI !== 'undefined' ? soundtrackEditorUI : null);
                add('startupSound', typeof startupSoundEditorUI !== 'undefined' ? startupSoundEditorUI : null);
                add('bezelEditor', typeof bezelEditorUI !== 'undefined' ? bezelEditorUI : null);
                add('menuLayoutEditor', typeof menuLayoutEditorUI !== 'undefined' ? menuLayoutEditorUI : null);
                add('backdropEditor', typeof backdropEditorUI !== 'undefined' ? backdropEditorUI : null);
                add('componentEditor', typeof componentEditorUI !== 'undefined' ? componentEditorUI : null);
                if (typeof cardLayoutEditor !== 'undefined' && cardLayoutEditor.isPanelOpen()) out.push('cardLayoutEditor');
                if (overlayShown('devLibraryEditor')) out.push('devLibraryEditor');
                if (overlayShown('balanceEditor')) out.push('balanceEditor');
                const ag = typeof assetGenUI !== 'undefined' ? assetGenUI : window.assetGenUI;
                if (ag && ag.visible) {
                    const t = ag.typeId;
                    out.push(t === 'portrait' ? 'faceEditor' : t === 'faction' ? 'assetGenFaction' : t === 'factionShip' ? 'assetGenFactionShips' : 'assetGen');
                }
                return out;
            };
            NS.openEditorActions = openEditorActions;
            // Remember which editor is open, so a reload can bring it back straight away.
            const cacheOpenEditor = function (open, dock) {
                try {
                    if (open.length) {
                        const picked = dock && dock.dataset.currentEditor;
                        let action = open.indexOf(picked) >= 0 ? picked : open[0];
                        if (action === 'faceEditor' || /^assetGen/.test(action)) action = 'assetGen';
                        NS._editorSeen = true;
                        if (localStorage.getItem('vf_open_editor_v1') !== action) localStorage.setItem('vf_open_editor_v1', action);
                    } else if (NS._editorSeen && Date.now() - (NS._dockClickAt || 0) > 4000) {
                        NS._editorSeen = false;
                        localStorage.removeItem('vf_open_editor_v1');
                    }
                } catch (err) { /* storage unavailable */ }
            };
            const syncDockActive = function () {
                const dock = document.getElementById('vf-edit-dock');
                let open = openEditorActions();
                cacheOpenEditor(open, dock);
                if (!dock) return;
                open = open.map(function (action) {
                    return /^assetGen/.test(action) ? 'assetGen' : action;
                });
                // The tile the user picked keeps the highlight, even if another editor is still open behind it.
                if (open.indexOf(dock.dataset.currentEditor) >= 0) open = [dock.dataset.currentEditor];
                if (!open.length && Date.now() - (NS._dockClickAt || 0) < 4000) return;   // an editor chunk may still be loading
                let activeTile = null;
                dock.querySelectorAll('.vf-bezel-dd-tile').forEach(function (tile) {
                    const on = open.includes(tile.dataset.toolsAction);
                    if (tile.classList.contains('is-active') !== on) tile.classList.toggle('is-active', on);
                    if (on) {
                        if (!activeTile) activeTile = tile;
                        if (tile.getAttribute('aria-current') !== 'page') tile.setAttribute('aria-current', 'page');
                    } else if (tile.hasAttribute('aria-current')) tile.removeAttribute('aria-current');
                });
                const cur = dock.querySelector('#vfEditDockCurrent');
                const label = activeTile ? activeTile.getAttribute('aria-label') || activeTile.textContent.trim() : 'CHOOSE EDITOR';
                if (cur && cur.textContent !== label) cur.textContent = label;
                const cluster = activeTile?.closest('.vf-bezel-dd-cluster')?.dataset.cluster;
                if (cluster && dock.dataset.openCluster !== cluster) dock.dataset.openCluster = cluster;
                else if (!cluster && dock.hasAttribute('data-open-cluster')) delete dock.dataset.openCluster;
            };
            NS.syncDockActive = syncDockActive;
            // Icon-only dock: hovering an item shows just ITS label as a flyout beside the bar (outside the scroll clip).
            if (!NS._dockTipBound) {
                NS._dockTipBound = true;
                // Hovering a collapsed tile: its whole cluster widens into labelled rows (like the type strip).
                const WIDTH = 240;
                let watch = null;
                const hideTip = function () {
                    if (watch) document.removeEventListener('pointermove', watch, true);
                    watch = null;
                    const t = document.getElementById('vf-dock-fly');
                    if (!t) return;
                    // Fades out under a new id, so a following cluster can open at the same time.
                    t.id = '';
                    t.className += ' vf-dock-fly-out';
                    setTimeout(function () { t.remove(); }, 200);
                };
                document.addEventListener('mouseover', function (e) {
                    const tile = e.target && e.target.closest && e.target.closest('#vf-edit-dock.is-collapsed .vf-edit-dock-body .vf-bezel-dd-tile');
                    // The four buttons on top (fold, exit, settings, save) open together like a cluster.
                    const top = !tile && e.target && e.target.closest && e.target.closest('#vf-edit-dock.is-collapsed :is(.vf-edit-dock-coll, .vf-edit-dock-exit, .vf-bezel-dd-foot .vf-bezel-dd-tile)');
                    const cl = top ? top.closest('#vf-edit-dock') : tile && tile.closest('.vf-bezel-dd-cluster');
                    if (!cl) return;
                    const group = top ? 'TOP' : cl.getAttribute('data-cluster');
                    const open = document.getElementById('vf-dock-fly');
                    if (open && open._cluster === cl) return;
                    hideTip();
                    const right = cl.closest('#vf-edit-dock').classList.contains('is-right');
                    const box = document.createElement('div');
                    box.id = 'vf-dock-fly';
                    box._cluster = cl;
                    box.setAttribute('data-cluster', group);
                    if (right) box.className = 'is-right';
                    const dockEl = cl.closest('#vf-edit-dock');
                    const flat = dockEl.classList.contains('is-top') ? 'top' : dockEl.classList.contains('is-bottom') ? 'bottom' : '';
                    const tiles = Array.from(cl.querySelectorAll(top ? '.vf-edit-dock-coll, .vf-edit-dock-exit, .vf-bezel-dd-foot .vf-bezel-dd-tile' : '.vf-bezel-dd-tile:not(.vf-menu-off)'));
                    let edge = 0;
                    tiles.forEach(function (t, i) {
                        // The former fold button is the grabber.
                        const fold = t.classList.contains('vf-edit-dock-coll');
                        const name = fold ? 'Move' : t.getAttribute('aria-label') || t.getAttribute('title') || '';
                        // The native title bubble would double the rows.
                        t.removeAttribute('title');
                        const r = t.getBoundingClientRect();
                        edge = right ? r.right - WIDTH : r.left;
                        const row = document.createElement('div');
                        row.setAttribute('role', 'menuitem');
                        if (t.classList.contains('is-active')) row.className = 'is-on';
                        // Up to the next row: gaps between the buttons would show the editor through.
                        const next = tiles[i + 1];
                        const height = next ? next.getBoundingClientRect().top - r.top : r.height;
                        row.style.cssText = 'left:' + edge + 'px;top:' + r.top + 'px;height:' + height + 'px';
                        if (flat) {
                            // Horizontal bar: every name sits right over (bottom bar) or under (top bar) its own button.
                            const bar = dockEl.getBoundingClientRect();
                            const w = Math.max(r.width, name.length * 10 + 20);
                            const x = Math.max(0, Math.min(window.innerWidth - w, r.left + (r.width - w) / 2));
                            row.style.cssText = 'left:' + x + 'px;top:' + (flat === 'top' ? bar.bottom : bar.top - 36) + 'px;width:' + w + 'px;height:36px';
                            row.classList.add('is-flat');
                        }
                        row.style.setProperty('--vf-from', r.width + 'px');
                        const face = document.createElement('span');
                        face.style.width = r.width + 'px';
                        const icon = t.querySelector('svg');
                        if (icon) face.appendChild(icon.cloneNode(true));
                        else face.textContent = fold ? '\u283F' : (t.querySelector('b') || t).textContent.trim();
                        if (flat) row.append(document.createTextNode(name));
                        else row.append(face, document.createTextNode(name));
                        if (fold) row.addEventListener('pointerdown', function (ev) { ev.preventDefault(); if (NS.dragDockSide) NS.dragDockSide(ev); });
                        row.addEventListener('click', function (ev) { ev.stopPropagation(); hideTip(); t.click(); });
                        box.appendChild(row);
                    });
                    const first = tiles[0].getBoundingClientRect(), last = tiles[tiles.length - 1].getBoundingClientRect();
                    const head = document.createElement('b');
                    head.textContent = group;
                    head.style.cssText = 'left:' + (right ? edge : edge + first.width) + 'px;top:' + (first.top - 24) + 'px;width:' + (WIDTH - first.width) + 'px';
                    if (!top && !flat) box.appendChild(head);
                    document.documentElement.appendChild(box);
                    // Open / closed by pointer position only: enter / leave events would make the rows flicker.
                    const area = flat && dockEl.getBoundingClientRect();
                    watch = function (m) {
                        if (flat) {
                            // The button row of this group plus the row of names next to it.
                            const from = flat === 'top' ? area.top : area.top - 44;
                            const to = flat === 'top' ? area.bottom + 44 : area.bottom;
                            if (m.clientX < first.left - 24 || m.clientX > last.right + 24 || m.clientY < from || m.clientY > to) hideTip();
                            return;
                        }
                        if (m.clientX < edge - 8 || m.clientX > edge + WIDTH + 8 || m.clientY < first.top - 3 || m.clientY > last.bottom + 3) hideTip();
                    };
                    document.addEventListener('pointermove', watch, true);
                }, true);
                document.addEventListener('scroll', hideTip, true);
                document.addEventListener('click', hideTip, true);
                document.documentElement.addEventListener('mouseleave', hideTip);
            }
            // Editor labels: category (icon + colour) by keyword, set as data-lbl-cat; the look is pure CSS (::before).
            const LBL_CATS = [
                ['time', /speed|velocity|rate|delay|time|cooldown|interval|duration|fire|tempo|bpm|lifetime|life\b/i],
                ['combat', /damage|dmg|power|health|hp\b|armor|shield|pierce|homing|crit|knock|attack|weapon|bullet|shot/i],
                ['shape', /count|amount|spread|angle|spacing|wave|amp|size|width|height|radius|scale|length|offset|rotation|curve|layer|pattern|shape|x\b|y\b/i],
                ['color', /colou?r|hue|sat|light|glow|alpha|opacity|tint|bright|contrast|gradient|palette|theme|frame|bezel/i],
                ['audio', /sound|volume|pitch|music|freq|audio|track|sfx|voice|mix|reverb/i],
                ['energy', /energy|cost|mana|price|credit|reward|loot|drop|xp|score/i],
                ['name', /name|title|text|label|desc|id\b|story|dialog|line|tx\b/i]
            ];
            const decorateLabels = function () {
                document.querySelectorAll('.planet-editor-overlay .pe-row > label:not([data-lbl-cat]), .planet-editor-overlay .pe-ability-group-title:not([data-lbl-cat])').forEach(function (el) {
                    const t = (el.textContent || '').trim();
                    let cat = 'misc';
                    if (el.classList.contains('pe-ability-group-title')) cat = 'group';
                    else for (let i = 0; i < LBL_CATS.length; i++) if (LBL_CATS[i][1].test(t)) { cat = LBL_CATS[i][0]; break; }
                    el.setAttribute('data-lbl-cat', cat);
                    const row = el.closest('.pe-row');
                    if (row) row.setAttribute('data-lbl-cat', cat);
                });
            };
            if (!NS._lblObs && window.MutationObserver) {
                let raf = 0;
                NS._lblObs = new MutationObserver(function () { if (!raf) raf = requestAnimationFrame(function () { raf = 0; decorateLabels(); }); });
                NS._lblObs.observe(document.body, { childList: true, subtree: true });
                decorateLabels();
            }
            // Close every open editor before another one is opened from the dock (so editors switch instead of stacking).
            NS.closeOpenEditors = function (exceptAction, options) {
                // The small HUD remote is an independent tool window. Menu
                // restoration and editor selection both call this cleanup path;
                // neither should dismiss a HUD remote the user just opened.
                const list = [
                    ['shotBehavior', typeof shotBehaviorEditorUI !== 'undefined' ? shotBehaviorEditorUI : null],
                    ['difficultyEditor', typeof difficultyEditorUI !== 'undefined' ? difficultyEditorUI : null],
                    ['abilityEditor', typeof abilityEditorUI !== 'undefined' ? abilityEditorUI : null],
                    ['themeEditor', typeof themeEditorUI !== 'undefined' ? themeEditorUI : null],
                    ['shipEditor', typeof shipEditorUI !== 'undefined' ? shipEditorUI : null],
                    ['enemyEditor', typeof enemyEditorUI !== 'undefined' ? enemyEditorUI : null],
                    ['planetEditor', typeof planetEditorUI !== 'undefined' ? planetEditorUI : null],
                    ['transmissionEditor', typeof transmissionEditorUI !== 'undefined' ? transmissionEditorUI : null],
                    ['storyPurposeEditor', typeof storyPurposeEditorUI !== 'undefined' ? storyPurposeEditorUI : null],
                    ['factionCommand', typeof factionCommandUI !== 'undefined' ? factionCommandUI : null],
                    ['soundtrackEditor', typeof soundtrackEditorUI !== 'undefined' ? soundtrackEditorUI : null],
                    ['startupSound', typeof startupSoundEditorUI !== 'undefined' ? startupSoundEditorUI : null],
                    ['bezelEditor', typeof bezelEditorUI !== 'undefined' ? bezelEditorUI : null],
                    ['menuLayoutEditor', typeof menuLayoutEditorUI !== 'undefined' ? menuLayoutEditorUI : null],
                    ['backdropEditor', typeof backdropEditorUI !== 'undefined' ? backdropEditorUI : null],
                    ['componentEditor', typeof componentEditorUI !== 'undefined' ? componentEditorUI : null],
                    ['balanceEditor', window.balanceEditorUI || null],
                    ['assetGen', typeof assetGenUI !== 'undefined' ? assetGenUI : window.assetGenUI]
                ];
                if (exceptAction !== 'hudLayoutEditor' && typeof hudLayoutEditor !== 'undefined' && hudLayoutEditor.isOpen && hudLayoutEditor.isOpen()) {
                    try { hudLayoutEditor.toggleEdit(); } catch (err) { console.error('[editors] close failed hudLayoutEditor', err); }
                }
                if (exceptAction !== 'cardLayoutEditor' && typeof cardLayoutEditor !== 'undefined' && cardLayoutEditor.isPanelOpen()) cardLayoutEditor.closePanel();
                list.forEach(function (e) {
                    const ui = e[1];
                    if (!ui || e[0] === exceptAction || !(isOpenUi(ui) || overlayShown(e[0]))) return;
                    // Switching editors must not run the "back to settings" navigation of the closed one.
                    if (e[0] === 'assetGen') ui.returnToSettings = false;
                    if (ui._returnToSettings) ui._returnToSettings = false;
                    try {
                        if (e[0] === 'assetGen' && options?.switching) ui.hide({ switching: true });
                        else if (typeof ui.hide === 'function') ui.hide();
                        else if (typeof ui.close === 'function') ui.close();
                    } catch (err) { console.error('[editors] close failed', e[0], err); }
                });
                const dl = document.getElementById('devLibraryOverlay');
                if (dl && exceptAction !== 'devLibraryEditor' && !dl.classList.contains('hidden')) {
                    try { if (window.devLibraryEditorUI && window.devLibraryEditorUI.hide) window.devLibraryEditorUI.hide(); } catch (err) {}
                }
            };
            if (!NS._dockActiveTimer) NS._dockActiveTimer = setInterval(syncDockActive, 400);
            const setDock = function (on) {
                try { localStorage.setItem(DOCK_KEY, on ? '1' : '0'); } catch (err) { /* optional */ }
                syncDock();
            };
            const syncDock = function () {
                const on = isDocked() && devOnNow();
                const dock = document.getElementById('vf-edit-dock');
                document.documentElement.classList.toggle('vf-edit-docked', on);
                // DEV REMOTE comes and goes with the sidebar; it reopens if it was open.
                const remote = document.getElementById('vf-dev-settings');
                let remoteWasOpen = false;
                try { remoteWasOpen = localStorage.getItem('devRemoteOpen') === '1'; } catch (err) { /* optional */ }
                if (!on && remote) remote.remove();
                else if (on && !remote && remoteWasOpen && typeof NS.runToolsAction === 'function') NS.runToolsAction('devSettings');
                if (devOnNow() && NS.adoptDockEditors) NS.adoptDockEditors();
                document.documentElement.style.setProperty('--vf-dock-w', dockW() + 'px');
                ['right', 'top', 'bottom'].forEach(function (side) { document.documentElement.classList.toggle('vf-edit-dock-' + side, on && dockSide() === side); });
                if (isFlat()) document.documentElement.style.setProperty('--vf-dock-w', '0px');
                if (dock) dock.classList.toggle('is-collapsed', isColl());
                if (dock) ['right', 'top', 'bottom'].forEach(function (side) { dock.classList.toggle('is-' + side, dockSide() === side); });
                if (on) { const d2 = buildDock(); if (d2) { ['right', 'top', 'bottom'].forEach(function (side) { d2.classList.toggle('is-' + side, dockSide() === side); }); d2.classList.toggle('is-collapsed', isColl()); } }
                else if (dock) {
                    dock.remove();
                }
                // The stage re-fits into the space beside the sidebar - only when the layout really changed
                // (syncBezelTools runs on every resize: an unconditional event here loops forever).
                const sig = (on ? '1' : '0') + dockSide() + dockW();
                if (NS._dockSig !== sig) {
                    const first = NS._dockSig === undefined;
                    NS._dockSig = sig;
                    if (!(first && !on)) window.dispatchEvent(new Event('resize'));
                }
            };
            NS.syncEditDock = syncDock;
            if (edLab && !edLab.dataset.dockWired) {
                edLab.dataset.dockWired = '1';
                // Docked: the EDIT button just unpins; the dropdown stays closed.
                edLab.addEventListener('click', function (e) {
                    if (!document.documentElement.classList.contains('vf-edit-docked')) return;
                    if (e.target.closest('.vf-bezel-dd-btn')) { e.stopPropagation(); e.preventDefault(); setDock(false); }
                }, true);
                // Maximize: opens the editors as the docked sidebar in one click.
                if (!devBar.querySelector('.vf-dock-max')) {
                    const mx = document.createElement('button');
                    mx.type = 'button';
                    mx.className = 'vf-dock-max';
                    mx.title = 'Open editors as sidebar';
                    mx.setAttribute('aria-label', 'Open editors as sidebar');
                    mx.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><path d="M2 2h12v12H2z"/><path d="M6 2v12"/></svg>';
                    mx.addEventListener('click', function (e) { e.stopPropagation(); e.preventDefault(); closeBezelDd(); setDock(true); });
                    ['pointerdown', 'mousedown'].forEach(function (t) { mx.addEventListener(t, function (e) { e.stopPropagation(); }); });
                    edLab.insertAdjacentElement('afterend', mx); // own tool key beside EDIT, same size as the others
                }
                const head = edLab.querySelector('.vf-bezel-dd-head');
                if (head && !head.querySelector('.vf-dd-pin')) {
                    const pin = document.createElement('button');
                    pin.type = 'button';
                    pin.className = 'vf-dd-pin';
                    pin.textContent = 'PIN';
                    pin.title = 'Keep as sidebar (remote)';
                    pin.addEventListener('click', function (e) { e.stopPropagation(); closeBezelDd(); setDock(true); });
                    head.insertBefore(pin, head.lastElementChild);
                }
            }
            syncDock();
        }
        // Dev keys live in the overlay DevBar (voxel, editors, layout, HUD, frame, ctx, music).
        ['.vf-bezel-voxel', '.vf-bezel-editors', '[data-tool="save"]', '[data-tool="reset"]', '[data-tool="layout"]', '[data-tool="hud"]',
            '[data-tool="frameEdit"]', '[data-tool="ctxMenu"]', '[data-tool="soundtrack"]'].forEach(function (sel) {
            const el = tq(sel);
            if (el && el.parentNode !== devBar) devBar.appendChild(el);
        });
        // Keep EDIT next to VOXEL (after grip).
        if (edLab && voxelLab && edLab.parentNode === devBar && voxelLab.parentNode === devBar) {
            voxelLab.insertAdjacentElement('afterend', edLab);
        }
        {
            const mx2 = devBar.querySelector('.vf-dock-max');
            if (mx2 && edLab && edLab.parentNode === devBar && edLab.nextElementSibling !== mx2) edLab.insertAdjacentElement('afterend', mx2);
        }
        if (devBar.dataset.wired !== '1') devBar.dataset.wired = '0';
        if (tools.dataset.wired !== '1') {
            tools.dataset.wired = '1';
            tools.style.pointerEvents = 'auto';
            Object.keys(handlers).forEach(function (key) {
                const btn = tq('[data-tool="' + key + '"]');
                if (!btn || btn.dataset.phBound === '1') return;
                btn.dataset.phBound = '1';
                btn.addEventListener('click', function (e) { e.stopPropagation(); handlers[key](btn); });
            });
            const fxb = tq('[data-tool="fx"]');
            if (fxb) fxb.setAttribute('data-fx-toggle', '');
            requestAnimationFrame(function () { placeResPlate(); placeFxPlate(); placeVolPlate(); });
        }
        const q = function (k) { return tq('[data-tool="' + k + '"]'); };
        const setOff = function (btn, off) {
            btn.classList.toggle('is-off', off);
            btn.disabled = off;
        };
        q('res').classList.toggle('is-open', vfs.resOpen);
        q('fx').classList.toggle('is-open', vfs.fxOpen);
        const muteBtn = q('mute');
        if (muteBtn) {
            muteBtn.classList.toggle('is-open', vfs.volOpen);
            const vol = (typeof volumeControlsManager !== 'undefined') ? volumeControlsManager.getMasterVolume() : 0.1;
            const isMuted = vol <= 0;
            if (muteBtn.dataset.state !== (isMuted ? '1' : '0')) {
                muteBtn.dataset.state = isMuted ? '1' : '0';
                muteBtn.innerHTML = isMuted ? MUTE_OFF : MUTE_ON;
                muteBtn.title = isMuted ? 'Unmute' : 'Volume';
                muteBtn.setAttribute('aria-label', muteBtn.title);
            }
        }
        const soundtrackBtn = q('soundtrack');
        if (soundtrackBtn) {
            const devOn = typeof startScreenManager !== 'undefined' && !!startScreenManager.devMode;
            soundtrackBtn.hidden = !devOn;
        }
        {
            const voxelDev = typeof startScreenManager !== 'undefined' && !!startScreenManager.devMode;
            voxelLab.hidden = !voxelDev;
            if (edLab) edLab.hidden = !voxelDev;
            if (voxelDev && typeof uiAppearanceManager !== 'undefined') {
                const opts = uiAppearanceManager.getVoxelSizeOptions
                    ? uiAppearanceManager.getVoxelSizeOptions()
                    : ['0.25', '0.5', '0.75', '1', '2', '3', '4', '5', '6', '7', '8'];
                const cur = String(uiAppearanceManager.voxelSize || '1');
                const voxelBtn = voxelLab.querySelector('.vf-bezel-dd-btn b');
                const voxelMenu = bezelDdMenu(voxelLab);
                const optKey = opts.join('|') + '#' + cur;
                if (voxelMenu && voxelMenu.dataset.opts !== optKey) {
                    voxelMenu.dataset.opts = optKey;
                    voxelMenu.innerHTML = opts.map(function (o) {
                        const on = String(o) === cur ? ' aria-selected="true" class="is-on"' : '';
                        return '<button type="button" role="option" data-v="' + o + '"' + on + '>' + o + '×</button>';
                    }).join('');
                    if (voxelLab.classList.contains('is-open')) placeBezelDdMenu(voxelLab);
                }
                if (voxelBtn && voxelBtn.textContent !== cur + '×') voxelBtn.textContent = cur + '×';
            }
        }
        const fsOk = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
        const fsBtn = q('fs');
        setOff(fsBtn, !fsOk);
        const fsOn = !!(document.fullscreenElement || document.webkitFullscreenElement);
        const fsHtml = fsOn ? FS_ON : FS_OFF;
        if (fsBtn.dataset.state !== (fsOn ? '1' : '0')) {
            fsBtn.dataset.state = fsOn ? '1' : '0';
            fsBtn.innerHTML = fsHtml;
            fsBtn.title = fsOn ? 'Exit fullscreen' : 'Fullscreen';
            fsBtn.setAttribute('aria-label', fsBtn.title);
        }
        // Available whenever a pilot is logged in (not only once the station UI has rendered).
        let logged = document.documentElement.hasAttribute('data-vf-logged');
        if (typeof profileManager !== 'undefined' && profileManager.getActiveProfile) {
            logged = !!profileManager.getActiveProfile();
            if (logged !== document.documentElement.hasAttribute('data-vf-logged')) {
                if (logged) document.documentElement.setAttribute('data-vf-logged', '1');
                else document.documentElement.removeAttribute('data-vf-logged');
            }
        }
        const logoutBtn = q('logout');
        setOff(logoutBtn, !logged);
        // Hide outright during a fight — a visible power/logout button over combat invites mis-taps.
        logoutBtn.hidden = document.documentElement.classList.contains('vf-game-shown');
        const devOn = typeof startScreenManager !== 'undefined' && !!startScreenManager.devMode;
        devBar.hidden = !devOn;
        const nowEditing = devOn && typeof hudLayoutEditor !== 'undefined' && hudLayoutEditor.isEditing();
        const layoutBtn = q('layout');
        if (layoutBtn) {
            layoutBtn.hidden = !devOn;
            layoutBtn.classList.toggle('is-open', nowEditing);
            // The button itself becomes the exit: clicking it again always ends the same edit
            // session it started, so once editing it should read as "cancel", not still as
            // "open layout edit" sitting there pressed.
            const editState = nowEditing ? '1' : '0';
            if (layoutBtn.dataset.state !== editState) {
                layoutBtn.dataset.state = editState;
                layoutBtn.innerHTML = nowEditing ? LAYOUT_CANCEL_ICON : LAYOUT_ICON;
                layoutBtn.title = nowEditing ? 'Cancel layout edit' : 'Layout edit';
                layoutBtn.setAttribute('aria-label', layoutBtn.title);
            }
        }
        const hudBtn = q('hud');
        if (hudBtn) {
            // The second remote: make it obvious in dev mode (amber key + "HUD" caption + clearer tooltip).
            if (!hudBtn.querySelector('.vf-tool-tag')) {
                const tag = document.createElement('span');
                tag.className = 'vf-tool-tag';
                tag.textContent = 'HUD';
                tag.setAttribute('aria-hidden', 'true');
                hudBtn.appendChild(tag);
            }
            hudBtn.classList.add('is-dev-remote');
            hudBtn.title = 'HUD remote (Dev Mode) — pilot plate, crest, outside screens';
            hudBtn.setAttribute('aria-label', 'HUD remote (Dev Mode)');
            hudBtn.hidden = !devOn;
            hudBtn.classList.toggle('is-open', !!vfs.phOpen);
        }
        // DevMode's explicit toggle closes editors. A transient tool sync during
        // screen loading must not dismiss an already opened HUD remote.
        const frameEditBtn = q('frameEdit');
        if (frameEditBtn) {
            frameEditBtn.hidden = !devOn;
            frameEditBtn.classList.toggle('is-open', !!vfs.frameEditOn);
        }
        if (!devOn && vfs.frameEditOn) toggleFrameEdit(false);
        if (vfs.frameEditOn) renderFrameEditGrips();
        const ctxMenuBtn = q('ctxMenu');
        if (ctxMenuBtn) {
            ctxMenuBtn.hidden = !devOn;
            // Preference persists, but the browser menu is only allowed while DevMode is on.
            const ctxOn = !!devOn && loadCtxMenuPref();
            window.vfAllowBrowserCtxMenu = ctxOn;
            ctxMenuBtn.classList.toggle('is-open', ctxOn);
        } else if (!devOn) {
            window.vfAllowBrowserCtxMenu = false;
        }
        const saveBtn = q('save');
        if (saveBtn) saveBtn.hidden = !nowEditing;
        const resetBtn = q('reset');
        if (resetBtn) resetBtn.hidden = !nowEditing;
    }
    // Event-driven bezel sync (no document-wide MutationObserver / 500ms poll).
    // Callers dispatch `vf-bezel-tools-sync` after login, fullscreen, faction, or tool changes.
    let bezelToolsRaf = 0;
    function scheduleBezelTools() {
        if (bezelToolsRaf) return;
        bezelToolsRaf = requestAnimationFrame(function () {
            bezelToolsRaf = 0;
            syncBezelTools();
            // Badge is independent of #vf-bezel (see syncDevBadge comment); keep it in
            // lockstep when DevMode flips via Shift+C / vf-bezel-tools-sync.
            syncDevBadge();
        });
    }
    window.addEventListener('vf-bezel-tools-sync', scheduleBezelTools);
    // One Shift+C for every screen, on and off: editors and some screens swallow or skip the key.
    window.addEventListener('keydown', function (e) {
        if (!e.shiftKey || e.code !== 'KeyC' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
        if (typeof startScreenManager === 'undefined' || !startScreenManager.toggleDevMode) return;
        const t = e.target;
        if (t && (t.isContentEditable || t.tagName === 'TEXTAREA' ||
            (t.tagName === 'INPUT' && !/^(range|checkbox|radio|color|button)$/.test(t.type)))) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        startScreenManager.toggleDevMode();
    }, true);
    window.addEventListener('vf-pilot-changed', scheduleBezelTools);
    window.addEventListener('resize', scheduleBezelTools);
    document.addEventListener('fullscreenchange', scheduleBezelTools);
    // Dev mode can flip without touching the DOM (e.g. Shift+C while in combat).
    setInterval(function () {
        try {
            if (localStorage.getItem('vf_dev_mode_v1') === 'true') scheduleBezelTools();
        } catch (e) { /* ignore */ }
    }, 2000);

    // The slider plate (fixed pixel size, outside the scaled stage) unfolds to the
    // left of the tool buttons, inside the bezel's top strip.
    function placeResPlate() {
        const plate = document.getElementById('vf-res');
        const tools = document.querySelector('.vf-bezel-tools');
        if (!plate) return;
        plate.style.display = vfs.resOpen && tools ? 'inline-flex' : 'none';
        if (!vfs.resOpen || !tools) return;
        const r = tools.getBoundingClientRect();
        const hh = Math.max(14, Math.min(22, Math.round(r.height)));
        plate.style.height = hh + 'px';
        plate.style.top = Math.round(r.top + (r.height - hh) / 2) + 'px';
        plate.style.left = Math.round(r.left - 8 - plate.offsetWidth) + 'px';
    }

    // The volume plate unfolds as a dropdown under the mute key (not to the side, like RES/FX).
    function placeVolPlate() {
        const plate = ensureVolPlate();
        const btn = document.querySelector('.vf-bezel-tools [data-tool="mute"]');
        if (!plate) return;
        plate.style.display = vfs.volOpen && btn ? 'flex' : 'none';
        if (!vfs.volOpen || !btn) return;
        plate.dispatchEvent(new Event('vf-vol-sync'));
        const r = btn.getBoundingClientRect();
        plate.style.top = Math.round(r.bottom + 8) + 'px';
        plate.style.left = Math.round(r.right - plate.offsetWidth) + 'px';
    }
    // Close the dropdown on an outside click, like the FX panel's own Escape/outside handling.
    document.addEventListener('click', function (e) {
        if (!vfs.volOpen) return;
        if (e.target.closest('#vf-vol') || e.target.closest('.vf-bezel-tools [data-tool="mute"]')) return;
        vfs.volOpen = false;
        const btn = document.querySelector('.vf-bezel-tools [data-tool="mute"]');
        if (btn) btn.classList.remove('is-open');
        placeVolPlate();
    });

    // Pilot display in the bezel's top strip: crest, name, resources of the active pilot,
    // or an "empty screen" graphic when none is selected.
    function pilotPlateHtml() {
        let p = null;
        try { p = (typeof profileManager !== 'undefined' && profileManager.getActiveProfile) ? profileManager.getActiveProfile() : null; } catch (e) { p = null; }
        if (!p) {
            return { plate: '<span class="vf-pilot-empty" title="No pilot selected"><i></i><b>NO SIGNAL</b></span>', res: '' };
        }
        const esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
        const ico = function (key, tint) {
            // These two resource marks were still using the old chunky pixel art in the
            // pilot strip. Keep the renderer's existing icons everywhere else, while
            // giving crystal and voltex clean, matching HUD line work here.
            if (key === 'resCrystal') return '<svg class="vf-pilot-res-modern" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.8 15.8 6l2.1 4.1-7.9 8.1-7.9-8.1L4.2 6 10 1.8Z"/><path d="m4.2 6 5.8 1.3L15.8 6M10 7.3v10.9M4.2 6l2.1 4.1L10 7.3l3.7 2.8L15.8 6"/></svg>';
            if (key === 'resVoltex') return '<svg class="vf-pilot-res-modern" viewBox="0 0 20 20" aria-hidden="true"><path d="m10 1.6 2.3 2.1 3.1-.2.5 3 2.5 1.8-1.2 2.9 1.2 2.9-2.5 1.8-.5 3-3.1-.2L10 20l-2.3-2.1-3.1.2-.5-3-2.5-1.8 1.2-2.9-1.2-2.9 2.5-1.8.5-3 3.1.2L10 1.6Z"/><circle cx="10" cy="10.8" r="3.2"/><path d="M10 5.2v1.2m0 8.8v1.2M4.5 10.8h1.2m8.6 0h1.2"/></svg>';
            return (typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml && key) ? iconRenderer.imgHtml(key, 16, 'hs-pixel', tint) : '';
        };
        const balances = profileManager.getWalletBalances(p);
        const res = Object.keys(balances).map(function (id) {
            const key = 'res' + id.charAt(0).toUpperCase() + id.slice(1);
            // Each resource in its own economy colour (credits keep the icon's own).
            const tint = (typeof economyConfig !== 'undefined' && economyConfig.resourceColors) ? economyConfig.resourceColors[id] : undefined;
            return '<span class="vf-pilot-res" data-wallet-resource="' + esc(id) + '" title="' + esc(id.toUpperCase()) + '"' + (tint ? ' style="--res-c:' + tint + '"' : '') + '>' + ico(key, tint) + '<b>' + balances[id] + '</b></span>';
        }).join('');
        const fac = String(p.faction || 'pirate').toLowerCase();
        // Pilot thumbnail (the look picked at creation), falling back to the faction emblem.
        const fss = typeof factionShipStyles !== 'undefined' ? factionShipStyles : null;
        const accent = fss && fss.getFactionStyle ? (fss.getFactionStyle(fac) || {}).accent : null;
        let big = '';
        try {
            if (typeof heroPortrait !== 'undefined') big = heroPortrait.html(p.portrait || heroPortrait.heroLook(fac), accent, { nobg: true });
        } catch (e) { big = ''; }
        if (!big && typeof profileSelectionManager !== 'undefined' && profileSelectionManager.getFactionEmblemHtml) {
            big = profileSelectionManager.getFactionEmblemHtml(p.faction || 'pirate', 64);
        }
        return { plate: '<span class="vf-pilot-crest" data-f="' + esc(fac) + '"><span class="vf-pilot-crest-in">' + big + '</span></span><span class="vf-pilot-name">' + esc(p.name || '') + '</span>', res: res };
    }
    let pilotSig = '', pilotWalletSig = '';
    function syncPilotPlate(keepFaction) {
        const frame = document.getElementById('vf-bezel');
        if (!frame) return;
        const frameEl = document.getElementById('vf-bezel');
        let fac = '';
        try {
            const ap = (typeof profileManager !== 'undefined' && profileManager.getActiveProfile) ? profileManager.getActiveProfile() : null;
            if (ap && ap.faction) fac = String(ap.faction).toLowerCase();
        } catch (e) { /* default */ }
        // No profile yet (early boot / refresh): keep what the page already shows instead of snapping to terran.
        const known = !!fac;
        if (!fac) {
            try { fac = ROOT.getAttribute('data-faction') || (frameEl && frameEl.getAttribute('data-faction')) || (window.vfGuiState && window.vfGuiState.id) || ''; } catch (e) { /* ignore */ }
            fac = fac || 'terran';
        }
        // DevMode flip: only chrome changes — never touch / release the bezel's faction (no switching).
        if (keepFaction) { /* leave the bezel exactly as it is */ }
        // While a faction is being picked, the picker drives the bezel; release it afterwards.
        else if (frameEl && frameEl.hasAttribute('data-fx-preview')) {
            // The frame editor in the FX dropdown is previewing another faction.
            fac = frameEl.getAttribute('data-faction') || fac;
        } else if (frameEl && frameEl.hasAttribute('data-preview')) {
            if (document.querySelector('.profile-selection-name-mode, .onboarding-homeworld-site, [data-faction-box]') || window.vfWizardRestoring) fac = frameEl.dataset.pendingFaction || frameEl.getAttribute('data-faction') || fac;   // (also while a refresh is still rebuilding the wizard)
            else {
                frameEl.removeAttribute('data-preview');
                if (window.vfClearGuiPreview) window.vfClearGuiPreview();
                frameEl.style.removeProperty('--retro-ink');
                frameEl.style.removeProperty('--color-primary');
            }
        }
        // One owner for the switch (see faction-gui.js): it animates a real change and ignores previews / the wizard.
        if (keepFaction) { /* see above */ }
        else if (typeof factionGui !== 'undefined') { factionGui.reconcile(); if (known) factionGui.follow(fac); }
        else if (frameEl && !frameEl.getAttribute('data-faction')) frameEl.setAttribute('data-faction', fac);
        if (frameEl && !frameEl.querySelector('.vf-bezel-deco')) {
            const d = document.createElement('div');
            d.className = 'vf-bezel-deco';
            frameEl.insertBefore(d, frameEl.firstChild);
        }
        const hud = pilotPlateHtml();
        // Bust crest cache when VOXEL / GUI-voxel flips (emblem Scale2x vs NN).
        const vx = (ROOT.getAttribute('data-vf-ship-render') || '') + '|'
            + (ROOT.getAttribute('data-vf-gui-voxel') || '');
        const sig = hud.plate + '|' + vx;
        const walletSig = hud.res + '|' + vx;
        let plate = frame.querySelector('.vf-pilot-plate');
        let ress = frame.querySelector('.vf-pilot-ress');
        if (!plate) {
            plate = document.createElement('div');
            plate.className = 'vf-pilot-plate vf-pilot-screen';
            frame.appendChild(plate);
            ress = document.createElement('div');
            ress.className = 'vf-pilot-ress vf-pilot-screen';
            frame.appendChild(ress);
            pilotSig = '';
            pilotWalletSig = '';
        }
        // Always apply hidden — display:flex on .vf-pilot-screen must not leave an empty frame.
        ress.hidden = !hud.res;
        plate.classList.toggle('is-empty', !hud.res);
        if (sig !== pilotSig) {
            pilotSig = sig;
            plate.innerHTML = hud.plate;
        }
        if (walletSig !== pilotWalletSig) {
            pilotWalletSig = walletSig;
            ress.innerHTML = hud.res;
        }
        syncPilotTuner(frame);
    }
    window.addEventListener('vf-pilot-changed', function () { syncPilotPlate(); });
    window.addEventListener('vf-bezel-tools-sync', function (e) { syncPilotPlate(!!(e && e.detail && e.detail.devToggle)); });
    // One boot sync; further updates are event-driven (login/logout/faction).
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { syncPilotPlate(); }, { once: true });
    } else {
        setTimeout(syncPilotPlate, 0);
    }
    window.addEventListener('vf-wallet-changed', function (e) {
        const { profileId, balances } = e.detail;
        const strip = document.querySelector('#vf-bezel .vf-pilot-ress');
        if (profileId && strip && !strip.hidden) {
            strip.querySelectorAll('[data-wallet-resource]').forEach(function (chip) {
                const amount = chip.querySelector('b');
                const value = String(balances[chip.dataset.walletResource] ?? 0);
                if (amount.textContent !== value) amount.textContent = value;
            });
        }
        if (typeof homeStationUI !== 'undefined') homeStationUI.syncWalletCounters(profileId, balances);
    });

    // Dev Mode HUD remote (second fernbedienung): tabs for outside-screen chrome + pilot/res screens.
    const PH_TUNE_KEY = 'vf_pilot_hud_tune_v1';
    const PH_TAB_KEY = 'vf_pilot_hud_tab';
    const PH_TABS = [['outside', 'OUTSIDE'], ['pilot', 'PILOT'], ['res', 'RES']];
    const PH_CLUSTERS = [['FRAME', ['outside']], ['SCREENS', ['pilot', 'res']]];
    const PH_TAB_ICONS = {
        outside: '<svg class="vf-fx-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" shape-rendering="crispEdges" aria-hidden="true"><rect x="2" y="3" width="12" height="10"/><rect x="5" y="6" width="6" height="4"/></svg>',
        pilot: '<svg class="vf-fx-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" shape-rendering="crispEdges" aria-hidden="true"><circle cx="8" cy="5" r="2"/><path d="M3 14c1-3 3-4 5-4s4 1 5 4"/></svg>',
        res: '<svg class="vf-fx-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" shape-rendering="crispEdges" aria-hidden="true"><path d="M2 12h3V6H2zM7 12h3V4H7zM12 12h2V8h-2z"/></svg>'
    };
    // Per-tab rows: header (len<2) or [key, label, min, max, step].
    const PH_SECTIONS = {
        outside: [
            ['FRAME'],
            ['fr:vineInset', 'VINE INSET', 0, 8, 1],
            ['fr:outer', 'BAND START L+R', -220, 220, 1],
            ['fr:outT', 'BAND START TOP', -220, 220, 1],
            ['fr:outB', 'BAND START BOTTOM', -220, 220, 1],
            ['fr:cut', 'ART CUT L+R', 1, 220, 1],
            ['fr:cutT', 'ART CUT TOP', 1, 220, 1],
            ['fr:cutB', 'ART CUT BOTTOM', 1, 220, 1],
            ['fr:inner', 'BAND END L+R', 1, 220, 1],
            ['fr:innT', 'BAND END TOP', 1, 220, 1],
            ['fr:innB', 'BAND END BOTTOM', 1, 220, 1],
            ['TAB'],
            ['--ph-tab-up', 'TAB UP', 0, 24, 1],
            ['--ph-tab-side', 'TAB SIDE', 0, 40, 1],
            ['--ph-tab-down', 'TAB DOWN', 0, 16, 1],
            ['--ph-tab-cut', 'TAB CUT', 0, 20, 1],
            ['--ph-tab-round', 'TAB ROUND', 0, 24, 1],
            ['RIM'],
            ['--ph-rim-top', 'RIM TOP', 0, 16, 1],
            ['--ph-rim-side', 'RIM SIDE', 0, 12, 1],
            ['--ph-line', 'LINE', 1, 8, 1],
            ['--ph-crest-rim', 'CREST RIM', 0, 12, 1]
        ],
        pilot: [
            ['POSITION'],
            ['--ph-top', 'TOP', 0, 70, 1],
            ['--ph-left', 'LEFT', 40, 400, 2],
            ['--ph-plate-w', 'WIDTH', 200, 600, 2],
            ['--ph-height', 'HEIGHT', 20, 70, 1],
            ['--ph-name-size', 'NAME SIZE', 10, 36, 1],
            ['CREST'],
            ['--ph-crest-top', 'TOP', -120, 20, 1],
            ['--ph-crest-left', 'LEFT', -60, 40, 1],
            ['--ph-crest-w', 'WIDTH', 30, 140, 1],
            ['--ph-crest-h', 'HEIGHT', 30, 160, 1],
            ['IMAGE'],
            ['--ph-pilot-zoom', 'ZOOM', 0.8, 3, 0.05],
            ['--ph-pilot-y', 'OFFSET Y', -40, 40, 1]
        ],
        res: [
            ['POSITION'],
            ['--ph-gap', 'GAP', 0, 120, 2],
            ['--ph-res-height', 'HEIGHT', 20, 70, 1],
            ['--ph-res-pad', 'PADDING', 0, 60, 1],
            ['RESOURCES'],
            ['--ph-res-icon', 'ICON SIZE', 12, 48, 1],
            ['--ph-res-font', 'FONT SIZE', 10, 36, 1],
            ['--ph-res-spacing', 'SPACING', 4, 60, 1]
        ]
    };
    const PH_ALL = PH_TABS.reduce(function (a, t) { return a.concat(PH_SECTIONS[t[0]] || []); }, []);
    const PH_FR_DEFAULTS = { vineInset: 0 };
    const CROP_KEYS = ['outer', 'outT', 'outB', 'cut', 'cutT', 'cutB', 'inner', 'innT', 'innB'];

    // Frame edit (Devmode): draggable on-screen grips for bezel fill / vine inset.
    // Lives on #vf-bezel so the grip sits in the band. Writes via phSetFr (same keys as HUD).
    // The crop handles (OUTER / CUT / INNER) are drawn by the bezel editor; no sliders here any more.
    const FRAME_EDIT_HANDLES = [
    ];
    // Renders the probe in the frame itself so its measured width already reflects every scale
    // layer the frame sits under (getBoundingClientRect/clientX share that same viewport space —
    // no separate scale-factor math needed, unlike the FX/HUD remotes which float outside the
    // scaled stage).
    function frameEditProbePx(frame, lenExpr) {
        const probe = document.createElement('div');
        probe.style.cssText = 'position:absolute;left:0;top:0;height:0;visibility:hidden;pointer-events:none;width:' + lenExpr + ';';
        frame.appendChild(probe);
        const w = probe.getBoundingClientRect().width;
        probe.remove();
        return w;
    }
    function frameEditOverlay(frame) {
        let ov = frame.querySelector('.vf-frame-edit-overlay');
        if (ov) return ov;
        ov = document.createElement('div');
        ov.className = 'vf-frame-edit-overlay';
        FRAME_EDIT_HANDLES.forEach(function (h) {
            const row = document.createElement('div');
            row.className = 'vf-frame-edit-row';
            row.style.top = h.topPct + '%';
            row.innerHTML = '<i class="vf-frame-edit-track" style="width:' + h.lenExpr + '"></i>' +
                '<span class="vf-frame-edit-label" style="left:calc(' + h.lenExpr + ' + 18px)">' + h.label + ' <b data-fe-val="' + h.key + '"></b></span>' +
                '<i class="vf-frame-edit-grip" data-fe="' + h.key + '"></i>';
            ov.appendChild(row);
        });
        ov.addEventListener('pointerdown', onFrameEditGripDown);
        frame.appendChild(ov);
        return ov;
    }
    function renderFrameEditGrips() {
        const frame = document.getElementById('vf-bezel');
        if (!frame || !vfs.frameEditOn) return;
        const ov = frameEditOverlay(frame);
        ov.hidden = false;
        FRAME_EDIT_HANDLES.forEach(function (h) {
            const grip = ov.querySelector('[data-fe="' + h.key + '"]');
            if (!grip || grip.classList.contains('is-dragging')) return;
            const lenPx = frameEditProbePx(frame, h.lenExpr);
            const v = phFrValue(h.key);
            const frac = lenPx > 0 ? clamp((v - h.min) / (h.max - h.min), 0, 1) : 0;
            grip.style.left = (frac * lenPx) + 'px';
            grip.title = h.label + ': ' + v;
            const vo = ov.querySelector('[data-fe-val="' + h.key + '"]');
            if (vo) vo.textContent = String(v);
        });
    }
    function onFrameEditGripDown(e) {
        const grip = e.target.closest('.vf-frame-edit-grip');
        if (!grip) return;
        const key = grip.getAttribute('data-fe');
        const h = FRAME_EDIT_HANDLES.filter(function (x) { return x.key === key; })[0];
        const frame = document.getElementById('vf-bezel');
        if (!h || !frame) return;
        e.preventDefault();
        e.stopPropagation();
        const frameRect = frame.getBoundingClientRect();
        const lenPx = frameEditProbePx(frame, h.lenExpr);
        grip.classList.add('is-dragging');
        const apply = function (clientX) {
            const frac = lenPx > 0 ? clamp((clientX - frameRect.left) / lenPx, 0, 1) : 0;
            const raw = h.min + frac * (h.max - h.min);
            const v = Math.round(raw / h.step) * h.step;
            grip.style.left = (clamp((v - h.min) / (h.max - h.min), 0, 1) * lenPx) + 'px';
            grip.title = h.label + ': ' + v;
            const vo2 = grip.parentElement.querySelector('[data-fe-val]');
            if (vo2) vo2.textContent = String(v);
            phSetFr(key, v);
            if (vfs.phOpen) buildPilotTunePanel(frame);
        };
        apply(e.clientX);
        const move = function (ev) { apply(ev.clientX); };
        const up = function () {
            grip.classList.remove('is-dragging');
            document.removeEventListener('pointermove', move);
            document.removeEventListener('pointerup', up);
        };
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', up);
    }
    function toggleFrameEdit(force) {
        vfs.frameEditOn = force != null ? !!force : !vfs.frameEditOn;
        try { localStorage.setItem('vf-frame-edit-on-v1', vfs.frameEditOn ? '1' : '0'); } catch (e) { /* not kept */ }
        if (window.bezelEditorUI && window.bezelEditorUI.syncCropOverlay) window.bezelEditorUI.syncCropOverlay();
        const frame = document.getElementById('vf-bezel');
        if (!frame) return;
        if (!vfs.frameEditOn) {
            const ov = frame.querySelector('.vf-frame-edit-overlay');
            if (ov) ov.hidden = true;
            return;
        }
        renderFrameEditGrips();
    }
    window.addEventListener('resize', renderFrameEditGrips);
    // The grips + crop handles come back after a reload if they were on.
    (function restoreFrameEdit() {
        let on = false;
        try { on = localStorage.getItem('vf-frame-edit-on-v1') === '1'; } catch (e) { /* off */ }
        if (!on) return;
        let tries = 0;
        (function wait() {
            if (document.getElementById('vf-bezel') && window.bezelEditorUI) { if (!vfs.frameEditOn) toggleFrameEdit(true); return; }
            if (++tries < 60) setTimeout(wait, 250);
        })();
    })();
    let phTune = {};
    try { phTune = JSON.parse(localStorage.getItem(PH_TUNE_KEY) || '{}') || {}; } catch (e) { phTune = {}; }
    let phTab = 'outside';
    try {
        const saved = localStorage.getItem(PH_TAB_KEY);
        if (PH_TABS.some(function (t) { return t[0] === saved; })) phTab = saved;
    } catch (e) { /* ignore */ }
    let phPanel = null, phWired = false;
    if (vfs.phOpen == null) vfs.phOpen = false;
    // Move / resize / scale — same behaviour as the FX remote, own storage keys.
    const PHGEOM_KEY = 'vf-ph-geom';
    const PHZOOM_KEY = 'vf-ph-zoom';
    let phGeom = null;
    try { phGeom = JSON.parse(localStorage.getItem(PHGEOM_KEY) || 'null'); } catch (e) { phGeom = null; }
    try {
        const z = Number(localStorage.getItem(PHZOOM_KEY));
        if (z >= 50 && z <= 150) vfs.phZoom = z / 100;
    } catch (e) { /* ignore */ }
    if (vfs.phZoom == null) vfs.phZoom = 1;
    function phFaction() {
        const frame = document.getElementById('vf-bezel');
        return (frame && frame.getAttribute('data-faction')) || 'terran';
    }
    function phFrValue(key) {
        if (CROP_KEYS.indexOf(key) >= 0 && window.bezelEditorUI) return window.bezelEditorUI.getCrop(key);
        const st = (vfs.frameStyles && vfs.frameStyles[phFaction()]) || {};
        if (st[key] != null) return st[key];
        return PH_FR_DEFAULTS[key];
    }
    function phSetFr(key, v) {
        if (CROP_KEYS.indexOf(key) >= 0) { if (window.bezelEditorUI) window.bezelEditorUI.setCrop(key, v); return; }
        const fac = phFaction();
        (vfs.frameStyles[fac] = vfs.frameStyles[fac] || {})[key] = v;
        saveFrameStyles();
        applyFrameStyle();
    }
    function applyPilotTune(frame) {
        PH_ALL.forEach(function (t) {
            if (t.length < 2) return;
            if (t[0].indexOf('fr:') === 0) return;
            if (phTune[t[0]] != null) frame.style.setProperty(t[0], String(phTune[t[0]]));
            else frame.style.removeProperty(t[0]);
        });
    }
    function savePilotTune() {
        try { localStorage.setItem(PH_TUNE_KEY, JSON.stringify(phTune)); } catch (e) { /* ignore */ }
    }
    function phRowHtml(t, cs) {
        if (t.length < 2) return '<div class="vf-fx-title">' + t[0] + '</div>';
        let v;
        if (t[0].indexOf('fr:') === 0) v = phFrValue(t[0].slice(3));
        else v = phTune[t[0]] != null ? phTune[t[0]] : (parseFloat(cs.getPropertyValue(t[0])) || t[2]);
        const fill = ((v - t[2]) / (t[3] - t[2]) * 100);
        return '<label class="vf-fx-row"><span>' + t[1] + '</span>'
            + '<input type="range" data-ph="' + t[0] + '" min="' + t[2] + '" max="' + t[3] + '" step="' + t[4]
            + '" value="' + v + '" style="--look-fill:' + fill + '%"><output>' + v + '</output></label>';
    }
    // Pivot = centre of the scale slider (same layout as FX remote).
    function setPhOrigin(plate, w, h) {
        plate.style.transformOrigin = (w / 2 + 78) + 'px ' + (h - 43) + 'px';
    }
    function applyPhZoom(plate, pct) {
        const k = Math.max(50, Math.min(150, pct)) / 100;
        vfs.phZoom = k;
        setPhOrigin(plate, plate.offsetWidth, plate.offsetHeight);
        plate.style.scale = String(k);
    }
    function applyPhGeom() {
        const plate = phPanel || document.getElementById('vf-ph');
        if (plate && !phGeom) setPhOrigin(plate, plate.offsetWidth, plate.offsetHeight);
        if (!plate || !phGeom) return;
        const W = window.innerWidth, H = window.innerHeight;
        const k = vfs.phZoom || 1;
        const w = Math.max(260, Math.min(phGeom.w, W)), h = Math.max(300, Math.min(phGeom.h, H));
        setPhOrigin(plate, w, h);
        const dxo = (w / 2 + 78) * (1 - k), dyo = (h - 43) * (1 - k);
        const dock = document.getElementById('vf-edit-dock');
        const dockLeft = dock && !dock.classList.contains('is-right') ? dock.getBoundingClientRect().right + 12 : 0;
        const l = Math.max(dockLeft - dxo, Math.min(phGeom.l, W - w * k - dxo)), t = Math.max(-dyo, Math.min(phGeom.t, H - h * k - dyo));
        plate.style.width = w + 'px'; plate.style.height = h + 'px';
        plate.style.left = l + 'px'; plate.style.top = t + 'px';
        plate.style.right = 'auto'; plate.style.bottom = 'auto';
    }
    function startPhDrag(e, mode) {
        const plate = ensurePhPanel();
        const sx = e.clientX, sy = e.clientY;
        const k = vfs.phZoom || 1;
        const g0 = { l: plate.offsetLeft, t: plate.offsetTop, w: plate.offsetWidth, h: plate.offsetHeight };
        e.preventDefault();
        plate.classList.add('is-dragging');
        const move = function (ev) {
            const dx = (ev.clientX - sx) / k, dy = (ev.clientY - sy) / k;
            if (mode === 'move') {
                phGeom = { l: g0.l + ev.clientX - sx, t: g0.t + ev.clientY - sy, w: g0.w, h: g0.h };
            } else {
                const west = mode.indexOf('w') >= 0, north = mode.indexOf('n') >= 0;
                const w = Math.max(260, g0.w + (west ? -dx : dx)), h = Math.max(300, g0.h + (north ? -dy : dy));
                phGeom = { l: west ? g0.l + g0.w - w : g0.l, t: north ? g0.t + g0.h - h : g0.t, w: w, h: h };
            }
            applyPhGeom();
        };
        const up = function () {
            plate.classList.remove('is-dragging');
            document.removeEventListener('pointermove', move);
            document.removeEventListener('pointerup', up);
            try { localStorage.setItem(PHGEOM_KEY, JSON.stringify(phGeom)); } catch (err) { /* ignore */ }
        };
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', up);
    }
    window.addEventListener('resize', applyPhGeom);
    document.addEventListener('change', function (e) {
        if (e.target.classList && e.target.classList.contains('vf-ph-zoom-in')) applyPhGeom();
    });
    function ensurePhPanel() {
        if (phPanel) return phPanel;
        phPanel = document.createElement('div');
        phPanel.id = 'vf-ph';
        phPanel.className = 'vf-bezel-fx vf-ph-remote';
        phPanel.style.display = 'none';
        phPanel.hidden = true;
        phPanel.style.scale = String(vfs.phZoom || 1);
        document.documentElement.appendChild(phPanel);
        if (!phWired) {
            phWired = true;
            ['keydown', 'keyup'].forEach(function (t) {
                phPanel.addEventListener(t, function (e) { e.stopPropagation(); });
            });
            phPanel.addEventListener('pointerdown', function (e) {
                if (e.target.closest('.vf-fx-grip')) startPhDrag(e, e.target.closest('.vf-fx-grip').getAttribute('data-corner') || 'se');
                else if (e.target.closest('.vf-fx-head') && !e.target.closest('button')) startPhDrag(e, 'move');
            });
            phPanel.addEventListener('input', function (e) {
                const inp = e.target;
                if (inp.classList && inp.classList.contains('vf-ph-zoom-in')) {
                    applyPhZoom(phPanel, Number(inp.value));
                    try { localStorage.setItem(PHZOOM_KEY, String(inp.value)); } catch (err) { /* ignore */ }
                    return;
                }
                const frame = document.getElementById('vf-bezel');
                const k = inp && inp.getAttribute('data-ph');
                if (!k || !frame) return;
                const v = Number(inp.value);
                const min = Number(inp.min), max = Number(inp.max);
                inp.style.setProperty('--look-fill', ((v - min) / (max - min) * 100) + '%');
                if (inp.nextElementSibling) inp.nextElementSibling.textContent = inp.value;
                if (k.indexOf('fr:') === 0) { phSetFr(k.slice(3), v); return; }
                phTune[k] = v;
                applyPilotTune(frame);
                savePilotTune();
            });
            phPanel.addEventListener('click', function (e) {
                const frame = document.getElementById('vf-bezel');
                const tabBtn = e.target.closest('[data-ph-tab]');
                if (tabBtn) {
                    phTab = tabBtn.getAttribute('data-ph-tab');
                    try { localStorage.setItem(PH_TAB_KEY, phTab); } catch (err) { /* ignore */ }
                    buildPilotTunePanel(frame);
                    return;
                }
                if (e.target.closest('[data-ph-close]')) setPhOpen(false);
                else if (e.target.closest('[data-ph-reset]')) {
                    phTune = {};
                    savePilotTune();
                    const fac = phFaction();
                    const st = vfs.frameStyles[fac];
                    if (st) {
                        delete st.stageInset;
                        delete st.vineInset;
                        saveFrameStyles();
                        applyFrameStyle();
                    }
                    if (frame) applyPilotTune(frame);
                    buildPilotTunePanel(frame);
                }
            });
        }
        return phPanel;
    }
    function setPhOpen(open) {
        vfs.phOpen = !!open;
        ensurePhPanel();
        phPanel.hidden = !vfs.phOpen;
        phPanel.classList.toggle('is-in', vfs.phOpen);
        const hudBtn = document.querySelector('.vf-bezel-tools [data-tool="hud"]');
        if (hudBtn) hudBtn.classList.toggle('is-open', vfs.phOpen);
        if (vfs.phOpen) {
            phPanel.style.display = 'flex';
            buildPilotTunePanel(document.getElementById('vf-bezel'));
            applyPhGeom();
        } else {
            clearTimeout(vfs.phHideTimer);
            vfs.phHideTimer = setTimeout(function () {
                if (!vfs.phOpen && phPanel) phPanel.style.display = 'none';
            }, 420);
        }
    }
    NS.openHudEditor = function () { setPhOpen(true); };
    NS.closeHudEditor = function () { setPhOpen(false); };
    function buildPilotTunePanel(frame) {
        ensurePhPanel();
        if (!frame) return;
        const cs = getComputedStyle(frame);
        const fac = phFaction();
        const tabLabel = (PH_TABS.filter(function (t) { return t[0] === phTab; })[0] || ['', 'HUD'])[1];
        let h = '<div class="vf-fx-head"><span>HUD · ' + fac.toUpperCase() + ' · ' + tabLabel + '</span>'
            + '<button type="button" data-ph-close aria-label="Close">X</button></div>';
        h += '<div class="vf-fx-tabs">' + PH_CLUSTERS.map(function (c) {
            const keys = c[1].map(function (id) {
                const t = PH_TABS.filter(function (x) { return x[0] === id; })[0];
                return '<button type="button" data-ph-tab="' + t[0] + '" title="' + t[1] + '" aria-label="' + t[1]
                    + '" class="' + (phTab === t[0] ? 'on' : '') + '">' + (PH_TAB_ICONS[t[0]] || '')
                    + '<span>' + t[1] + '</span></button>';
            }).join('');
            return '<div class="vf-fx-cluster" style="flex-grow:' + c[1].length
                + '"><span class="vf-fx-cluster-cap">' + c[0] + '</span><div class="vf-fx-cluster-keys">' + keys + '</div></div>';
        }).join('') + '</div>';
        h += '<div class="vf-fx-body">' + (PH_SECTIONS[phTab] || []).map(function (t) { return phRowHtml(t, cs); }).join('')
            + '<div class="vf-fx-row vf-fx-actions"><button type="button" class="vf-fx-reset" data-ph-reset>RESET</button></div></div>';
        phPanel.innerHTML = h;
        phPanel.insertAdjacentHTML('beforeend',
            '<div class="vf-fx-zoom" title="Scale"><input type="range" class="vf-ph-zoom-in" min="50" max="150" step="5" value="'
            + Math.round((vfs.phZoom || 1) * 100) + '" aria-label="Remote scale"></div>'
            + ['nw', 'ne', 'sw', 'se'].map(function (c) {
                return '<i class="vf-fx-grip" data-corner="' + c + '" title="Resize" aria-hidden="true"></i>';
            }).join(''));
        applyPhGeom();
    }
    function syncPilotTuner(frame) {
        applyPilotTune(frame);
        ensurePhPanel();
    }

    function guiZoom() {
        return clamp(readCssNumber('--gui-zoom', 1), 0.25, 4);
    }

    function sizesClose(a, b, eps) {
        return Math.abs(a - b) < eps;
    }
})(window.vfFitScope || (window.vfFitScope = {}));

// Right-button panning in column editors.
(function () {
    const roots = '#soundtrackEditorOverlay, #backdropEditorOverlay, #transmissionEditorOverlay, #difficultyEditorOverlay, #abilityEditorOverlay, #shotBehaviorEditorOverlay, #vf-bezel-editor, #ceCols';
    const scrollOverflow = /^(auto|scroll|overlay)$/;
    const assetScrollTargets = function (target, root) {
        let horizontal = null, column = null;
        for (let el = target; el && el !== root; el = el.parentElement) {
            const style = getComputedStyle(el);
            if (!horizontal && el.scrollWidth > el.clientWidth && scrollOverflow.test(style.overflowX)) horizontal = el;
            if (!column && el.scrollHeight > el.clientHeight && scrollOverflow.test(style.overflowY)) column = el;
            if (horizontal && column) break;
        }
        return { horizontal, column };
    };
    let active = null;
    document.addEventListener('pointerdown', function (e) {
        if (active || e.button !== 2 || !e.target.closest) return;
        const assetRoot = e.target.closest('.ag-overlay');
        let horizontal, column;
        if (assetRoot) {
            // Interactive previews already use RMB for their own pan. Static
            // thumbnails are part of the list and can start a scroll gesture.
            if (e.target.closest('.ag-big, .ag-st-view, .ag-inv-stage canvas')) return;
            ({ horizontal, column } = assetScrollTargets(e.target, assetRoot));
            if (!horizontal && !column) return;
        } else {
            if (e.target.closest('img, canvas, picture, video, [style*="background-image"]')) return;
            const root = e.target.closest(roots);
            const controls = root && root.querySelector('.difficulty-editor-controls.ste-columns');
            horizontal = controls && controls.closest('.difficulty-editor-body');
            column = e.target.closest('.ste-col');
            if (!horizontal || !column || !controls.contains(column)) return;
        }
        e.preventDefault();
        e.stopPropagation();
        const capture = assetRoot || horizontal;
        active = { horizontal, column, capture, pointerId: e.pointerId, x: e.clientX, y: e.clientY };
        try { capture.setPointerCapture(e.pointerId); } catch (err) { /* released */ }
        if (!assetRoot && capture.requestPointerLock) capture.requestPointerLock();
        if (column) column.classList.add('vf-dev-column-panning');
    }, true);
    document.addEventListener('pointermove', function (e) {
        if (!active || active.pointerId !== e.pointerId) return;
        e.stopPropagation();
        const locked = document.pointerLockElement === active.capture;
        const dx = locked ? e.movementX : e.clientX - active.x;
        const dy = locked ? e.movementY : e.clientY - active.y;
        if (active.horizontal) active.horizontal.scrollLeft -= dx || 0;
        if (active.column) active.column.scrollTop -= dy || 0;
        active.x = e.clientX;
        active.y = e.clientY;
    }, true);
    const stop = function (e) {
        if (!active || (e.pointerId !== undefined && active.pointerId !== e.pointerId)) return;
        const { capture, column, pointerId } = active;
        active = null;
        if (column) column.classList.remove('vf-dev-column-panning');
        if (capture.hasPointerCapture(pointerId)) capture.releasePointerCapture(pointerId);
        if (document.pointerLockElement === capture && document.exitPointerLock) document.exitPointerLock();
    };
    document.addEventListener('pointerup', stop, true);
    document.addEventListener('pointercancel', stop, true);
    document.addEventListener('lostpointercapture', stop, true);
    window.addEventListener('blur', stop);
    document.addEventListener('contextmenu', function (e) {
        if (active) e.preventDefault();
    }, true);
})();

// Docked EDIT sidebar: editor overlays leave the scaled stage (body transform) and fill the area beside the sidebar.
(function (NS) {
    const SEL = '.planet-editor-overlay, .difficulty-editor-overlay, .theme-editor-overlay, .ag-overlay, #storyPurposeOverlay, #devLibraryOverlay, #hangarTestArenaOverlay, .component-editor-overlay, .bezel-editor-overlay, .faction-command-overlay, #backdropEditorOverlay, #soundtrackEditorOverlay, #transmissionEditorOverlay, #abilityEditorOverlay, #shotBehaviorEditorOverlay';
    const isDocked = function () { return document.documentElement.classList.contains('vf-edit-docked'); };
    const devOn = function () { try { return localStorage.getItem('vf_dev_mode_v1') === 'true'; } catch (e) { return false; } };
    const adopt = function (el) {
        if (!el || el.nodeType !== 1 || !el.matches || !el.matches(SEL)) return;
        if (!isDocked() && !devOn()) return;
        el.classList.toggle('vf-dock-editor', isDocked());
        el.classList.toggle('vf-fx-clear-editor', !isDocked());
        // The stage body is transformed, so even a high child z-index sits below
        // the screen FX mounted on <html>. Keep editor windows above those FX.
        if (el.parentElement !== document.documentElement) document.documentElement.appendChild(el);
    };
    NS.adoptDockEditor = adopt;
    NS.adoptDockEditors = function () { document.querySelectorAll(SEL).forEach(adopt); };
    new MutationObserver(function (muts) {
        if (!isDocked() && !devOn()) return;
        muts.forEach(function (m) { m.addedNodes.forEach(adopt); });
    }).observe(document.body || document.documentElement, { childList: true });
    // Keep DevMode editors above screen FX in either dock layout. Outside DevMode,
    // return them to their original stage parent.
    new MutationObserver(function () {
        if (isDocked() || devOn()) { NS.adoptDockEditors(); return; }
        document.querySelectorAll('.vf-dock-editor, .vf-fx-clear-editor').forEach(function (el) {
            el.classList.remove('vf-dock-editor', 'vf-fx-clear-editor');
            if (document.body && el.parentElement !== document.body) document.body.appendChild(el);
        });
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
})(window.vfFitScope || (window.vfFitScope = {}));
