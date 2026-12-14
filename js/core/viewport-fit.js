"use strict";

/**
 * Scales app content to fill the viewport while preserving aspect ratios.
 * Playfield-first: maximize the fight canvas (full center-column height), then
 * give leftover width to the side HUD panels.
 */

// The code is split across viewport-fit*.js (kept under ~500 lines each). Parts share one private
// scope object, window.vfFitScope: functions and constants are exported/imported by name, and the
// formerly closure-wide `let`s live on `vfs`. Parts load in order (see index.html).
(function (NS) {
    const vfs = NS.vfs || (NS.vfs = {}); // shared mutable state (formerly closure lets)
    const syncPilotPlate = (...args) => NS.syncPilotPlate(...args); // defined in a later part
    const update = (...args) => NS.update(...args); // defined in a later part
    Object.assign(NS, { applyFrameStyle, clamp, endPreviewFaction, ensureBezel, ensureVolPlate, frameAdjust, frameDefaults, getUi, hexToHsl, playfieldParams, readCssNumber, resLabel, saveFrameStyles, setPerf, setPreviewFaction, syncMapToAspect, viewportSize }); // functions (hoisted)

    const ROOT = document.documentElement;
    const DEFAULT_ASPECT = 1.42;
    const DEFAULT_DESIGN_W = 480;
    const DEFAULT_DESIGN_H = 400;
    const SIZE_EPS = 2;
    const RO_SUPPRESS_MS = 80;
    const SIDE_MIN = 180;
    const SIDE_MAX = 260;
    // Title + SHIP/FIELD strip under the fight (not measured from DOM)
    const OVERLAY_CHROME = 108;
    const FIGHT_INSET = 16;

    vfs.lastApplied = { canvasW: 0, canvasH: 0, sidePanel: 0 };
    vfs.suppressROUntil = 0;
    vfs.secondPassToken = 0;

    function clamp(n, min, max) {
        return Math.max(min, Math.min(max, n));
    }

    function readCssNumber(name, fallback) {
        const raw = getComputedStyle(ROOT).getPropertyValue(name).trim();
        const n = parseFloat(raw);
        return Number.isFinite(n) ? n : fallback;
    }

    function playfieldParams() {
        const aspect = clamp(readCssNumber('--playfield-aspect', DEFAULT_ASPECT), 0.45, 1.6);
        return {
            aspect: aspect,
            designW: DEFAULT_DESIGN_W,
            designH: Math.max(240, Math.round(DEFAULT_DESIGN_W / aspect))
        };
    }

    /** Reshape logical map to match display aspect (square pixels): more columns,
     *  or with keepWidth more rows (walls/lanes stay where the level put them). */
    function syncMapToAspect(aspect, keepWidth) {
        const prevW = readCssNumber('--map-w', 0);
        const prevH = readCssNumber('--map-h', 0);
        const mapH = keepWidth
            ? Math.max(1, Math.round(prevW / aspect))
            : Math.max(1, Math.round(readCssNumber('--map-h', 300)));
        const mapW = keepWidth ? Math.max(1, Math.round(prevW)) : Math.max(1, Math.round(mapH * aspect));
        ROOT.style.setProperty('--playfield-aspect', String(Number((mapW / mapH).toFixed(6))));
        ROOT.style.setProperty('--map-w', String(mapW));
        ROOT.style.setProperty('--map-h', String(mapH));
        if (Math.abs(prevW - mapW) < 1 && Math.abs(prevH - mapH) < 1) return mapW;
        const canvas = document.getElementById('gameCanvas');
        const k = (typeof window.renderManager !== 'undefined' && window.renderManager
            && typeof window.renderManager.getRenderScale === 'function')
            ? window.renderManager.getRenderScale()
            : (Number(window.PLAYFIELD_RENDER_SCALE) || 1);
        // Keep fractional GP scales (gp 1/2 often land between 1–2); rounding up to 2×
        // briefly allocated a 4× pixel backing before setPlayfieldSize corrected it.
        const scaleK = Number.isFinite(k) && k > 0 ? k : 1;
        if (canvas) {
            const bw = Math.max(1, Math.round(mapW * scaleK));
            const bh = Math.max(1, Math.round(mapH * scaleK));
            if (canvas.width !== bw) canvas.width = bw;
            if (canvas.height !== bh) canvas.height = bh;
        }
        if (typeof game !== 'undefined' && game) {
            game.width = mapW;
            game.height = mapH;
            game.baseWidth = mapW;
            game.baseHeight = mapH;
            game.internalWidth = mapW;
            game.internalHeight = mapH;
            game.mapWidth = mapW;
            game.mapHeight = mapH;
        }
        if (typeof gameStateManager !== 'undefined' && gameStateManager.setGameDimensions) {
            gameStateManager.setGameDimensions(mapW, mapH);
        }
        if (typeof window.renderManager !== 'undefined' && window.renderManager
            && typeof window.renderManager.setPlayfieldSize === 'function') {
            window.renderManager.setPlayfieldSize(mapW, mapH);
        }
        return mapW;
    }

    const STAGE_ASPECT = 4 / 3;
    const STAGE_FILL = 0.95;
    const LAYOUT_W = 1280;

    // Selectable resolutions (4:3). The layout is always identical (LAYOUT_W); the
    // resolution only sets the displayed size of the screen, capped by the window.
    const RES_STEPS = [640, 800, 1024, 1280, 1440, 1600, 1920, 2560];
    const RES_KEY = 'vf-stage-res';
    let resIndex = 5;
    try {
        const saved = parseInt(localStorage.getItem(RES_KEY), 10);
        if (saved >= 0 && saved < RES_STEPS.length) resIndex = saved;
    } catch (e) { /* storage unavailable */ }

    // The layout always runs at the chosen logical resolution (RES x RES*3/4);
    // the whole stage is then scaled uniformly (CSS transform) to fit the window
    // to fill STAGE_FILL (95 %) of the window. Proportions never change.
    function viewportSize() {
        const vv = window.visualViewport;
        let w = window.innerWidth || document.documentElement.clientWidth || 800;
        let h = window.innerHeight || document.documentElement.clientHeight || 600;
        if (vv && vv.width > 0 && vv.height > 0) {
            w = vv.width;
            h = vv.height;
        }
        // Docked EDIT sidebar (dev): the stage lives to its right, not under it.
        if (document.documentElement.classList.contains('vf-edit-docked')) {
            const dw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vf-dock-w')) || 176;
            w = Math.max(200, w - dw);
        }
        // Layout is ALWAYS LAYOUT_W x LAYOUT_H, so every resolution looks identical;
        // the stage is always scaled to the window.
        const lw = LAYOUT_W;
        const lh = LAYOUT_W / STAGE_ASPECT;
        // The stage always fills FILL of the window, horizontally or vertically
        // (whichever limits first), with the 4:3 proportions untouched.
        const fit = Math.min(w * STAGE_FILL / lw, h * STAGE_FILL / lh);
        const scale = Math.max(0.05, fit);
        return { vw: lw, vh: Math.round(lh), scale: scale };
    }

    function resLabel(real) {
        return RES_STEPS[resIndex] + '×' + Math.round(RES_STEPS[resIndex] * 3 / 4);
    }

    // Plates of the screen frame (mechanic: css/screen-frame.css). Same markup as index.html.
    const FRAME_PLATES_HTML = '<div class="vf-fr" aria-hidden="true"><i class="vf-fr-p vf-fr-dark"><b class="vf-fr-hole"></b></i><i class="vf-fr-p vf-fr-lit"><b class="vf-fr-hole"></b></i><i class="vf-fr-p vf-fr-hullA"><i class="vf-fr-p vf-fr-hullB"><b class="vf-fr-hole"></b></i></i></div>';

    // Global bezel around the stage with the resolution slider.
    function ensureBezel() {
        // The frame is static in index.html (painted with the first frame); create only as a fallback.
        let frame = document.getElementById('vf-bezel');
        if (!frame) {
            frame = document.createElement('div');
            frame.id = 'vf-bezel';
            frame.className = 'vf-bezel';
            const back = document.createElement('div');
            back.className = 'vf-bezel-back';
            back.setAttribute('aria-hidden', 'true');
            frame.appendChild(back);
            frame.insertAdjacentHTML('beforeend', FRAME_PLATES_HTML);
            document.body.appendChild(frame);
        }
        // Keep the rim above glass hosts: overlays append later and transform:scale
        // glass can promote above an early absolute sibling in the compositor.
        if (frame.parentElement === document.body && document.body.lastElementChild !== frame) {
            document.body.appendChild(frame);
        }
        let el = document.getElementById('vf-res');
        if (el) return el;
        el = document.createElement('label');
        el.id = 'vf-res';
        el.className = 'vf-bezel-res';
        el.style.display = 'none';
        el.innerHTML = '<span>RES</span>' +
            '<input type="range" id="vfResSlider" min="0" max="' + (RES_STEPS.length - 1) + '" step="1" aria-label="Resolution">' +
            '<output id="vfResValue"></output>';
        // Child of <html>, not of the scaled body, so the slider keeps its pixel size.
        document.documentElement.appendChild(el);
        const input = el.querySelector('input');
        const out = el.querySelector('output');
        const fill = function () { input.style.setProperty('--look-fill', (input.value / (RES_STEPS.length - 1) * 100) + '%'); };
        input.value = String(resIndex);
        fill();
        // Dragging only previews the label; the stage resizes on release so the
        // slider never moves under the cursor.
        input.addEventListener('input', function () {
            fill();
            const i = parseInt(input.value, 10) || 0;
            out.textContent = RES_STEPS[i] + '×' + Math.round(RES_STEPS[i] * 3 / 4);
        });
        input.addEventListener('change', function () {
            resIndex = parseInt(input.value, 10) || 0;
            try { localStorage.setItem(RES_KEY, String(resIndex)); } catch (e) { /* ignore */ }
            update(true);
        });
        ['keydown', 'keyup'].forEach(function (t) {
            input.addEventListener(t, function (e) { e.stopPropagation(); });
        });
        return el;
    }

    // Volume dropdown under the mute key: MUTE + STYLE + VOL + SND + MUS + SPD (child of <html>).
    function ensureVolPlate() {
        let el = document.getElementById('vf-vol');
        const row = function (id, key, label, aria) {
            return '<label class="vf-bezel-vol-row">' +
                '<span>' + label + '</span>' +
                '<input type="range" id="' + id + '" min="0" max="100" step="1" data-vol="' + key + '" aria-label="' + aria + '">' +
                '<output></output></label>';
        };
        const defaultMaster = function () {
            return (typeof VFVolume !== 'undefined' && Number.isFinite(VFVolume.MASTER))
                ? VFVolume.MASTER : 0.1;
        };
        const readPreMute = function () {
            if (Number.isFinite(vfs._preMuteMaster) && vfs._preMuteMaster > 0) return vfs._preMuteMaster;
            try {
                const n = parseFloat(localStorage.getItem('vf_preMuteMaster'));
                if (Number.isFinite(n) && n > 0) {
                    vfs._preMuteMaster = Math.max(0, Math.min(1, n));
                    return vfs._preMuteMaster;
                }
            } catch (e) { /* ignore */ }
            return defaultMaster();
        };
        const writePreMute = function (v) {
            const n = Math.max(0, Math.min(1, Number(v) || 0));
            if (!(n > 0)) return;
            vfs._preMuteMaster = n;
            try { localStorage.setItem('vf_preMuteMaster', String(n)); } catch (e) { /* ignore */ }
        };
        const isPureMuted = function (mgr) {
            if (!mgr) return false;
            return mgr.getMasterVolume() <= 0;
        };
        const syncMuteBtn = function (btn, mgr) {
            if (!btn) return;
            const muted = isPureMuted(mgr);
            btn.classList.toggle('is-muted', muted);
            btn.textContent = muted ? 'UNMUTE' : 'MUTE';
            btn.title = muted ? 'Unmute' : 'Mute';
            btn.setAttribute('aria-label', btn.title);
            btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
        };
        const togglePureMute = function (mgr) {
            if (!mgr) return;
            const cur = mgr.getMasterVolume();
            if (cur <= 0) {
                const restore = readPreMute();
                mgr.setMasterVolume(restore > 0 ? restore : defaultMaster());
            } else {
                writePreMute(cur);
                mgr.setMasterVolume(0);
            }
        };
        const mgr = (typeof volumeControlsManager !== 'undefined') ? volumeControlsManager : null;
        const ensureVolHead = function (plate) {
            let head = plate.querySelector('.vf-bezel-vol-head');
            if (!head) {
                head = document.createElement('div');
                head.className = 'vf-bezel-vol-head';
                plate.insertBefore(head, plate.firstChild);
            }
            return head;
        };
        const ensureMuteBtn = function (plate) {
            const head = ensureVolHead(plate);
            let btn = plate.querySelector('#vfVolMuteBtn');
            if (!btn) {
                btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'vf-bezel-vol-mute';
                btn.id = 'vfVolMuteBtn';
                btn.textContent = 'MUTE';
                head.appendChild(btn);
            } else if (btn.parentElement !== head) {
                head.insertBefore(btn, head.firstChild);
            }
            if (btn.dataset.muteWired !== '1') {
                btn.dataset.muteWired = '1';
                btn.addEventListener('click', function (e) {
                    e.stopPropagation();
                    togglePureMute(mgr);
                    syncMuteBtn(btn, mgr);
                    if (mgr && mgr.getMasterVolume && mgr.getMasterVolume() > 0
                        && mgr.kickMusicIfWanted) {
                        mgr.kickMusicIfWanted();
                    }
                    plate.dispatchEvent(new Event('vf-vol-sync'));
                });
                plate.addEventListener('vf-vol-sync', function () { syncMuteBtn(btn, mgr); });
            }
            syncMuteBtn(btn, mgr);
            return btn;
        };
        const themeCount = function () {
            return (typeof VFTrackerThemes !== 'undefined' && VFTrackerThemes.count)
                ? Math.max(1, VFTrackerThemes.count()) : 9;
        };
        const themeLabel = function (idx) {
            if (typeof VFTrackerThemes !== 'undefined' && VFTrackerThemes.labelOf) {
                return VFTrackerThemes.labelOf(idx);
            }
            return 'PLANET';
        };
        const ensureStyleBtn = function (plate) {
            const head = ensureVolHead(plate);
            let btn = plate.querySelector('#vfVolStyleBtn');
            if (!btn) {
                btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'vf-bezel-vol-style';
                btn.id = 'vfVolStyleBtn';
                btn.innerHTML = (typeof STYLE_VOXEL !== 'undefined' && STYLE_VOXEL)
                    ? STYLE_VOXEL
                    : '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" shape-rendering="crispEdges" aria-hidden="true"><path d="M8 1l6 3.5v7L8 15 2 11.5v-7z"/><path d="M8 8v7M2 4.5l6 3.5 6-3.5"/></svg>';
                head.appendChild(btn);
            } else if (btn.parentElement !== head) {
                head.appendChild(btn);
            }
            const syncStyleBtn = function () {
                const cur = (mgr && mgr.getMusicTheme != null) ? Math.round(Number(mgr.getMusicTheme()) || 0) : 0;
                const label = themeLabel(cur);
                btn.title = 'Sound style · ' + label;
                btn.setAttribute('aria-label', btn.title);
                btn.dataset.theme = String(cur);
            };
            if (btn.dataset.styleWired !== '1') {
                btn.dataset.styleWired = '1';
                btn.addEventListener('click', function (e) {
                    e.stopPropagation();
                    if (!mgr || !mgr.setMusicTheme) return;
                    const max = themeCount() - 1;
                    const cur = Math.round(Number(mgr.getMusicTheme()) || 0);
                    const next = cur >= max ? 0 : cur + 1;
                    mgr.setMusicTheme(next);
                    if (mgr.updateUI) mgr.updateUI();
                    syncStyleBtn();
                    plate.dispatchEvent(new Event('vf-vol-sync'));
                });
                plate.addEventListener('vf-vol-sync', syncStyleBtn);
            }
            syncStyleBtn();
            return btn;
        };
        const ensureSpeedRow = function (plate) {
            let lab = plate.querySelector('#vfVolSpeedRow');
            if (!lab) {
                lab = document.createElement('label');
                lab.className = 'vf-bezel-vol-row';
                lab.id = 'vfVolSpeedRow';
                lab.title = 'Game + music tempo (BPM)';
                lab.innerHTML =
                    '<span>SPD</span>' +
                    '<input type="range" id="vfVolSpeedSlider" min="20" max="200" step="1" aria-label="Game and music tempo">' +
                    '<output></output>';
                plate.appendChild(lab);
            }
            let inp = lab.querySelector('input');
            let out = lab.querySelector('output');
            // Stale / partial row from older markup — rebuild so the slider wires.
            if (!inp || !out) {
                lab.title = 'Game + music tempo (BPM)';
                lab.innerHTML =
                    '<span>SPD</span>' +
                    '<input type="range" id="vfVolSpeedSlider" min="20" max="200" step="1" aria-label="Game and music tempo">' +
                    '<output></output>';
                inp = lab.querySelector('input');
                out = lab.querySelector('output');
            }
            if (!inp || !out) return lab;
            // Migrate coarse step / old min=50 so 30 BPM is reachable.
            if (inp.step !== '1') inp.step = '1';
            if (inp.min !== '20') inp.min = '20';
            const syncSpeedUi = function () {
                // Thumb = target. While dragging, do not fight the pointer with value writes.
                const target = (typeof window.vfGetGameSpeedTarget === 'function')
                    ? window.vfGetGameSpeedTarget()
                    : ((typeof window.vfGetGameSpeed === 'function') ? window.vfGetGameSpeed() : 1);
                const heard = (typeof window.vfGetGameSpeed === 'function') ? window.vfGetGameSpeed() : target;
                const pct = Math.round(target * 100);
                const dragging = !!(inp.matches && inp.matches(':active'));
                if (!dragging && String(inp.value) !== String(pct)) inp.value = String(pct);
                out.textContent = (typeof formatSpeedBpm === 'function')
                    ? formatSpeedBpm(heard)
                    : (Math.round(132 * heard) + ' BPM');
                // Slider span 20–200% (≈30–264 BPM @ 132).
                inp.style.setProperty('--look-fill', ((pct - 20) / 180 * 100) + '%');
            };
            if (inp.dataset.speedWired !== '1') {
                inp.dataset.speedWired = '1';
                // One audio unlock per gesture — not on every 25% step mid-ease.
                inp.addEventListener('pointerdown', function () {
                    if (typeof volumeControlsManager !== 'undefined'
                        && volumeControlsManager.kickMusicIfWanted) {
                        volumeControlsManager.kickMusicIfWanted();
                    }
                });
                inp.addEventListener('input', function (e) {
                    e.stopPropagation();
                    const pct = parseInt(inp.value, 10) || 100;
                    if (typeof window.vfSetGameSpeed === 'function') window.vfSetGameSpeed(pct / 100);
                    const heard = (typeof window.vfGetGameSpeed === 'function')
                        ? window.vfGetGameSpeed() : pct / 100;
                    out.textContent = (typeof formatSpeedBpm === 'function')
                        ? formatSpeedBpm(heard)
                        : (Math.round(132 * heard) + ' BPM');
                    inp.style.setProperty('--look-fill', ((pct - 20) / 180 * 100) + '%');
                });
                ['keydown', 'keyup', 'click', 'mousedown', 'pointerdown'].forEach(function (t) {
                    inp.addEventListener(t, function (e) { e.stopPropagation(); });
                });
                plate.addEventListener('vf-vol-sync', syncSpeedUi);
            }
            syncSpeedUi();
            return lab;
        };
        if (el) {
            ensureMuteBtn(el);
            ensureStyleBtn(el);
            ensureSpeedRow(el);
            return el;
        }
        el = document.createElement('div');
        el.id = 'vf-vol';
        el.className = 'vf-bezel-vol';
        el.style.display = 'none';
        el.innerHTML =
            row('vfVolSlider', 'master', 'VOL', 'Master volume') +
            row('vfSoundSlider', 'sound', 'SND', 'Sounds volume') +
            row('vfMusicSlider', 'music', 'MUS', 'Music volume');
        document.documentElement.appendChild(el);
        const muteBtn = ensureMuteBtn(el);
        ensureStyleBtn(el);
        ensureSpeedRow(el);
        const readPct = function (key) {
            if (!mgr) {
                return key === 'master' ? 10 : key === 'sound' ? 50 : 65;
            }
            if (key === 'master') return Math.round(mgr.getMasterVolume() * 100);
            if (key === 'sound') return Math.round(mgr.getSoundVolume() * 100);
            return Math.round(mgr.getMusicVolume() * 100);
        };
        const applyPct = function (key, pct) {
            if (!mgr) return;
            const v = Math.max(0, Math.min(100, pct)) / 100;
            if (key === 'master') {
                if (v > 0) writePreMute(v);
                mgr.setMasterVolume(v);
            } else if (key === 'sound') mgr.setSoundVolume(v);
            else if (key === 'music') mgr.setMusicVolume(v);
        };
        const syncRow = function (input) {
            const key = input.getAttribute('data-vol');
            const pct = readPct(key);
            input.value = String(pct);
            input.style.setProperty('--look-fill', pct + '%');
            const out = input.nextElementSibling;
            if (out) out.textContent = pct + '%';
        };
        const sync = function () {
            el.querySelectorAll('input[data-vol]').forEach(syncRow);
            syncMuteBtn(muteBtn, mgr);
        };
        sync();
        el.querySelectorAll('input[data-vol]').forEach(function (input) {
            input.addEventListener('input', function () {
                const key = input.getAttribute('data-vol');
                const pct = parseInt(input.value, 10) || 0;
                input.style.setProperty('--look-fill', pct + '%');
                const out = input.nextElementSibling;
                if (out) out.textContent = pct + '%';
                applyPct(key, pct);
                syncMuteBtn(muteBtn, mgr);
            });
            ['keydown', 'keyup'].forEach(function (t) {
                input.addEventListener(t, function (e) { e.stopPropagation(); });
            });
        });
        el.addEventListener('vf-vol-sync', sync);
        return el;
    }

    // All tool icons are drawn on the same 16x16 pixel grid.
    // Every icon: 16x16 grid, 2px strokes, square caps, no fills.
    const svg16 = function (body) {
        return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" shape-rendering="crispEdges" aria-hidden="true">' + body + '</svg>';
    };
    const svg24 = function (body) {
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" shape-rendering="geometricPrecision" aria-hidden="true">' + body + '</svg>';
    };
    const RES_ICON = svg16('<rect x="2" y="3" width="12" height="8"/><path d="M8 11v3M5 14h6"/>');
    const FS_ON = svg24('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>');
    const FS_OFF = svg24('<path d="M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5"/>');
    const POWER = svg16('<path d="M4.5 4.5a5 5 0 1 0 7 0M8 2v6"/>');
    // Settings remote (fernbedienung): tall handset body, dial, button rows.
    const FX_ICON = svg24('<rect x="6" y="2" width="12" height="20" rx="2.5"/><circle cx="12" cy="6" r="1" fill="currentColor" stroke="none"/><path d="M12 9v6M9 12h6"/><circle cx="12" cy="12" r="1.3"/><rect x="8.5" y="17" width="2.5" height="2" rx="0.5"/><rect x="13" y="17" width="2.5" height="2" rx="0.5"/>');
    // HUD remote: pilot plate + crest (second fernbedienung).
    const HUD_ICON = svg16('<rect x="2" y="3" width="12" height="10"/><circle cx="6" cy="7" r="2"/><path d="M10 5h2M10 8h2M10 11h2"/>');
    const LAYOUT_ICON = svg16('<rect x="2" y="2" width="5" height="5"/><rect x="9" y="2" width="5" height="5"/><rect x="2" y="9" width="12" height="5"/>');
    // Shown on the layout key itself in place of LAYOUT_ICON while editing — clicking it again
    // exits the edit (it's the same toggle either way), so the icon reads as "cancel/close" rather
    // than still offering to "open" something that's already open.
    const LAYOUT_CANCEL_ICON = svg16('<path d="M3 3l10 10M13 3L3 13"/>');
    // Frame edit: crosshair/target, for the on-screen BEZEL FILL / VINE INSET grips.
    const FRAME_EDIT_ICON = svg16('<circle cx="8" cy="8" r="5"/><path d="M8 1v3M8 12v3M1 8h3M12 8h3"/>');
    // DevMode: allow the native browser right-click menu (Inspect / Reload).
    const CTX_MENU_ICON = svg24('<rect x="5" y="4.5" width="14" height="17" rx="2"/><path d="M9 3h6v4H9zM8.5 11h7M8.5 14.5h7M8.5 18h4"/>');
    const SAVE_ICON = svg16('<rect x="2" y="2" width="12" height="12"/><path d="M6 2v3h4V2"/><rect x="5" y="9" width="6" height="5"/>');
    const RESET_ICON = svg16('<path d="M0.7 2.7v4h4"/><path d="M2.3 10a6 6 0 1 0 1.4-6.2L0.7 6.7"/>');
    const MUTE_ON = svg24('<path d="M3 9h4l5-4v14l-5-4H3z"/><path d="M16 9a5 5 0 0 1 0 6M18.5 6.5a8.5 8.5 0 0 1 0 11"/>');
    const MUTE_OFF = svg24('<path d="M3 9h4l5-4v14l-5-4H3z"/><path d="m16 9 5 6m0-6-5 6"/>');
    // Music settings (Soundtrack Editor): note glyph.
    const MUSIC_ICON = svg16('<circle cx="5" cy="12" r="2"/><circle cx="11" cy="10" r="2"/><path d="M7 12V3l6-1v8"/>');
    // Ship render style: flat slab vs voxel cube.
    const STYLE_FLAT = svg16('<rect x="2" y="4" width="12" height="8"/><path d="M2 8h12"/>');
    const STYLE_VOXEL = svg16('<path d="M8 1l6 3.5v7L8 15 2 11.5v-7z"/><path d="M8 8v7M2 4.5l6 3.5 6-3.5"/>');
    Object.assign(NS, { MUTE_ON, MUTE_OFF, MUSIC_ICON, STYLE_FLAT, STYLE_VOXEL });
    vfs.resOpen = false;
    vfs.fxOpen = false;
    vfs.volOpen = false;
    // Combat / sim speed (0.5×–2×). Read by game-loop via window.vfGetGameSpeed.
    // Target is persisted; heard value eases so SPD changes transition (music + sim).
    const SPEED_KEY = 'vf_game_speed';
    const SPEED_EASE_MS = 900;
    (function initGameSpeed() {
        let n = 1;
        try {
            const raw = parseFloat(localStorage.getItem(SPEED_KEY));
            // 0.2× ≈ 30 BPM at default MUSIC 132.
            if (Number.isFinite(raw)) n = Math.max(0.2, Math.min(2, raw));
        } catch (e) { /* ignore */ }
        vfs.gameSpeed = n;
        vfs.gameSpeedHeard = n;
        vfs._speedRaf = 0;
        vfs._speedGen = 0;
        vfs._speedFrom = n;
        vfs._speedTo = n;
        vfs._speedT0 = 0;
        vfs._speedUiAt = 0;
    })();
    const clampSpeed = function (v) {
        const n = Number(v);
        return Number.isFinite(n) ? Math.max(0.2, Math.min(2, n)) : 1;
    };
    const pushSpeedTempo = function (mode) {
        try {
            if (typeof vfTrackerManager === 'undefined' || !vfTrackerManager._applyPlaybackTempo) return;
            if (mode === 'soft') vfTrackerManager._applyPlaybackTempo({ soft: true });
            else if (mode === 'finalize') vfTrackerManager._applyPlaybackTempo({ finalize: true });
            else vfTrackerManager._applyPlaybackTempo();
        } catch (e) { /* ignore */ }
    };
    const formatSpeedBpm = function (speedMul) {
        const mul = clampSpeed(speedMul != null ? speedMul : vfs.gameSpeedHeard);
        // Prefer live tracker BPM (includes STYLE/scene); else MUSIC BPM × SPD.
        try {
            if (typeof vfTrackerManager !== 'undefined' && vfTrackerManager.getPlaybackBpm) {
                const live = Number(vfTrackerManager.getPlaybackBpm());
                if (Number.isFinite(live) && live > 0) return Math.round(live) + ' BPM';
            }
        } catch (e) { /* ignore */ }
        let base = 132;
        try {
            if (typeof volumeControlsManager !== 'undefined' && volumeControlsManager.getMusicBpm) {
                base = Number(volumeControlsManager.getMusicBpm()) || base;
            } else if (typeof volumeControlsManager !== 'undefined') {
                base = Number(volumeControlsManager.musicBpm) || base;
            }
        } catch (e2) { /* ignore */ }
        return Math.round(Math.max(30, Math.min(300, base * mul))) + ' BPM';
    };
    const syncSpeedReadout = function () {
        const now = performance.now();
        if (now - (Number(vfs._speedUiAt) || 0) < 48) return;
        vfs._speedUiAt = now;
        try {
            const out = document.querySelector('#vfVolSpeedRow output');
            if (!out) return;
            out.textContent = formatSpeedBpm(vfs.gameSpeedHeard);
        } catch (e) { /* ignore */ }
    };
    const tickSpeedEase = function (now) {
        const gen = vfs._speedTickGen;
        if (gen !== vfs._speedGen) {
            // Stale RAF after a newer scrub — drop.
            return;
        }
        const from = Number(vfs._speedFrom) || 1;
        const to = Number(vfs._speedTo) || 1;
        const t0 = Number(vfs._speedT0) || now;
        const u = Math.max(0, Math.min(1, (now - t0) / SPEED_EASE_MS));
        // Quintic smootherstep — gentler than quadratic at the ends.
        const e = u * u * u * (u * (u * 6 - 15) + 10);
        vfs.gameSpeedHeard = from + (to - from) * e;
        if (u < 1) {
            pushSpeedTempo('soft');
            syncSpeedReadout();
            vfs._speedRaf = requestAnimationFrame(tickSpeedEase);
            vfs._speedTickGen = gen;
            return;
        }
        vfs._speedRaf = 0;
        vfs.gameSpeedHeard = to;
        pushSpeedTempo('finalize');
        syncSpeedReadout();
        try {
            const plate = document.getElementById('vf-vol');
            if (plate) plate.dispatchEvent(new Event('vf-vol-sync'));
        } catch (e2) { /* ignore */ }
    };
    const startSpeedEase = function (from, to) {
        vfs._speedGen = (vfs._speedGen | 0) + 1;
        if (vfs._speedRaf) {
            try { cancelAnimationFrame(vfs._speedRaf); } catch (e) { /* ignore */ }
            vfs._speedRaf = 0;
        }
        vfs._speedFrom = clampSpeed(from);
        vfs._speedTo = clampSpeed(to);
        vfs._speedT0 = performance.now();
        if (Math.abs(vfs._speedFrom - vfs._speedTo) < 0.0005) {
            vfs.gameSpeedHeard = vfs._speedTo;
            pushSpeedTempo('finalize');
            syncSpeedReadout();
            return;
        }
        vfs._speedTickGen = vfs._speedGen;
        vfs._speedRaf = requestAnimationFrame(tickSpeedEase);
    };
    window.vfGetGameSpeed = function () {
        const n = Number(vfs.gameSpeedHeard != null ? vfs.gameSpeedHeard : vfs.gameSpeed);
        return Number.isFinite(n) ? Math.max(0.2, Math.min(2, n)) : 1;
    };
    window.vfGetGameSpeedTarget = function () {
        return clampSpeed(vfs.gameSpeed);
    };
    window.vfSetGameSpeed = function (v, opts) {
        const n = clampSpeed(v);
        vfs.gameSpeed = n;
        try { localStorage.setItem(SPEED_KEY, String(n)); } catch (e) { /* ignore */ }
        if (opts && opts.immediate) {
            vfs._speedGen = (vfs._speedGen | 0) + 1;
            if (vfs._speedRaf) {
                try { cancelAnimationFrame(vfs._speedRaf); } catch (e3) { /* ignore */ }
                vfs._speedRaf = 0;
            }
            vfs.gameSpeedHeard = n;
            pushSpeedTempo('finalize');
            return n;
        }
        const from = Number(vfs.gameSpeedHeard != null ? vfs.gameSpeedHeard : vfs.gameSpeed) || 1;
        startSpeedEase(from, n);
        return n;
    };

    // Per-faction frame style overrides (bevel, plate colours, deco), kept in localStorage.
    const FACTIONS = ['terran', 'kronax', 'voidborn', 'pirate', 'machine'];
    const FRAME_KEY = 'vf-frame-style';
    const FRAME_PROPS = ['--fr-bevel', '--fr-bevel-set', '--hull', '--hull-lit', '--hull-dark', '--fr-bloom'];
    vfs.frameStyles = {};
    try { vfs.frameStyles = JSON.parse(localStorage.getItem(FRAME_KEY) || '{}') || {}; } catch (e) { vfs.frameStyles = {}; }
    vfs.editFaction = null;
    function saveFrameStyles() {
        try { localStorage.setItem(FRAME_KEY, JSON.stringify(vfs.frameStyles)); } catch (e) { /* ignore */ }
    }
    function applyFrameStyle() {
        applyFrameStyle0();
        // the bezel art follows HULL / LIT / DARK of this faction
        if (window.bezelEditorUI && window.bezelEditorUI.refreshColors) window.bezelEditorUI.refreshColors();
    }
    function applyFrameStyle0() {
        const frame = document.getElementById('vf-bezel');
        if (!frame) return;
        const root = document.documentElement;
        FRAME_PROPS.forEach(function (p) { frame.style.removeProperty(p); });
        frame.style.removeProperty('--fr-deco');
        frame.style.removeProperty('--fr-vine-inset');
        // Screen stays behind the bezel: no peek into the band.
        root.style.removeProperty('--fr-stage-inset');
        const st = vfs.frameStyles[frame.getAttribute('data-faction')];
        if (!st) return;
        if (st.bevel != null) {
            frame.style.setProperty('--fr-bevel', 'calc(' + st.bevel + ' * var(--u))');
            // Pixel frame zeroes --fr-bevel; its glass-edge bevel reads this instead.
            frame.style.setProperty('--fr-bevel-set', 'calc(' + st.bevel + ' * var(--u))');
        }
        if (st.hull) frame.style.setProperty('--hull', st.hull);
        if (st.lit) frame.style.setProperty('--hull-lit', st.lit);
        if (st.dark) frame.style.setProperty('--hull-dark', st.dark);
        if (st.deco != null) frame.style.setProperty('--fr-deco', String(st.deco / 100));
        // Single band-fill knob → .vf-bezel-back (stage peek / dual crop removed).
        if (st.vineInset != null) frame.style.setProperty('--fr-vine-inset', String(st.vineInset));
        // Brightest LIGHT steps (+20 / +45) make the frame bloom: stronger glow around the bezel art.
        const lMax = Math.max.apply(null, ['hull', 'lit', 'dark'].map(function (k) { return (st.adj && st.adj[k] && st.adj[k].l) || 0; }));
        frame.style.setProperty('--fr-bloom', String(lMax >= 45 ? 1 : lMax >= 20 ? 0.5 : 0));
    }
    (function watchFrame() {
        const frame = document.getElementById('vf-bezel');
        if (!frame) { document.addEventListener('DOMContentLoaded', watchFrame, { once: true }); return; }
        new MutationObserver(applyFrameStyle).observe(frame, { attributes: true, attributeFilter: ['data-faction'] });
        applyFrameStyle();
    })();
    // Pixel frame: the stage (body) is cut to the faction silhouette on the frame's own grid.
    // The silhouette (--fr-shape: polygon or rounded inset) is resolved to pixels, rasterised to
    // equal square cells and applied as a mask, so outer corners and notches step like voxels.
    function splitTop(str, sep) {
        const out = []; let depth = 0, cur = '';
        for (let i = 0; i < str.length; i++) {
            const ch = str[i];
            if (ch === '(') depth++;
            if (ch === ')') depth--;
            if (depth === 0 && (sep === ',' || sep === '/' ? ch === sep : /\s/.test(ch))) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
            cur += ch;
        }
        if (cur.trim()) out.push(cur.trim());
        return out;
    }
    let silhouetteRaf = 0, silKey = '';
    function clearSilhouette() {
        document.documentElement.removeAttribute('data-vf-frame-sil');
        document.documentElement.removeAttribute('data-vf-frame-vox');
        const plates = document.querySelector('#vf-bezel .vf-fr');
        if (plates) { plates.style.removeProperty('background-image'); plates.style.removeProperty('background-size'); }
    }
    // Voxel frame: the whole plate is shaded per cell into a cw×ch bitmap and shown upscaled with
    // image-rendering: pixelated, so every edge, corner and rounding lands on the shared --fr-px lattice.
    // Relief: a distance transform turns the band into a height field (rounded ridge towards the outer
    // edge and the screen opening), normals from that field are lit from the top-left and mapped onto a
    // faction colour ramp. Costs one small PNG per resize / faction /
    // style change instead of a live SVG filter (which dropped the game to ~3 FPS).
    // Pixel rounding of the outline itself: a morphological opening (erode, then dilate with a disk of
    // r cells) steps every convex corner of the actual silhouette — tabs, notches, the frame corners —
    // instead of intersecting with a box-sized rounded rect, which ate thin corner tabs and left the
    // real frame edge with a hard square corner. Works in place on the RGBA alpha channel.
    function roundCellMask(data, cw, ch, r) {
        const disk = [];
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + r * 0.8) disk.push([dx, dy]);
        const src = new Uint8Array(cw * ch);
        for (let i = 0; i < src.length; i++) src[i] = data[i * 4 + 3] >= 128 ? 1 : 0;
        const pass = function (a, keep) {
            const out = new Uint8Array(a.length);
            for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
                let v = keep;
                for (let k = 0; k < disk.length && v === keep; k++) {
                    const xx = x + disk[k][0], yy = y + disk[k][1];
                    const s = xx < 0 || yy < 0 || xx >= cw || yy >= ch ? 0 : a[yy * cw + xx];
                    if (s !== keep) v = s;
                }
                out[y * cw + x] = v;
            }
            return out;
        };
        const opened = pass(pass(src, 1), 0);
        for (let i = 0; i < opened.length; i++) data[i * 4 + 3] = opened[i] ? 255 : 0;
    }
    function paintVoxelFrame(plates, sil, holeData, cw, ch, cell, o, W, H) {
        const n = cw * ch;
        const solid = new Uint8Array(n), nearHole = new Uint8Array(n);
        for (let i = 0; i < n; i++) solid[i] = sil[i * 4 + 3] >= 128 && !(holeData && holeData[i * 4 + 3] >= 128) ? 1 : 0;
        // Chamfer distance (1 / √2) to the nearest empty cell; the canvas border counts as empty.
        const dist = new Float32Array(n);
        for (let i = 0; i < n; i++) dist[i] = solid[i] ? 1e9 : 0;
        const at = function (x, y) { return x < 0 || y < 0 || x >= cw || y >= ch ? 0 : dist[y * cw + x]; };
        const D = Math.SQRT2;
        for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
            const i = y * cw + x; if (!solid[i]) continue;
            dist[i] = Math.min(dist[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D);
        }
        for (let y = ch - 1; y >= 0; y--) for (let x = cw - 1; x >= 0; x--) {
            const i = y * cw + x; if (!solid[i]) continue;
            dist[i] = Math.min(dist[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D);
        }
        if (holeData) {
            for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
                if (!solid[y * cw + x]) continue;
                for (let dy = -1; dy <= 1 && !nearHole[y * cw + x]; dy++) for (let dx = -1; dx <= 1; dx++) {
                    const xx = x + dx, yy = y + dy;
                    if (xx >= 0 && yy >= 0 && xx < cw && yy < ch && holeData[(yy * cw + xx) * 4 + 3] >= 128) { nearHole[y * cw + x] = 1; break; }
                }
            }
        }
        // Rounded bevel: height rises over R cells (quarter sine), then a flat plateau.
        const R = Math.max(3, o.bevel + 2);
        const height = function (x, y) {
            const d = at(x, y);
            return d <= 0 ? 0 : R * Math.sin(Math.min(1, (d - 0.5) / R) * Math.PI / 2);
        };
        const mix = function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
        const white = [255, 255, 255], black = [0, 0, 0];
        // Shadow → hull → highlight, from the faction tokens (FACTIONS tab overrides follow).
        const ramp = [
            mix(black, o.dark, 0.6), o.dark, mix(o.dark, o.hull, 0.5), o.hull,
            mix(o.hull, o.lit, 0.5), o.lit, mix(o.lit, white, 0.4), mix(o.lit, white, 0.7)
        ];
        const flatIdx = 3;
        const L = [-0.62, -0.62, 0.48];
        const img = new ImageData(cw, ch);
        const px = img.data;
        for (let y = 0; y < ch; y++) {
            for (let x = 0; x < cw; x++) {
                const i = y * cw + x;
                if (!solid[i]) continue;
                // Central-difference normal of the height field, lit from the top-left.
                const gx = (height(x + 1, y) - height(x - 1, y)) * 0.9, gy = (height(x, y + 1) - height(x, y - 1)) * 0.9;
                const len = Math.hypot(gx, gy, 1);
                const lambert = (-gx * L[0] - gy * L[1] + L[2]) / len;
                // Relative to a flat face (= hull), stretched over the ramp and posterised to clean steps.
                let t = flatIdx + (lambert - L[2]) * 10;
                // Each edge gets a one-cell rim: highlight where the slope faces the light, deep shade where not.
                if (dist[i] < 1.5 && Math.abs(gx) + Math.abs(gy) > 0.05) t += -gx - gy > 0 ? 2 : -2;
                // The screen sits in a recess: the cells touching the opening fall into a dark groove.
                if (nearHole[i]) t = Math.min(t, 0);
                const c = ramp[Math.max(0, Math.min(ramp.length - 1, Math.round(t)))];
                px[i * 4] = c[0]; px[i * 4 + 1] = c[1]; px[i * 4 + 2] = c[2]; px[i * 4 + 3] = 255;
            }
        }
        // The stage is scaled (--stage-scale × devicePixelRatio), so a cw×ch bitmap would be resampled at a
        // non-integer factor and the cells go soft. Bake it at device resolution instead: every cell edge
        // lands on a whole device pixel and the browser only has to map the image 1:1.
        const dev = o.devScale > 0 ? o.devScale : 1;
        const out = document.createElement('canvas');
        out.width = Math.max(1, Math.round(cw * cell * dev)); out.height = Math.max(1, Math.round(ch * cell * dev));
        const ox = out.getContext('2d');
        const edge = function (i) { return Math.round(i * cell * dev); };
        for (let y = 0; y < ch; y++) {
            const y0 = edge(y), y1 = edge(y + 1);
            for (let x = 0; x < cw; x++) {
                const i = (y * cw + x) * 4;
                if (!px[i + 3]) continue;
                ox.fillStyle = 'rgb(' + Math.round(px[i]) + ',' + Math.round(px[i + 1]) + ',' + Math.round(px[i + 2]) + ')';
                ox.fillRect(edge(x), y0, edge(x + 1) - edge(x), y1 - y0);
            }
        }
        plates.style.backgroundImage = 'url(' + out.toDataURL('image/png') + ')';
        // Must stay cw*cell/ch*cell (the bitmap's own grid), not the frame's live W/H: pinning it to W/H
        // stretches each baked cell non-uniformly whenever W isn't itself a whole multiple of cell, which
        // is what made the pixels look squashed/sheared on the corners.
        plates.style.backgroundSize = (cw * cell) + 'px ' + (ch * cell) + 'px';
        document.documentElement.setAttribute('data-vf-frame-vox', '');
    }
    function updateSilhouette() {
        silhouetteRaf = 0;
        const tS = performance.now();
        const body = document.body, frame = document.getElementById('vf-bezel');
        if (!body || !frame) return;
        const off = document.documentElement.getAttribute('data-vf-frame-px') !== 'on';
        // Everything below is in the stage's own (unscaled) CSS pixels, the same units the frame's
        // filter grid and --fr-px use, so the stepped silhouette lines up with the frame cells at
        // any window size. The clip itself is normalised (objectBoundingBox): it follows the
        // layer's box whatever scale / zoom the layer has.
        const cell = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fr-px')) || 0;
        // Only the frame's own plates are cut (CSS: html[data-vf-frame-sil] #vf-bezel .vf-fr), never the stage or the
        // bezel itself — so nothing that sits in the bezel (pilot thumbnail, screens, tools) is ever sheared off.
        const W = frame.offsetWidth, H = frame.offsetHeight;
        const shape = getComputedStyle(frame).getPropertyValue('--fr-shape').trim();
        if (off || !cell || !shape || shape === 'none' || W < 4 || H < 4) {
            clearSilhouette(); silKey = ''; return;
        }
        // Same shape, size and cell as the mask already in place: rebuilding it would only re-invalidate (repaint) the whole
        // clipped screen. Every root style tick during a faction switch used to do that 3-4 times (flicker inside the bezel).
        const outRNow = getComputedStyle(document.documentElement).getPropertyValue('--fr-out');
        const fcs = getComputedStyle(frame);
        const plates = frame.querySelector('.vf-fr');
        const hole = frame.querySelector('.vf-fr-hullB .vf-fr-hole');
        const hcs = hole ? getComputedStyle(hole) : null;
        const voxKeyNow = ['--hull', '--hull-lit', '--hull-dark', '--fr-bevel', '--fr-bv'].map(function (p) { return fcs.getPropertyValue(p).trim(); }).join(',')
            + (hole ? '|' + [hole.offsetLeft, hole.offsetTop, hole.offsetWidth, hole.offsetHeight, hcs.borderTopLeftRadius, hcs.borderTopRightRadius, hcs.borderBottomRightRadius, hcs.borderBottomLeftRadius].join(',') : '');
        // Device pixels per stage pixel: the voxel bitmap is baked at this resolution (see paintVoxelFrame).
        const devScale = (frame.getBoundingClientRect().width / W) * (window.devicePixelRatio || 1);
        const silKeyNow = shape + '|' + W + 'x' + H + '|' + cell + '|' + outRNow + '|' + voxKeyNow + '|' + devScale.toFixed(4);
        if (silKeyNow === silKey && document.getElementById('vfStageClipPath') && document.documentElement.hasAttribute('data-vf-frame-sil')
            && plates && plates.style.backgroundImage) return;
        const probe = document.createElement('div');
        probe.id = 'vfSilProbe';
        probe.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;width:' + W + 'px;height:' + H + 'px';
        const dot = document.createElement('div');
        dot.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0';
        probe.appendChild(dot);
        frame.appendChild(probe);
        const px = function (expr, prop) {
            dot.style[prop] = expr;
            const v = prop === 'left' ? dot.offsetLeft : prop === 'top' ? dot.offsetTop : prop === 'width' ? dot.offsetWidth : dot.offsetHeight;
            dot.style[prop] = '0';
            return v;
        };
        const cw = Math.ceil(W / cell), ch = Math.ceil(H / cell);
        const small = document.createElement('canvas');
        small.width = cw; small.height = ch;
        const sx = small.getContext('2d', { willReadFrequently: true });
        sx.scale(1 / cell, 1 / cell);
        sx.fillStyle = '#000';
        let ok = true;
        // FRAME ROUND also rounds the outer corners (see roundCellMask below, done on the cell mask).
        const outR = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fr-out')) || 0;
        try {
            if (shape.indexOf('polygon(') === 0) {
                const pts = splitTop(shape.slice(8, -1), ',').map(function (pt) {
                    const xy = splitTop(pt, ' ');
                    return [px(xy[0], 'left'), px(xy[1], 'top')];
                });
                sx.beginPath();
                pts.forEach(function (q, i) { if (i) sx.lineTo(q[0], q[1]); else sx.moveTo(q[0], q[1]); });
                sx.closePath(); sx.fill();
            } else if (shape.indexOf('inset(') === 0) {
                const inner = shape.slice(6, -1);
                const rest = inner.slice(inner.indexOf('round') + 5);
                const hv = splitTop(rest, '/');
                const hx = splitTop(hv[0], ' '), vy = splitTop(hv[1] || hv[0], ' ');
                const rad = [0, 1, 2, 3].map(function (i) {
                    return { x: px(hx[i % hx.length], 'width'), y: px(vy[i % vy.length], 'height') };
                });
                sx.beginPath(); sx.roundRect(0, 0, W, H, rad); sx.fill();
            } else ok = false;
        } catch (e) { ok = false; }
        // Voxel pass inputs, resolved while the probe still sits in the frame: plate colours, bevel
        // depths (in whole cells) and the screen opening rasterised on the same cell grid.
        const rgbOf = function (expr) {
            dot.style.color = expr;
            const m = /([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(getComputedStyle(dot).color);
            dot.style.color = '';
            return m ? [+m[1], +m[2], +m[3]] : [0, 0, 0];
        };
        const cHull = rgbOf('var(--hull)'), cLit = rgbOf('var(--hull-lit)'), cDark = rgbOf('var(--hull-dark)');
        const bevelCells = Math.max(1, Math.round(px('var(--fr-bevel)', 'width') / cell));
        const edgeCells = Math.max(1, Math.round(px('var(--fr-bv, calc(3 * var(--u)))', 'width') / cell));
        let holeData = null;
        if (ok && hole && hole.offsetWidth > 0 && hole.offsetHeight > 0) {
            const hc = document.createElement('canvas');
            hc.width = cw; hc.height = ch;
            const hx = hc.getContext('2d', { willReadFrequently: true });
            hx.scale(1 / cell, 1 / cell);
            const rr = [hcs.borderTopLeftRadius, hcs.borderTopRightRadius, hcs.borderBottomRightRadius, hcs.borderBottomLeftRadius].map(function (r) {
                const p = r.split(' ');
                return { x: parseFloat(p[0]) || 0, y: parseFloat(p[1] || p[0]) || 0 };
            });
            hx.beginPath(); hx.roundRect(hole.offsetLeft, hole.offsetTop, hole.offsetWidth, hole.offsetHeight, rr); hx.fill();
            holeData = hx.getImageData(0, 0, cw, ch).data;
        }
        probe.remove();
        if (!ok) { clearSilhouette(); silKey = ''; return; }
        const data = sx.getImageData(0, 0, cw, ch).data;
        // A third of --fr-out keeps tabs and notches of the faction shape (a few cells wide) intact.
        if (outR > 0) roundCellMask(data, cw, ch, Math.max(1, Math.round(outR / cell / 3)));
        if (plates) paintVoxelFrame(plates, data, holeData, cw, ch, cell, { hull: cHull, lit: cLit, dark: cDark, bevel: bevelCells, edge: edgeCells, devScale: devScale }, W, H);
        // One path of merged runs of whole cells (square staircase), in 0..1 box units.
        const nx = function (x) { return Math.min(1, x * cell / W).toFixed(6); };
        const ny = function (y) { return Math.min(1, y * cell / H).toFixed(6); };
        let d = '';
        const open = {};
        const runsOf = function (y) {
            const runs = []; let x0 = -1;
            for (let x = 0; x <= cw; x++) {
                const on = x < cw && data[(y * cw + x) * 4 + 3] >= 128;
                if (on && x0 < 0) x0 = x;
                if (!on && x0 >= 0) { runs.push(x0 + ':' + x); x0 = -1; }
            }
            return runs;
        };
        const flush = function (key, y1) {
            const pr = key.split(':'), y0 = open[key];
            const x0 = +pr[0], x1 = +pr[1];
            d += 'M' + nx(x0) + ' ' + ny(y0) + 'H' + nx(x1) + 'V' + ny(y1) + 'H' + nx(x0) + 'Z';
            delete open[key];
        };
        for (let y = 0; y <= ch; y++) {
            const runs = y < ch ? runsOf(y) : [];
            Object.keys(open).forEach(function (k) { if (runs.indexOf(k) < 0) flush(k, y); });
            runs.forEach(function (k) { if (open[k] === undefined) open[k] = y; });
        }
        let svg = document.getElementById('vfStageClipSvg');
        if (!svg) {
            svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.id = 'vfStageClipSvg';
            svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
            svg.style.position = 'absolute';
            svg.setAttribute('aria-hidden', 'true');
            svg.innerHTML = '<clipPath id="vfStageClip" clipPathUnits="objectBoundingBox"><path id="vfStageClipPath"/></clipPath>';
            document.documentElement.appendChild(svg);
        }
        document.getElementById('vfStageClipPath').setAttribute('d', d);
        if (window.vfLog) window.vfLog('mask', 'pixel silhouette rebuilt in ' + Math.round(performance.now() - tS) + 'ms (' + cw + 'x' + ch + ' cells, path ' + d.length + ' chars)');
        document.documentElement.setAttribute('data-vf-frame-sil', '');
        silKey = silKeyNow;
    }
    let silhouetteDue = 0;
    function scheduleSilhouette(force) {
        // Coalesce resize/style storms: at most ~8 rebuilds/sec unless a faction swap forces sync.
        const now = performance.now();
        if (!force && silhouetteDue && now < silhouetteDue) {
            if (!silhouetteRaf) {
                silhouetteRaf = requestAnimationFrame(function () {
                    silhouetteRaf = 0;
                    updateSilhouette();
                    silhouetteDue = performance.now() + 120;
                });
            }
            return;
        }
        if (!silhouetteRaf) {
            silhouetteRaf = requestAnimationFrame(function () {
                silhouetteRaf = 0;
                updateSilhouette();
                silhouetteDue = performance.now() + 120;
            });
        }
    }
    (function watchSilhouette() {
        const frame = document.getElementById('vf-bezel');
        if (!frame || !document.body) { document.addEventListener('DOMContentLoaded', watchSilhouette, { once: true }); return; }
        // A faction change rebuilds the stepped mask in the same task (before paint): a frame late showed the new frame under the old mask.
        new MutationObserver(function () {
            if (silhouetteRaf) { cancelAnimationFrame(silhouetteRaf); silhouetteRaf = 0; }
            updateSilhouette();
            silhouetteDue = performance.now() + 120;
        }).observe(frame, { attributes: true, attributeFilter: ['data-faction'] });
        // Colour / bevel overrides (FACTIONS tab) land as inline styles on the frame: re-shade the voxels.
        new MutationObserver(function () { scheduleSilhouette(false); }).observe(frame, { attributes: true, attributeFilter: ['style'] });
        new MutationObserver(function () { scheduleSilhouette(false); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-vf-frame-px', 'style'] });
        if (window.ResizeObserver) {
            const ro = new ResizeObserver(function () { scheduleSilhouette(false); });
            // Bezel size only — not body childList (menus/combat DOM thrash rebuilt the mask constantly).
            ro.observe(frame);
        }
        window.addEventListener('resize', function () { scheduleSilhouette(false); });
        window.addEventListener('vf-pilot-changed', function () { scheduleSilhouette(true); });
        scheduleSilhouette(true);
    })();
    function hex(c) {
        const m = /(\d+)[^\d]+(\d+)[^\d]+(\d+)/.exec(c || '');
        if (!m) return /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#000000';
        return '#' + [m[1], m[2], m[3]].map(function (n) { return (+n).toString(16).padStart(2, '0'); }).join('');
    }
    // Frame colours: HUE absolute, SAT / LIGHT relative to the faction's stylesheet default
    // (middle step = unchanged), so touching one slider never makes the others jump.
    const FR_SAT = [20, 60, 100, 130, 170], FR_LIGHT = [-12, -6, 0, 20, 45]; // top LIGHT steps push into bloom range
    function frameDefaults(f) {
        const t = document.createElement('div');
        t.className = 'vf-bezel';
        t.setAttribute('data-faction', f);
        t.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:0;height:0';
        document.documentElement.appendChild(t);
        const cs = getComputedStyle(t);
        const out = { hull: hex(cs.getPropertyValue('--hull').trim()), lit: hex(cs.getPropertyValue('--hull-lit').trim()), dark: hex(cs.getPropertyValue('--hull-dark').trim()) };
        t.remove();
        return out;
    }
    function frameAdjust(hexColor, adj) {
        const hsl = hexToHsl(hexColor);
        return hslToHex(adj.h, Math.max(0, Math.min(100, hsl[1] * adj.s / 100)), Math.max(0, Math.min(100, hsl[2] + adj.l)));
    }
    function hexToHsl(c) {
        const n = parseInt(hex(c).slice(1), 16);
        const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
        let h = 0, sat = 0;
        if (d) {
            sat = d / (1 - Math.abs(2 * l - 1));
            if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
            h *= 60; if (h < 0) h += 360;
        }
        return [Math.round(h), Math.round(sat * 100), Math.round(l * 100)];
    }
    function hslToHex(h, sPct, lPct) {
        const sat = sPct / 100, l = lPct / 100;
        const c = (1 - Math.abs(2 * l - 1)) * sat, hp = (((h % 360) + 360) % 360) / 60;
        const x = c * (1 - Math.abs((hp % 2) - 1)), m = l - c / 2;
        const rgb = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
        return '#' + rgb.map(function (v) { return Math.max(0, Math.min(255, Math.round((v + m) * 255))).toString(16).padStart(2, '0'); }).join('');
    }
    function setPreviewFaction(f) {
        const frame = document.getElementById('vf-bezel');
        if (!frame) return;
        const run = function () {
            frame.setAttribute('data-fx-preview', '1');
            frame.setAttribute('data-faction', f);
            // Preview the whole GUI in that faction (accent + palette, cross-faded); released on end.
            if (typeof factionShipStyles !== 'undefined' && factionShipStyles.applyDocumentFactionTheme) factionShipStyles.applyDocumentFactionTheme(f);
            // The station overlay carries its own faction palette; preview it there too (not saved).
            if (typeof homeStationUI !== 'undefined' && homeStationUI.applyFactionTheme) homeStationUI.applyFactionTheme(f);
            applyFrameStyle();
        };
        if (window.vfCrossfade && frame.getAttribute('data-faction') !== f) window.vfCrossfade(run); else run();
    }
    function endPreviewFaction() {
        const frame = document.getElementById('vf-bezel');
        if (!frame || !frame.hasAttribute('data-fx-preview')) return;
        frame.removeAttribute('data-fx-preview');
        vfs.editFaction = null;
        if (typeof factionShipStyles !== 'undefined' && factionShipStyles.applyDocumentFactionTheme) factionShipStyles.applyDocumentFactionTheme();
        if (typeof homeStationUI !== 'undefined' && homeStationUI.applyFactionTheme) homeStationUI.applyFactionTheme();
        syncPilotPlate(); // snaps back to the active profile's faction
    }

    // Visual-settings sidebar (opened from the bezel tools, available on every screen):
    // tabs FX / VOXEL / VOXELPIXEL / FRAME / SIZES. In combat it pauses the game while open.
    const FX_TABS = [['fx', 'FX'], ['look', 'LOOK'], ['voxel', 'VOXEL'], ['voxelpixel', 'VOXELPIXEL'], ['frame', 'FACTIONS'], ['sizes', 'SIZES'], ['text', 'TEXT'], ['difficulty', 'DIFFICULTY'], ['perf', 'PERF'], ['debug', 'DEBUG'], ['audio', 'AUDIO'], ['tools', 'TOOLS']];
    // Remote key clusters: [caption, tab ids]; the plate lays them out two clusters per row.
    const FX_CLUSTERS = [['DISPLAY', ['fx', 'look', 'frame']], ['LAYOUT', ['sizes', 'text']], ['GAME', ['difficulty']], ['SYSTEM', ['perf', 'debug', 'audio', 'tools']]];
    const FX_TAB_ICONS = {
        fx: svg16('<path d="M8 1v3M8 12v3M1 8h3M12 8h3M3 3l2 2M11 11l2 2M13 3l-2 2M5 11l-2 2"/>'),
        look: svg16('<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="2"/>'),
        tools: svg16('<path d="M4 4l8 8M12 4l-8 8"/><rect x="2" y="2" width="12" height="12"/>'),
        voxel: svg16('<path d="M8 2l5 3v6l-5 3-5-3V5zM3 5l5 3 5-3M8 8v6"/>'),
        voxelpixel: svg16('<rect x="2" y="2" width="5" height="5"/><rect x="9" y="2" width="5" height="5"/><rect x="2" y="9" width="5" height="5"/><rect x="9" y="9" width="5" height="5"/>'),
        frame: svg16('<rect x="2" y="3" width="12" height="10"/><rect x="5" y="6" width="6" height="4"/>'),
        sizes: svg16('<path d="M2 14V9M2 14h5M14 2v5M14 2H9M3 13l10-10"/>'),
        text: svg16('<path d="M3 13L8 3l5 10M5 10h6"/>'),
        perf: svg16('<path d="M2 12a6 6 0 0112 0M8 12l3-5"/>'),
        difficulty: svg16('<path d="M3 13V8a5 5 0 0110 0v5zM6 9h1M9 9h1M6 13v-2M8 13v-2M10 13v-2"/>'),
        debug: svg16('<path d="M6 2h4v3h3v4h-3v5H6V9H3V5h3zM7 6h2M8 5v2"/>'),
        audio: svg16('<path d="M2 6h3l4-3v10L5 10H2zM11 6c1 1 1 3 0 4M13 4c2 2 2 6 0 8"/>')
    };
    /** Wide enough for AUDIO settings | Music Editor side-by-side (narrow stacks). */
    const FX_AUDIO_SPLIT_MIN_W = 560;
    // Performance switches (remote PERF tab). Stored per machine; applied as <html> attributes the CSS keys on.
    //   sway  AUTO = follow the OS "reduce motion" setting, ON = always sway, OFF = never
    //   heavy ON/OFF = the backdrop-filter layers (chroma / bloom / CRT)
    //   anim  ON/OFF = looping animations of the screen-effect layers and selection pulse
    // Default heavy OFF: SVG backdrop-filters over the whole shell were the main
    // full-app jank source when any CRT/chroma/bloom value was non-zero.
    const PERF_KEY = 'vf-perf';
    const PERF_VER = 3;
    //   map   LOW / BALANCED / HIGH = galaxy-map budget (art detail, which planets spin, fine nebula)
    const perf = { v: PERF_VER, sway: 'AUTO', heavy: 'OFF', anim: 'ON', map: 'BALANCED' };
    try {
        const sp = JSON.parse(localStorage.getItem(PERF_KEY) || 'null');
        if (sp) {
            if (/^(AUTO|ON|OFF)$/.test(sp.sway)) perf.sway = sp.sway;
            if (/^(ON|OFF)$/.test(sp.heavy)) perf.heavy = sp.heavy;
            if (/^(ON|OFF)$/.test(sp.anim)) perf.anim = sp.anim;
            if (/^(LOW|BALANCED|HIGH)$/.test(sp.map)) perf.map = sp.map;
            // v2 migration: many installs left PERF→heavy ON (bloom/chroma SVG shell
            // filters). That tanks runtime FPS even at tiny bloom values. Once.
            if (Number(sp.v) < 2 && perf.heavy === 'ON') {
                perf.heavy = 'OFF';
            }
            // v3: older versions froze animations by themselves on small machines. Undo that once.
            if (Number(sp.v) < 3) perf.anim = 'ON';
        } else {
            // First boot: heavy FX off; animations stay on everywhere.
            perf.heavy = 'OFF';
        }
    } catch (e) { /* defaults */ }
    perf.v = PERF_VER;
    function applyPerf() {
        const root = document.documentElement;
        // PERFORMANCE MODE always kills heavy shell filters.
        const forceLight = root.hasAttribute('data-vf-performance');
        root.setAttribute('data-vf-perf-heavy', (forceLight || perf.heavy === 'OFF') ? 'off' : 'on');
        root.setAttribute('data-vf-perf-anim', (forceLight || perf.anim === 'OFF') ? 'off' : 'on');
        try { localStorage.setItem(PERF_KEY, JSON.stringify(perf)); } catch (e) { /* ignore */ }
    }
    function setPerf(key, val) {
        if (!(key in perf)) return;
        perf[key] = val;
        applyPerf();
        if (key === 'map') { try { window.dispatchEvent(new CustomEvent('vf:mapquality', { detail: { q: val } })); } catch (e) { /* ignore */ } }
    }
    applyPerf();
    window.vfPerf = perf;
    // Selected section of the remote control survives a refresh.
    const FXTAB_KEY = 'vf-fx-tab';
    vfs.fxTab = 'fx';
    try {
        let savedTab = localStorage.getItem(FXTAB_KEY);
        if (savedTab === 'music') savedTab = 'audio'; // dropped dedicated MUSIC tab (editor lives on AUDIO widen)
        if (savedTab === 'voxelpixel' || savedTab === 'voxel') savedTab = 'fx'; // tabs hidden
        if (FX_TABS.some(function (t) { return t[0] === savedTab; })) vfs.fxTab = savedTab;
    } catch (e) { /* ignore */ }
    vfs.fxPausedByUs = false;
    vfs.fxHideTimer = 0;
    vfs.fxGeomW = 0;
    vfs.fxAudioWide = false;
    vfs._fxFilling = false;
    function getUi() {
        return window.uiAppearanceManager || (typeof uiAppearanceManager !== 'undefined' ? uiAppearanceManager : null);
    }
    // Scroll position per tab, kept across redraws, tab switches and closing the plate.
    vfs.fxScroll = {};
    try { vfs.fxScroll = JSON.parse(localStorage.getItem('vf-fx-scroll') || '{}') || {}; } catch (e) { vfs.fxScroll = {}; }
    vfs.fxScrollLock = false;
    Object.assign(NS, { CTX_MENU_ICON, FACTIONS, FIGHT_INSET, FRAME_EDIT_ICON, FR_LIGHT, FR_SAT, FS_OFF, FS_ON, FXTAB_KEY, FX_ICON, FX_CLUSTERS, FX_TABS, FX_TAB_ICONS, FX_AUDIO_SPLIT_MIN_W, HUD_ICON, LAYOUT_CANCEL_ICON, LAYOUT_ICON, OVERLAY_CHROME, POWER, RESET_ICON, RES_ICON, ROOT, RO_SUPPRESS_MS, SAVE_ICON, SIDE_MAX, SIDE_MIN, SIZE_EPS, perf });
})(window.vfFitScope || (window.vfFitScope = {}));
