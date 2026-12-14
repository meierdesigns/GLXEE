"use strict";

// viewport-fit part 2b: the FX plate builders (split from viewport-fit-part2.js; shared scope: window.vfFitScope).
(function (NS) {
    const vfs = NS.vfs || (NS.vfs = {});
    const { FACTIONS, FR_LIGHT, FR_SAT, FXTAB_KEY, FX_CLUSTERS, FX_TABS, FX_TAB_ICONS, FX_AUDIO_SPLIT_MIN_W, applyFrameStyle, endPreviewFaction, frameAdjust, frameDefaults, getUi, hexToHsl, perf, saveFrameStyles, setPerf, setPreviewFaction } = NS; // from earlier parts
    const { restoreFxScroll, buildFxPlate, startDebugFps, applyFxGeom, startPerfFps } = NS; // from viewport-fit-part2.js (hoisted functions)
    Object.assign(NS, { fillFxPlate, mountFxMusicEditor, fxDevModeOn, fxTabVisible, fxWantAudioMusicSplit, fxWantMusicEditor }); // function (hoisted)

    function fxDevModeOn() {
        return typeof startScreenManager !== 'undefined' && !!startScreenManager.devMode;
    }
    /** DevMode AUDIO always hosts the Music Editor (narrow = stacked, wide = side-by-side). */
    function fxWantMusicEditor() {
        if (!fxDevModeOn() || vfs.fxTab !== 'audio') return false;
        // itch / GitHub ZIP: js/ui/dev/ is gitignored — don't reserve split chrome
        // for a "Local-dev only" stub that makes AUDIO settings feel broken.
        if (vfs._musicEditorUnavailable) return false;
        if (typeof musicEditorUI !== 'undefined') return true;
        // Allow a one-shot load attempt only on local origins that can serve /js/ui/dev/.
        try {
            const h = String(location.hostname || '');
            if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '') return true;
        } catch (e) { /* ignore */ }
        return false;
    }
    /** Wide enough for AUDIO settings | Music Editor side-by-side (else stacked). */
    function fxWantAudioMusicSplit() {
        if (!fxWantMusicEditor()) return false;
        const plate = document.getElementById('vf-fx');
        const w = vfs.fxGeomW || (plate && plate.offsetWidth) || 0;
        return w >= (FX_AUDIO_SPLIT_MIN_W || 560);
    }
    function mountFxMusicEditor() {
        const host = document.getElementById('vf-fx-music-editor');
        if (!host) return;
        const mount = function (ui) {
            if (ui && ui.mount) ui.mount(host, { compact: true });
            else {
                host.innerHTML = '<div class="vf-fx-title">MUSIC EDITOR</div>'
                    + '<p class="vf-fx-row">Local-dev only (`js/ui/dev/` — not uploaded).</p>';
            }
        };
        if (typeof musicEditorUI !== 'undefined') {
            // mount() itself no-ops to a style sync when the editor is already live.
            mount(musicEditorUI);
            return;
        }
        if (vfs._musicEditorLoading) {
            host.innerHTML = '<div class="vf-fx-title">MUSIC EDITOR</div><p class="vf-fx-row">Loading…</p>';
            return;
        }
        vfs._musicEditorLoading = true;
        host.innerHTML = '<div class="vf-fx-title">MUSIC EDITOR</div><p class="vf-fx-row">Loading…</p>';
        const s = document.createElement('script');
        s.src = 'js/ui/dev/music-editor.js?v=' + Date.now();
        s.onload = function () {
            vfs._musicEditorLoading = false;
            const h = document.getElementById('vf-fx-music-editor');
            if (h) mount(typeof musicEditorUI !== 'undefined' ? musicEditorUI : null);
        };
        s.onerror = function () {
            vfs._musicEditorLoading = false;
            vfs._musicEditorUnavailable = true;
            // Rebuild AUDIO without the empty editor split so volume/STYLE faders
            // keep the full remote (hosted ZIP / itch).
            try { if (typeof fillFxPlate === 'function') fillFxPlate(); } catch (err) { /* ignore */ }
        };
        document.head.appendChild(s);
    }

    function fxSeg(items, current, attr, wrap) {
        return '<span class="vf-fx-seg' + (wrap ? ' vf-fx-wrap' : '') + '">' + items.map(function (it) {
            return '<button type="button" data-' + attr + '="' + it[0] + '" class="' + (String(current) === String(it[0]) ? 'on' : '') + '">' + it[1] + '</button>';
        }).join('') + '</span>';
    }
    /** ‹ value › stepper over a list of [value, label] — wraps around. */
    function fxStepper(items, current, attr) {
        let i = items.findIndex(function (it) { return String(it[0]) === String(current); });
        if (i < 0) i = 0;
        const prev = items[(i - 1 + items.length) % items.length][0], next = items[(i + 1) % items.length][0];
        return '<span class="vf-fx-step"><button type="button" data-' + attr + '="' + prev + '" aria-label="Previous">&lt;</button>' +
            '<output>' + items[i][1] + '</output><button type="button" data-' + attr + '="' + next + '" aria-label="Next">&gt;</button></span>';
    }
    /** Slider over a list of allowed values (index slider); shows the value itself. */
    function fxOptSlider(label, id, options, current) {
        let i = options.indexOf(String(current));
        if (i < 0) i = 0;
        const max = Math.max(1, options.length - 1);
        return '<label class="vf-fx-row"><span>' + label + '</span><input type="range" min="0" max="' + max + '" step="1" value="' + i +
            '" data-ix="' + id + '" data-opts="' + options.join('|') + '" style="--look-fill:' + (i / max * 100) + '%"><output>' + options[i] + '</output></label>';
    }
    // Small stroke icons for the DIFFICULTY rows, picked from the setting key.
    const DF_ICONS = {
        damage: '<path d="M8 1l2 5h5l-4 3 2 5-5-3-5 3 2-5-4-3h5z"/>',
        health: '<path d="M8 14L2 8V4h4l2 2 2-2h4v4z"/>',
        speed: '<path d="M2 3l5 5-5 5M8 3l5 5-5 5"/>',
        count: '<path d="M3 3h3v3H3zM10 3h3v3h-3zM3 10h3v3H3zM10 10h3v3h-3z"/>',
        evasion: '<path d="M2 13c3 0 3-10 6-10s3 10 6 10"/>',
        aim: '<circle cx="8" cy="8" r="4"/><path d="M8 1v3M8 12v3M1 8h3M12 8h3"/>',
        obstacle: '<path d="M3 13l-1-6 4-4 6 1 3 5-3 5z"/>',
        rate: '<path d="M9 1L3 9h4l-1 6 7-8H9z"/>',
        ship: '<path d="M8 1l4 10-4-2-4 2zM5 13h6"/>',
        shot: '<path d="M2 8h8M10 5l4 3-4 3z"/>',
        limit: '<path d="M2 4h12M2 8h12M2 12h12"/>'
    };
    function dfIcon(key) {
        let id = 'speed';
        if (key === 'df:playerSpeedMul') id = 'ship';
        else if (key.indexOf('ss:') === 0) id = 'shot';
        else if (/Damage/.test(key)) id = 'damage';
        else if (/Health/.test(key)) id = 'health';
        else if (/Evasion|evasion/.test(key)) id = 'evasion';
        else if (/prediction/.test(key)) id = 'aim';
        else if (/obstacle/.test(key)) id = 'obstacle';
        else if (/AttackRate/.test(key)) id = 'rate';
        else if (/Count/.test(key)) id = 'count';
        else if (/MaxActive/.test(key)) id = 'limit';
        return '<svg class="vf-fx-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" shape-rendering="crispEdges" aria-hidden="true">' + DF_ICONS[id] + '</svg>';
    }
    function fxSlider(label, key, min, max, step, value, unit, displayValue, markValue) {
        if (key.indexOf('df:') === 0 || key.indexOf('ss:') === 0) label = dfIcon(key) + '<em>' + label + '</em>';
        const shown = displayValue == null ? value : displayValue;
        const span = Math.max(1, max - min);
        let markStyle = '';
        let markClass = '';
        let markAttr = '';
        if (markValue != null && Number.isFinite(Number(markValue))) {
            const mv = Math.max(min, Math.min(max, Number(markValue)));
            const markPct = ((mv - min) / span * 100).toFixed(2);
            markStyle = ';--bpm-mark:' + markPct + '%';
            markClass = ' has-bpm-mark';
            markAttr = ' data-bpm-mark="' + Math.round(mv) + '"';
        }
        return '<label class="vf-fx-row"><span>' + label + '</span><input type="range"' +
            (markClass ? ' class="' + markClass.trim() + '"' : '') +
            ' min="' + min + '" max="' + max + '" step="' + step +
            '" value="' + value + '" data-sl="' + key + '" data-unit="' + (unit || '') + '"' + markAttr +
            ' style="--look-fill:' + ((value - min) / span * 100) + '%' + markStyle + '"><output>' +
            (key.indexOf('fx:') === 0 && +value === 0 ? 'OFF' : shown + (unit || '')) + '</output></label>';
    }
    function fxToggle(label, key, on) {
        return '<div class="vf-fx-row"><span>' + label + '</span>' + fxSeg([['OFF', 'OFF'], ['ON', 'ON']], on, 'tg-' + key.replace(':', '-')) + '</div>';
    }
    /** Voice dropdown + option slider + channel volume (BASS / LEAD / ARP / DRUMS). */
    function fxVoiceSelect(label, ch, current, volPct) {
        const opts = (typeof VFTrackerVoices !== 'undefined' && VFTrackerVoices.optionsFor)
            ? VFTrackerVoices.optionsFor(ch)
            : [{ id: 'default', label: 'DEFAULT' }];
        const cur = String(current || 'default');
        let idx = 0;
        for (let i = 0; i < opts.length; i++) if (opts[i].id === cur) { idx = i; break; }
        const max = Math.max(0, opts.length - 1);
        const keys = ['bass', 'lead', 'arp', 'drums'];
        const pct = Math.max(0, Math.min(300, Math.round(Number(volPct) || 100)));
        const ids = opts.map(function (o) { return o.id; }).join('|');
        const labels = opts.map(function (o) { return o.label; }).join('|');
        const html = opts.map(function (o) {
            return '<option value="' + o.id + '"' + (o.id === cur ? ' selected' : '') + '>' + o.label + '</option>';
        }).join('');
        // Order: label | volume | dropdown | style pick (dropdown left of style fader).
        return '<label class="vf-fx-row vf-fx-voice-row"><span>' + label + '</span>' +
            '<input type="range" class="vf-fx-voice-vol" min="0" max="300" step="1" value="' + pct + '" data-sl="au:' + keys[ch] +
            '" data-unit="%" style="--look-fill:' + Math.min(100, pct / 3) + '%" aria-label="' + label + ' volume">' +
            '<select class="vf-fx-voice" data-voice-ch="' + ch + '" title="' + label + ' voice">' + html + '</select>' +
            '<input type="range" class="vf-fx-voice-pick" min="0" max="' + max + '" step="1" value="' + idx +
            '" data-voice-ch="' + ch + '" data-voice-ids="' + ids + '" data-voice-labels="' + labels +
            '" style="--look-fill:' + (idx / Math.max(1, max) * 100) + '%" title="' + label + ' voice slider" aria-label="' + label + ' voice">' +
            '<output>' + pct + '%</output></label>';
    }
    /** Collapsed AUDIO sections { key: true }, loaded once from localStorage. */
    function fxAudioCollapsedMap() {
        if (!vfs._fxAudioCollapsed) {
            let map = {};
            try {
                const raw = JSON.parse(localStorage.getItem('vf_fx_audio_collapsed') || '{}');
                if (raw && typeof raw === 'object' && !Array.isArray(raw)) map = raw;
            } catch (err) { /* ignore */ }
            vfs._fxAudioCollapsed = map;
        }
        return vfs._fxAudioCollapsed;
    }
    /** Collapsible AUDIO block: clickable title + body (VOLUME / VOICES / PLAYBACK / TOGGLES). */
    function fxAudioSection(key, label, bodyHtml) {
        const c = !!fxAudioCollapsedMap()[key];
        return '<section class="vf-fx-sec' + (c ? ' is-collapsed' : '') + '" data-fx-sec="' + key + '">' +
            '<button type="button" class="vf-fx-title" data-fx-sec-toggle="' + key + '" aria-expanded="' + (!c) + '">' +
            '<span class="vf-fx-sec-label">' + label + '</span>' +
            '<i class="vf-fx-title-rule" aria-hidden="true"></i>' +
            '<span class="vf-fx-sec-caret" aria-hidden="true">' + (c ? '▼' : '▲') + '</span></button>' +
            '<div class="vf-fx-sec-body"' + (c ? ' hidden' : '') + '>' + bodyHtml + '</div></section>';
    }
    /** Music STYLE index slider + STRENGTH (amount) on the row below. */
    function fxStyleSelect(currentIdx, junglePct, jungleLabel) {
        const list = (typeof VFTrackerThemes !== 'undefined' && VFTrackerThemes.list)
            ? VFTrackerThemes.list
            : [{ id: 'planet', label: 'PLANET' }];
        const max = Math.max(0, list.length - 1);
        const cur = Math.max(0, Math.min(max, Math.round(Number(currentIdx) || 0)));
        const pct = Math.max(0, Math.min(100, Math.round(Number(junglePct) || 0)));
        const styleName = (list[cur] && list[cur].label) || 'PLANET';
        const strengthLabel = jungleLabel == null ? (pct === 0 ? 'OFF' : pct + '%') : jungleLabel;
        const fill = max > 0 ? (cur / max * 100) : 0;
        return '<label class="vf-fx-row vf-fx-style-pick-row"><span>STYLE</span>' +
            '<input type="range" class="vf-fx-voice-pick" min="0" max="' + max + '" step="1" value="' + cur +
            '" data-sl="au:theme" data-unit="" style="--look-fill:' + fill + '%" title="Music style" aria-label="Music style">' +
            '<output>' + styleName + '</output></label>' +
            fxSlider('STRENGTH', 'au:jungle', 0, 100, 1, pct, '', strengthLabel);
    }
    // Fleet colours (hull / edge / accent / engine of the faction's ships): HUE continuous,
    // SAT / LIGHT in three steps. Slider moves are unsaved drafts shown live; SAVE keeps them.
    function fleetColorsHtml(cur) {
        const fss = typeof factionShipStyles !== 'undefined' ? factionShipStyles : null;
        if (!fss || !fss.getDefaultFactionStyle) return '';
        const style = fss.getFactionStyle(cur), dflt = fss.getDefaultFactionStyle(cur), ov = fss.getColorOverrides(cur);
        const near = function (steps, x) { return steps.reduce(function (bi, y, i) { return Math.abs(y - x) < Math.abs(steps[bi] - x) ? i : bi; }, 0); };
        const dirty = fss.hasColorDraft(cur);
        return '<div class="vf-fx-title vf-fx-title-row"><span>FLEET COLORS</span><button type="button" class="vf-fx-reset" data-fc-reset="' + cur + '">RESET</button></div>' + [['hull', 'HULL (BASE)'], ['edge', 'EDGE'], ['accent', 'ACCENT'], ['engine', 'ENGINE']].map(function (k) {
            const c = style[k[0]];
            if (!c) return '';
            const o = ov[k[0]] || {};
            const row = function (part, tag, min, max, val) {
                return '<span class="hs-fd-slider-tag">' + tag + '</span><input type="range" class="hs-fd-adj hs-fd-adj-' + part + '" min="' + min + '" max="' + max +
                    '" step="1" value="' + val + '" data-fc="' + k[0] + ':' + part + '" aria-label="' + k[1] + ' ' + tag + '">';
            };
            return '<div class="vf-fr-color" data-fc-block="' + k[0] + '"><div class="hs-fd-color-row"><i class="hs-fd-color-chip" style="background:' + c + '"></i>' +
                '<span class="hs-fd-color-label">' + k[1] + '</span><em>' + String(c).toUpperCase() + '</em></div><div class="vf-fr-sliders">' +
                row('h', 'HUE', 0, 359, o.h != null ? o.h : fss.hueOf(dflt[k[0]])) +
                row('s', 'SAT', 0, 4, near(fss.satSteps, o.s != null ? o.s : 100)) +
                row('l', 'LIGHT', 0, 4, near(fss.lightSteps, o.l != null ? o.l : 0)) + '</div></div>';
        }).join('') + '<div class="vf-fx-row vf-fx-actions"><button type="button" class="vf-fx-reset" data-fc-cancel="' + cur + '"' + (dirty ? '' : ' disabled') +
            '>CANCEL</button><button type="button" class="vf-fx-reset" data-fc-save="' + cur + '"' + (dirty ? '' : ' disabled') + '>SAVE</button></div>';
    }
    // Remote navigation: four category keys (DISPLAY / LAYOUT / GAME / SYSTEM) as the main row,
    // the tabs of the active category as sub-tabs underneath.
    const FX_CAT_ICON = { DISPLAY: 'look', LAYOUT: 'sizes', GAME: 'difficulty', SYSTEM: 'perf' };
    function fxCatOf(tabId) {
        for (let i = 0; i < FX_CLUSTERS.length; i++) if (FX_CLUSTERS[i][1].indexOf(tabId) !== -1) return i;
        return 0;
    }
    const FX_CAT_COLOR = ['#4fd8ff', '#6dff7a', '#ff5a3c', '#ffd23c'];
    // Dev-mode only tabs: SIZES + TEXT (LAYOUT category), DEBUG + TOOLS (SYSTEM).
    const FX_DEV_TABS = ['sizes', 'text', 'debug', 'tools'];
    function fxTabVisible(id) {
        return FX_DEV_TABS.indexOf(id) === -1 || fxDevModeOn();
    }
    // A category shows while at least one of its tabs is visible.
    function fxCatVisible(ci) {
        return !!FX_CLUSTERS[ci] && FX_CLUSTERS[ci][1].some(fxTabVisible);
    }
    function fxClampTab() {
        if (fxTabVisible(vfs.fxTab)) return;
        const first = FX_CLUSTERS.findIndex(function (c, ci) { return fxCatVisible(ci); });
        if (first === -1) return;
        const cat = fxCatOf(vfs.fxTab);
        const ids = (fxCatVisible(cat) ? FX_CLUSTERS[cat] : FX_CLUSTERS[first])[1];
        vfs.fxTab = ids.filter(fxTabVisible)[0];
    }
    function fxNavHtml() {
        // Saved tab inside a hidden category (dev mode off): fall back to the first visible category.
        fxClampTab();
        const cur = fxCatOf(vfs.fxTab);
        const cats = FX_CLUSTERS.map(function (c, ci) {
            if (!fxCatVisible(ci)) return '';
            const icon = FX_TAB_ICONS[FX_CAT_ICON[c[0]]] || '';
            return '<button type="button" data-fx-cat="' + ci + '" title="' + c[0] + '" aria-label="' + c[0] + '" class="' + (ci === cur ? 'on' : '') + '" style="--cl:' + FX_CAT_COLOR[ci] + '">' + icon + '<span>' + c[0] + '</span></button>';
        }).join('');
        const subs = FX_CLUSTERS[cur][1].filter(fxTabVisible).map(function (id) {
            const t = FX_TABS.filter(function (x) { return x[0] === id; })[0];
            return '<button type="button" data-fx-tab="' + t[0] + '" title="' + t[1] + '" aria-label="' + t[1] + '" class="' + (vfs.fxTab === t[0] ? 'on' : '') + '">' + (FX_TAB_ICONS[t[0]] || '') + '<span>' + t[1] + '</span></button>';
        }).join('');
        return '<div class="vf-fx-tabs vf-fx-nav" data-fx-cat-active="' + cur + '"><div class="vf-fx-cats">' + cats + '</div><div class="vf-fx-subs">' + subs + '</div></div>';
    }
    // BEZEL block of the FACTIONS tab: every row is one switch of window.vfBezelVis (index.html head), declared as data.
    // inv = shown as ON while the stored flag is off (the dark-tone filter).
    const BEZEL_VIS = [
        ['BEZEL', [['show', 'SHOW BEZEL']]],
        ['STAGE', [['stage', 'STAGE BG']]],
        ['BEZEL BACKGROUND', [['solid', 'SOLID PIXELS (NO HALF-ALPHA)'], ['back', 'PLATES + FILL'], ['art', 'ART BG'], ['fx', 'FACTION FX'], ['dark', 'ART DARK TONES', true]]],
        ['BEZEL PARTS', [['tools', 'TOOL TRAY'], ['pilot', 'PILOT SCREENS'], ['cables', 'CABLES'], ['light', 'LIGHT FLASH'], ['crest', 'CREST']]],
        ['MONITOR', [['mshadow', 'FRAME SHADOW'], ['mglass', 'GLASS GLARE'], ['mtop', 'TOP LIGHT (HEAVY FX)'], ['mscreen', 'SCREEN LIGHT'], ['mglow', 'FACTION GLOW']]]
    ];
    // Rim geometry is controlled by the bezel editor's OUTER / CUT / INNER handles.
    const EDGE_CUT = [['cut', 'EDGE CUT', 0, 100, 5, '%'], ['lip', 'INNER LINE', 0, 4, 1, 'PX'],
        ['shadow', 'SHADOW STRENGTH', 0, 200, 5, '%'], ['glare', 'GLARE STRENGTH', 0, 200, 5, '%']];
    function edgeCutHtml() {
        const L = window.vfBezelLight;
        if (!L) return '';
        return '<div class="vf-fx-title">BEZEL EDGE</div>' + EDGE_CUT.map(function (r) {
            return fxSlider(r[1], 'bl:' + r[0], r[2], r[3], r[4], L.get(r[0]), r[5]);
        }).join('');
    }
    function bezelVisHtml() {
        const V = window.vfBezelVis;
        if (!V) return '';
        let h = '';
        BEZEL_VIS.forEach(function (grp) {
            if (grp[0] !== 'STAGE') h += '<div class="vf-fx-title">' + grp[0] + '</div>';
            grp[1].forEach(function (r) {
                const on = r[2] ? !V.get(r[0]) : V.get(r[0]);
                h += '<div class="vf-fx-row"><span>' + r[1] + '</span>' + fxSeg([[r[0] + ':OFF', 'OFF'], [r[0] + ':ON', 'ON']], r[0] + ':' + (on ? 'ON' : 'OFF'), 'bz-vis') + '</div>';
            });
            if (grp[0] === 'BEZEL') {
                h += '<div class="vf-fx-row"><span>ART / PARTS</span><span class="vf-fx-seg"><button type="button" data-bz-reset="1">RESET TO NORMAL</button></span></div>' +
                    '<div class="vf-fx-row"><span>FIND BG</span><span class="vf-fx-seg"><button type="button" data-bz-pick="1">PICK ELEMENT</button></span></div>';
            }
        });
        return h + edgeCutHtml();
    }
    function fillFxPlate() {
        const ui = getUi();
        const plate = buildFxPlate();
        // AUDIO only needs volumeControlsManager; other tabs need appearance.
        if (!ui && vfs.fxTab !== 'audio') return;
        vfs._fxFilling = true;
        try {
        vfs.fxScrollLock = true;
        const devOn = fxDevModeOn();
        if (vfs.fxTab === 'music') vfs.fxTab = 'audio'; // stale saved tab → AUDIO
        fxClampTab(); // saved tab in a dev-only category while dev mode is off
        // Whole remote (head, rows, sliders, buttons) takes the colour of the active category.
        if (plate) plate.setAttribute('data-fx-cat', String(fxCatOf(vfs.fxTab)));
        let h = '<div class="vf-fx-head"><span>' + (FX_TABS.filter(function (t) { return t[0] === vfs.fxTab; })[0] || ['', ''])[1] + '</span><button type="button" data-fx-close aria-label="Close">X</button></div>' +
            fxNavHtml();
        const wantEditor = fxWantMusicEditor();
        const wantSplit = wantEditor && fxWantAudioMusicSplit();
        vfs.fxAudioWide = wantSplit;
        h += '<div class="vf-fx-body' + (wantEditor ? ' is-audio-split' + (wantSplit ? '' : ' is-audio-stack') : '') + '">';
        if (vfs.fxTab === 'fx') {
            h += '<div class="vf-fx-row"><span>AREA</span>' + fxStepper([['SCREEN', 'INSIDE'], ['FRAME', 'OUTSIDE'], ['ALL', 'BOTH']], ui.fxArea, 'fx-area') + '</div>';
            if (perf.heavy === 'OFF' || document.documentElement.hasAttribute('data-vf-performance')) {
                h += '<div class="vf-fx-row"><span>HEAVY FX (BLOOM · CHROMA · CRT · WARP)</span>' + fxSeg([['ON', 'ON'], ['OFF', 'OFF']], perf.heavy, 'pf-heavy') + '</div>';
            }
            function fxR(list) { list.forEach(function (r) { h += fxSlider(r[1], 'fx:' + r[0], 0, 100, r[0] === 'flicker' ? 1 : 5, ui.getFxPercent(r[0]), '%'); }); }
            h += '<div class="vf-fx-title">SCANLINES</div>';
            fxR([['scanlines', 'LINES']]);
            h += fxSlider('SIZE', 'fx:scanSize', 25, 400, 5, ui.getFxPercent('scanSize'), '%');
            h += fxSlider('SPEED', 'fx:scanSpeed', 0, 300, 5, ui.getFxPercent('scanSpeed'), '%');
            h += fxSlider('WARP', 'fx:scanWarp', 0, 100, 5, ui.getFxPercent('scanWarp'), '%');
            h += fxSlider('FX SCALE', 'fx:fxScale', 25, 400, 5, ui.getFxPercent('fxScale'), '%');
            h += '<div class="vf-fx-title">BLOOM</div>';
            fxR([['bloom', 'BLOOM'], ['bloomSpread', 'B. SPREAD'], ['bloomThreshold', 'B. CUTOFF'], ['hdr', 'HDR']]);
            h += '<div class="vf-fx-title">SCREEN</div>';
            if (window.vfBezelVis) h += '<div class="vf-fx-row"><span>GLASS REFLECTION</span>' + fxSeg([['mglass:OFF', 'OFF'], ['mglass:ON', 'ON']], 'mglass:' + (window.vfBezelVis.get('mglass') ? 'ON' : 'OFF'), 'bz-vis') + '</div>';
            fxR([['glow', 'GLOW'], ['crt', 'CRT'], ['chroma', 'CHROMA'], ['vignette', 'VIGNETTE'], ['noise', 'NOISE'], ['flicker', 'FLICKER']]);
            h += '<div class="vf-fx-row"><span>SEL. PULSE</span>' + fxSeg([['OFF', 'OFF'], ['ON', 'ON']], ui.arcade, 'fx-arcade') + '</div>';
            if (window.vfBezelLight) {
                if ((document.getElementById('vf-bezel') || {}).dataset?.faction === 'voidborn') {
                    h += '<div class="vf-fx-title">VOIDBORN MOTION</div>';
                    h += fxSlider('BEZEL VINES', 'fx:vineMotion', 0, 300, 10, ui.getFxPercent('vineMotion'), '%');
                }
                h += '<div class="vf-fx-title">BEZEL SURFACE</div>';
                [['depth', 'NORMAL DEPTH', 0, 400], ['relief', 'ART RELIEF', 0, 200]].forEach(function (r) {
                    h += fxSlider(r[1], 'bl:' + r[0], r[2], r[3], 5, window.vfBezelLight.get(r[0]), '%');
                });
                h += '<div class="vf-fx-title">FLASHES</div>';
                if (window.vfBezelVis && !window.vfBezelVis.get('light')) h += '<div class="vf-fx-row"><span>LIGHT FLASH IS OFF IN FACTIONS</span></div>';
                [['strength', 'FLASH POWER', 0, 300], ['range', 'FLASH REACH', 25, 250], ['duration', 'FLASH TIME', 25, 400], ['explosion', 'EXPLOSIONS', 0, 300], ['shot', 'SHOTS', 0, 300], ['hit', 'HITS', 0, 300]].forEach(function (r) {
                    h += fxSlider(r[1], 'bl:' + r[0], r[2], r[3], 5, window.vfBezelLight.get(r[0]), '%');
                });
                h += '<div class="vf-fx-title">INDIRECT LIGHT · BLOOM</div>';
                if (ui.fxLevel('bloom') <= 0) h += '<div class="vf-fx-row"><span>TURN ON BLOOM ABOVE TO SEE INDIRECT LIGHT</span></div>';
                [['bloomStrength', 'INDIRECT STRENGTH', 0, 300], ['bloomRange', 'INDIRECT REACH', 10, 300]].forEach(function (r) {
                    h += fxSlider(r[1], 'bl:' + r[0], r[2], r[3], 5, window.vfBezelLight.get(r[0]), '%');
                });
                if (fxDevModeOn()) h += '<div class="vf-fx-row"><span>NORMAL MAP</span>' + fxSeg([['OFF', 'OFF'], ['ON', 'ON']], window.vfBezelLight.normals ? 'ON' : 'OFF', 'bl-normals') + '</div>';
            }
        } else if (vfs.fxTab === 'look') {
            const look = (typeof colorPaletteSystem !== 'undefined' && colorPaletteSystem.getGlobalLook) ? colorPaletteSystem.getGlobalLook() : { brightness: 50, contrast: 68, saturation: 100 };
            const secondBase = (typeof colorPaletteSystem !== 'undefined' && colorPaletteSystem.getSecondBaseColor) ? colorPaletteSystem.getSecondBaseColor() : '#FFFFFF';
            h += '<div class="vf-fx-title">LOOK</div>' +
                '<div class="vf-fx-row"><span>2ND BASE</span><span class="vf-fx-swatch" style="display:inline-block;width:16px;height:16px;border:1px solid #fff4;vertical-align:middle;background:' + secondBase + '"></span>' + fxSeg([['prev', '‹'], ['next', '›']], '', 'lk-base') + '</div>' +
                fxSlider('BRIGHTNESS', 'lk:brightness', 0, 200, 5, Math.round(look.brightness), '%') +
                fxSlider('CONTRAST', 'lk:contrast', 0, 200, 5, Math.round(look.contrast), '%') +
                fxSlider('SATURATION', 'lk:saturation', 0, 200, 5, Math.round(look.saturation), '%') +
                '<div class="vf-fx-row"><span>GRAYSCALE</span>' + fxSeg([['OFF', 'OFF'], ['ON', 'ON']], Math.round(look.saturation) === 0 ? 'ON' : 'OFF', 'lk-gray') + '</div>' +
                '<div class="vf-fx-title">FRAME CHROME</div>' +
                '<div class="vf-fx-row"><span>LINE WEIGHT</span>' + fxSeg(ui.getBorderWeightOptions().map(function (v) { return [v, v]; }), ui.borderWeight, 'lk-border') + '</div>' +
                '<div class="vf-fx-row"><span>INDICATOR</span>' + fxSeg(ui.getIndicatorWeightOptions().map(function (v) { return [v, v]; }), ui.indicatorWeight, 'lk-indicator') + '</div>';
        } else if (vfs.fxTab === 'voxel') {
            h += '<div class="vf-fx-title">SHIPS</div>' +
                '<div class="vf-fx-row"><span>SHIP RENDER</span>' + fxSeg(ui.getShipRenderStyleOptions().map(function (v) { return [v, v]; }), ui.shipRenderStyle, 'vx-ship') + '</div>' +
                '<div class="vf-fx-title">GUI</div>' +
                '<div class="vf-fx-row"><span>GUI VOXEL</span>' + fxSeg([['OFF', 'OFF'], ['ON', 'ON']], ui.guiVoxel, 'vx-gui') + '</div>';
            h += '<div class="vf-fx-title">GUI PARTS</div><div class="vf-fx-grid">';
            [['gvCorners', 'CORNERS'], ['gvText', 'TEXT'], ['gvImages', 'IMAGES'], ['gvSvg', 'SVG']].forEach(function (p) {
                const on = ui.getFxValue(p[0]) === 'ON';
                h += '<button type="button" class="vf-fx-key' + (on ? ' on' : '') + '" data-vx-gv="' + p[0] + ':' + (on ? 'OFF' : 'ON') + '">' + p[1] + '</button>';
            });
            h += '</div>';
        } else if (vfs.fxTab === 'voxelpixel') {
            h += '<div class="vf-fx-title">VOXEL &amp; PIXEL SIZE</div>' +
                fxOptSlider('PIXEL SIZE', 'pxsize', ui.getFxOptions('pixelSize'), ui.getFxValue('pixelSize')) +
                '<div class="vf-fx-title">FRAME OUTSIDE THE SCREEN</div>' +
                fxOptSlider('FRAME PIXEL', 'framepx', ui.getFxOptions('framePx'), ui.getFxValue('framePx')) +
                fxOptSlider('FRAME ROUND', 'framerad', ui.getFxOptions('frameRound'), ui.getFxValue('frameRound'));
        } else if (vfs.fxTab === 'perf') {
            const mq = function (q) { return !!(window.matchMedia && window.matchMedia(q).matches); };
            const backdropOk = !!(window.CSS && CSS.supports && CSS.supports('backdrop-filter', 'blur(1px)'));
            const lo = perf.sway === 'OFF' && perf.anim === 'OFF' && perf.map === 'LOW';
            const hi = perf.heavy === 'ON' && perf.anim === 'ON' && perf.map === 'HIGH';
            const curPreset = lo ? 'LOW' : (hi ? 'HIGH' : (perf.heavy === 'OFF' && perf.anim === 'ON' && perf.sway !== 'OFF' && perf.map === 'BALANCED' ? 'BALANCED' : ''));
            const stat = function (label, attr, cls) { return '<div class="vf-perf-stat"><span>' + label + '</span><output' + (cls ? ' class="' + cls + '"' : '') + ' data-pf-' + attr + '>--</output></div>'; };
            const tog = function (label, seg, hint) { return '<div class="vf-perf-opt"><span>' + label + (hint ? '<em>' + hint + '</em>' : '') + '</span>' + seg + '</div>'; };
            h += '<div class="vf-perf">' +
                '<div class="vf-fx-title">PRESET</div>' +
                '<div class="vf-perf-presets">' + fxSeg([['LOW', 'LOW'], ['BALANCED', 'BALANCED'], ['HIGH', 'HIGH']], curPreset, 'pf-preset') + '</div>' +
                '<div class="vf-perf-note">Sets effects, animation and map quality together. Fine-tune below.</div>' +
                '<div class="vf-fx-title">LIVE</div>' +
                '<div class="vf-perf-grid">' +
                stat('FPS', 'fps', 'vf-fx-fps') + stat('FRAME', 'framems', 'vf-fx-fps') + stat('LOOP', 'loop') + stat('SCALE', 'scale') +
                stat('PLAYFIELD', 'backing') + stat('BACKING PX', 'px') + stat('GLOBAL PX', 'gp') + stat('MAP FILTER', 'mapfilter') +
                stat('JS HEAP', 'heap') + stat('ENTITIES', 'entities') + '</div>' +
                '<div class="vf-fx-title">MAP</div>' +
                tog('MAP QUALITY', fxSeg([['LOW', 'LOW'], ['BALANCED', 'BAL'], ['HIGH', 'HIGH']], perf.map, 'pf-map'), 'LOW: no spin · BAL: selected spins · HIGH: all spin, finest art') +
                '<div class="vf-fx-title">EFFECTS</div>' +
                tog('SWAY', fxSeg([['AUTO', 'AUTO'], ['ON', 'ON'], ['OFF', 'OFF']], perf.sway, 'pf-sway')) +
                tog('CHROMA / BLOOM / CRT', fxSeg([['ON', 'ON'], ['OFF', 'OFF']], perf.heavy, 'pf-heavy')) +
                tog('ANIMATIONS', fxSeg([['ON', 'ON'], ['AUTO', 'AUTO']], window.vfMotion ? window.vfMotion.mode : 'ON', 'pf-motion'), 'ON: always animate · AUTO: follow the OS reduce motion setting (reloads)') +
                tog('FX ANIMATION', fxSeg([['ON', 'ON'], ['OFF', 'OFF']], perf.anim, 'pf-anim')) +
                tog('FRAME PIXEL', fxSeg([['OFF', 'OFF'], ['ON', 'ON']], ui.framePx === 'OFF' ? 'OFF' : 'ON', 'pf-framepx')) +
                '<div class="vf-fx-title">SYSTEM</div>' +
                '<div class="vf-perf-grid vf-perf-grid-1">' +
                '<div class="vf-perf-stat"><span>OS REDUCE MOTION</span><output>' + (mq('(prefers-reduced-motion: reduce)') ? 'YES' : 'NO') + '</output></div>' +
                '<div class="vf-perf-stat"><span>BACKDROP FILTER</span><output>' + (backdropOk ? 'SUPPORTED' : 'MISSING') + '</output></div></div>' +
                '<div class="vf-fx-row"><button type="button" class="vf-fx-reset" data-debug-action="perf">LOG / COPY PERF</button></div>' +
                '<div class="vf-fx-row"><button type="button" class="vf-fx-reset" data-debug-action="anim">ANIMATION DEBUG</button></div></div>';
            startPerfFps();
        } else if (vfs.fxTab === 'debug') {
            const storage = (() => {
                try { return Math.round(JSON.stringify(localStorage).length / 1024) + ' KB'; } catch (e) { return 'BLOCKED'; }
            })();
            const resources = performance.getEntriesByType('resource').filter((r) => r.name && /\.(?:js|css)(?:\?|$)/i.test(r.name));
            const loadedMs = (r) => Math.max(0, r.responseEnd - r.startTime);
            const areaOf = (r) => {
                if (/\/__bundle\//.test(r.name)) return 'BUNDLES';
                const m = new URL(r.name, location.href).pathname.match(/\/(core|game|graphics|ui|levels|abilities)(?:\/|$)/);
                return m ? m[1].toUpperCase() : 'OTHER';
            };
            const areas = {};
            resources.forEach((r) => {
                const key = areaOf(r);
                areas[key] = areas[key] || { count: 0, ms: 0, bytes: 0 };
                const bn = /\/__bundle\/b(\d+)-/.exec(r.name);   // a bundle stands for N script files
                areas[key].count += bn ? Number(bn[1]) : 1;
                areas[key].ms += loadedMs(r);
                areas[key].bytes += r.transferSize || 0;
            });
            const areaRows = Object.keys(areas).sort().map((key) => {
                const a = areas[key];
                return '<div class="vf-fx-row"><span>' + key + ' · ' + a.count + ' FILES</span><output>' +
                    a.ms.toFixed(0) + ' MS · ' + Math.round(a.bytes / 1024) + ' KB</output></div>';
            }).join('');
            const heavy = resources.slice().sort((a, b) => loadedMs(b) - loadedMs(a)).slice(0, 5).map((r) => {
                const name = new URL(r.name, location.href).pathname.split('/').pop();
                return '<div class="vf-debug-script"><span title="' + r.name + '">' + name + '</span><output>' +
                    loadedMs(r).toFixed(0) + ' MS · ' + Math.round((r.transferSize || 0) / 1024) + ' KB</output></div>';
            }).join('');
            h += '<div class="vf-fx-title">LIVE PERFORMANCE</div>' +
                '<div class="vf-fx-row"><span>FPS</span><output class="vf-fx-fps" data-debug-fps>--</output></div>' +
                '<div class="vf-fx-row"><span>FRAME</span><output class="vf-fx-fps" data-debug-framems>--</output></div>' +
                '<div class="vf-fx-row"><span>LOOP</span><output data-debug-loop>--</output></div>' +
                '<div class="vf-fx-row"><span>PLAYFIELD</span><output data-debug-backing>--</output></div>' +
                '<div class="vf-fx-row"><span>SCALE</span><output data-debug-scale>--</output></div>' +
                '<div class="vf-fx-row"><span>BACKING PX</span><output data-debug-px>--</output></div>' +
                '<div class="vf-fx-row"><span>GLOBAL PIXEL</span><output data-debug-gp>--</output></div>' +
                '<div class="vf-fx-row"><span>JS HEAP</span><output data-debug-heap>--</output></div>' +
                '<div class="vf-fx-row"><span>ENTITIES</span><output data-debug-entities>--</output></div>' +
                '<div class="vf-fx-row"><span>MAP PX FILTER</span><output data-debug-mapfilter>--</output></div>' +
                '<div class="vf-fx-row"><span>TAB HIDDEN</span><output data-debug-hidden>--</output></div>' +
                '<div class="vf-fx-title">MACHINE</div>' +
                '<div class="vf-fx-row"><span>VIEWPORT</span><output>' + innerWidth + ' × ' + innerHeight + '</output></div>' +
                '<div class="vf-fx-row"><span>DEVICE PIXEL RATIO</span><output data-debug-dpr>' + (window.devicePixelRatio || 1) + '</output></div>' +
                '<div class="vf-fx-row"><span>CPU CORES</span><output data-debug-cores>--</output></div>' +
                '<div class="vf-fx-row"><span>DEVICE MEMORY</span><output data-debug-devmem>--</output></div>' +
                '<div class="vf-fx-row"><span>PERF HEAVY</span><output data-debug-heavy>--</output></div>' +
                '<div class="vf-fx-row"><span>PERF ANIM</span><output data-debug-anim>--</output></div>' +
                '<div class="vf-fx-row"><span>PERF SWAY</span><output data-debug-sway>--</output></div>' +
                '<div class="vf-fx-row"><span>LOCAL STORAGE</span><output>' + storage + '</output></div>' +
                '<div class="vf-fx-title">LOADING BY AREA</div>' + (areaRows || '<div class="vf-fx-row"><output>NO RESOURCE DATA</output></div>') +
                '<div class="vf-fx-title">SLOWEST SCRIPTS</div>' + (heavy || '<div class="vf-fx-row"><output>NO SCRIPT DATA</output></div>') +
                '<div class="vf-fx-title">ACTIONS</div>' +
                '<div class="vf-fx-row"><button type="button" class="vf-fx-reset" data-debug-action="perf">LOG / COPY PERF</button></div>' +
                '<div class="vf-fx-row"><button type="button" class="vf-fx-reset" data-debug-action="reload">RELOAD GAME</button></div>' +
                '<div class="vf-fx-row"><button type="button" class="vf-fx-reset" data-debug-action="clear">CLEAR LOCAL SETTINGS</button></div>' +
                '<div class="vf-fx-row"><button type="button" class="vf-fx-reset" data-debug-action="console">LOG DEBUG INFO</button></div>' +
                '<div class="vf-fx-row"><button type="button" class="vf-fx-reset" data-debug-action="anim">ANIMATION DEBUG</button></div>';
            startDebugFps();
        } else if (vfs.fxTab === 'frame') {
            const frame = document.getElementById('vf-bezel');
            const cur = vfs.editFaction || (frame && frame.getAttribute('data-faction')) || 'terran';
            const st = vfs.frameStyles[cur] || {};
            const cs = frame ? getComputedStyle(frame) : null;
            h += '<div class="vf-fx-facs">' + FACTIONS.map(function (f) {
                    let col = '';
                    try { if (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionColor) col = ' style="--faction-color:' + factionShipStyles.getFactionColor(f) + '"'; } catch (e) { /* default */ }
                    return '<button type="button" class="vf-fx-fac' + (cur === f ? ' on' : '') + '" data-faction="' + f + '" data-fx-fac="' + f + '"' + col + '>' + f.toUpperCase() + '</button>';
                }).join('') + '</div>' +
                bezelVisHtml() +
                '<div class="vf-fx-title vf-fx-title-row"><span>FRAME COLORS</span><button type="button" class="vf-fx-reset" data-fr-colors-reset="' + cur + '">RESET</button></div>' +
                (function () {
                    const defs = frameDefaults(cur);
                    return [['hull', 'HULL'], ['lit', 'LIT'], ['dark', 'DARK']].map(function (c) {
                        const adj = (st.adj && st.adj[c[0]]) || { h: hexToHsl(defs[c[0]])[0], s: 100, l: 0 };
                        const v = st[c[0]] || defs[c[0]];
                        const near = function (steps, x) { return steps.reduce(function (bi, y, i) { return Math.abs(y - x) < Math.abs(steps[bi] - x) ? i : bi; }, 0); };
                        const row = function (part, tag, min, max, val) {
                            return '<span class="hs-fd-slider-tag">' + tag + '</span><input type="range" class="hs-fd-adj hs-fd-adj-' + part + '" min="' + min + '" max="' + max +
                                '" step="1" value="' + val + '" data-frc="' + c[0] + ':' + part + '" aria-label="' + c[1] + ' ' + tag + '">';
                        };
                        return '<div class="vf-fr-color" data-frc-block="' + c[0] + '"><div class="hs-fd-color-row"><i class="hs-fd-color-chip" style="background:' + v + '"></i>' +
                            '<span class="hs-fd-color-label">' + c[1] + '</span><em>' + v.toUpperCase() + '</em></div><div class="vf-fr-sliders">' +
                            row('h', 'HUE', 0, 359, adj.h) + row('s', 'SAT', 0, 4, near(FR_SAT, adj.s)) + row('l', 'LIGHT', 0, 4, near(FR_LIGHT, adj.l)) + '</div></div>';
                    }).join('');
                })() +
                fleetColorsHtml(cur) +
                '<div class="vf-fx-row"><button type="button" class="vf-fx-reset" data-fr-reset="' + cur + '">RESET ' + cur.toUpperCase() + '</button></div>';
        } else if (vfs.fxTab === 'text') {
            h += '<div class="vf-fx-title">MAIN FONT</div><div class="vf-fx-row"><span>FAMILY</span>' +
                fxStepper(ui.getFontOptions().map(function (v) { return ['main:' + v, v]; }), 'main:' + ui.font, 'tx') + '</div>';
            // 3 sizes: LG (titles) / MD (values) / SM (labels) + in-game scale %
            [['h1', 'LG · TITLES'], ['h2', 'MD · VALUES'], ['small', 'SM · LABELS'], ['game', 'IN-GAME (HUD) · SIZE %']].forEach(function (t) {
                const famKey = t[0] === 'h2' ? 'h2' : t[0];
                h += '<div class="vf-fx-card"><div class="vf-fx-title">' + t[1] + '</div>' +
                    fxOptSlider('SIZE', 'fsize:' + t[0], ui.getFontSizeOptions(t[0]), ui.fontSizes[t[0]]) +
                    (t[0] === 'game' ? '' : '<div class="vf-fx-row"><span>FONT</span>' + fxStepper(ui.getFontFamilyOptions().map(function (v) { return ['fam:' + famKey + ':' + v, v]; }), 'fam:' + famKey + ':' + ui.fontFamilies[famKey], 'tx') + '</div>') +
                    '</div>';
            });
            h += '<div class="vf-fx-title">PREVIEW</div><div class="vf-fx-preview"><div class="type-lg">LG TITLE</div><div class="type-md">MD VALUES 100</div><div class="type-sm">SM LABELS</div></div>';
        } else if (vfs.fxTab === 'difficulty') {
            const dm = typeof difficultyConfigManager !== 'undefined' ? difficultyConfigManager : null;
            if (!dm) { h += '<div class="vf-fx-row"><output>DIFFICULTY NOT LOADED</output></div>'; }
            else {
                const prof = dm.getProfile();
                h += '<div class="vf-fx-title">PRESET</div><div class="vf-fx-row">' +
                    fxSeg([['easy', 'EASY'], ['normal', 'NORMAL'], ['hard', 'HARD']], dm.current, 'df-preset') + '</div>';
                h += '<div class="vf-fx-title">SPEED</div>' +
                    fxSlider('PLAYER SHIP', 'df:playerSpeedMul', 0.2, 3, 0.05, Math.round((prof.playerSpeedMul || 1) * 100) / 100, '×') +
                    fxSlider('PLAYER SHOTS', 'ss:player', 20, 300, 5, ui.getShotSpeedPct('player'), '%') +
                    fxSlider('ENEMY SHIPS', 'df:enemySpeedMul', 0.2, 3, 0.05, Math.round((prof.enemySpeedMul == null ? 1 : prof.enemySpeedMul) * 100) / 100, '×') +
                    fxSlider('ENEMY SHOTS', 'ss:enemy', 20, 300, 5, ui.getShotSpeedPct('enemy'), '%') +
                    fxSlider('BOSS SHOTS', 'ss:boss', 20, 300, 5, ui.getShotSpeedPct('boss'), '%');
                [['GLOBAL', [['enemyDamageMul', 'ENEMY DMG'], ['playerDamageMul', 'PLAYER DMG'], ['enemyHealthMul', 'ENEMY HP'], ['enemyCountMul', 'ENEMY COUNT'], ['evasionMul', 'EVASION'], ['predictionMul', 'AIMING'], ['obstacleSpawnMul', 'OBSTACLES']]],
                    ['CHAMPION', [['championDamageMul', 'DAMAGE'], ['championHealthMul', 'HEALTH'], ['championSpeedMul', 'SPEED'], ['championEvasionMul', 'EVASION']]],
                    ['SIDE ENEMIES', [['sideDamageMul', 'DAMAGE'], ['sideHealthMul', 'HEALTH'], ['sideSpeedMul', 'SPEED'], ['sideCountMul', 'COUNT']]],
                    ['BOSS', [['bossDamageMul', 'DAMAGE'], ['bossHealthMul', 'HEALTH'], ['bossSpeedMul', 'SPEED'], ['bossAttackRateMul', 'ATTACK RATE']]]].forEach(function (g) {
                    h += '<div class="vf-fx-title">' + g[0] + '</div>';
                    g[1].forEach(function (r) {
                        const v = Math.round((prof[r[0]] == null ? 1 : prof[r[0]]) * 100) / 100;
                        h += fxSlider(r[1], 'df:' + r[0], 0.2, 3, 0.05, v, '×');
                    });
                });
                h += '<div class="vf-fx-title">LIMITS</div>' + fxSlider('MAX ACTIVE', 'df:enemyMaxActive', 1, 10, 1, prof.enemyMaxActive == null ? 3 : prof.enemyMaxActive, '');
                h += '<div class="vf-fx-row"><button type="button" class="vf-fx-reset" data-df-reset="1">RESET ' + dm.current.toUpperCase() + '</button></div>';
            }
        } else if (vfs.fxTab === 'sizes') {
            h += '<div class="vf-fx-title">SHIPS (PX)</div>' + fxSlider('PLAYER', 'sz:player:player', 6, 60, 1, Math.round(ui.getSizePx('player')), 'px');
            ['scout', 'assault', 'heavy', 'elite', 'capital'].forEach(function (c) {
                h += fxSlider(c.toUpperCase(), 'sz:enemy:' + c, 12, 200, 1, Math.round(ui.getSizePx('enemy', c)), 'px');
            });
            h += '<div class="vf-fx-title">BOSS / SIDE CRAFT (% OF CLASS SIZE)</div>' +
                fxSlider('BOSS', 'sp:boss', 30, 150, 5, ui.getSizePct('boss'), '%') +
                fxSlider('SIDE CRAFT', 'sp:side', 30, 150, 5, ui.getSizePct('side'), '%');
            h += '<div class="vf-fx-title">SHOTS (PX)</div>';
            ['player', 'enemy', 'boss'].forEach(function (c) {
                h += fxSlider(c.toUpperCase(), 'sz:shot:' + c, 1, 40, 1, Math.round(ui.getSizePx('shot', c)), 'px');
            });
            h += '<div class="vf-fx-row"><button type="button" class="vf-fx-reset" data-sz-reset="1">RESET TO DEFAULT</button><button type="button" class="vf-fx-reset" data-sz-copy="1">COPY SIZES (JSON)</button></div>';
        } else if (vfs.fxTab === 'audio') {
            const vol = (typeof volumeControlsManager !== 'undefined') ? volumeControlsManager : null;
            const sm = (typeof soundManager !== 'undefined') ? soundManager : null;
            const settings = (typeof game !== 'undefined' && game && game.settingsManager) ? game.settingsManager.settings
                : (typeof settingsManager !== 'undefined' && settingsManager ? settingsManager.settings : null);
            const masterPct = vol ? Math.round(vol.getMasterVolume() * 100) : 10;
            const soundPct = vol ? Math.round(vol.getSoundVolume() * 100) : 50;
            const musicPct = vol ? Math.round(vol.getMusicVolume() * 100) : 65;
            const musicBpm = vol && vol.getMusicBpm
                ? Math.round(vol.getMusicBpm())
                : (vol && vol.getMusicSpeed ? Math.round(vol.getMusicSpeed() * 132) : 132);
            const jungleAmt = vol && vol.getJungleAmount ? Number(vol.getJungleAmount()) : 0;
            const junglePct = Math.round(Math.max(0, Math.min(1, Math.abs(jungleAmt) || 0)) * 100);
            const jungleLabel = junglePct === 0 ? 'OFF' : junglePct + '%';
            const themeMax = (typeof VFTrackerThemes !== 'undefined' && VFTrackerThemes.count)
                ? VFTrackerThemes.count() - 1
                : 6;
            const themeIdx = vol && vol.getMusicTheme != null
                ? Math.max(0, Math.min(themeMax, Math.round(vol.getMusicTheme())))
                : 0;
            const voiceOf = function (i) {
                return vol && vol.getChannelVoice ? vol.getChannelVoice(i) : 'default';
            };
            const chVolOf = function (i) {
                const v = vol && vol.getChannelVolume ? vol.getChannelVolume(i) : 1;
                return Math.round(Math.max(0, Math.min(3, Number(v) || 1)) * 100);
            };
            const xfade = (typeof vfTrackerManager !== 'undefined' && vfTrackerManager.crossfadeSeconds != null)
                ? Math.round(Number(vfTrackerManager.crossfadeSeconds) * 100) / 100
                : 1.4;
            const soundOn = settings ? !!settings.soundEnabled : (sm ? !!sm.getSoundEnabled() : true);
            const musicOn = settings ? !!settings.musicEnabled : (sm ? !!sm.getMusicEnabled() : true);
            const audioHtml = fxAudioSection('volume', 'VOLUME',
                fxSlider('MASTER', 'au:master', 0, 100, 1, masterPct, '%') +
                fxSlider('SOUNDS', 'au:sound', 0, 100, 1, soundPct, '%') +
                fxSlider('MUSIC', 'au:music', 0, 100, 1, musicPct, '%')) +
                fxAudioSection('voices', 'MUSIC VOICES',
                fxVoiceSelect('BASS', 0, voiceOf(0), chVolOf(0)) +
                fxVoiceSelect('LEAD', 1, voiceOf(1), chVolOf(1)) +
                fxVoiceSelect('ARP', 2, voiceOf(2), chVolOf(2)) +
                fxVoiceSelect('DRUMS', 3, voiceOf(3), chVolOf(3))) +
                fxAudioSection('playback', 'MUSIC PLAYBACK',
                fxSlider('MUSIC BPM', 'au:bpm', 60, 300, 1, musicBpm, '',
                    (vol && vol.formatMusicSpeed)
                        ? vol.formatMusicSpeed(musicBpm)
                        : (Math.round(musicBpm) + ' BPM'),
                    (vol && vol.getPreferredMusicBpm)
                        ? vol.getPreferredMusicBpm(themeIdx)
                        : ((typeof VFTrackerThemes !== 'undefined' && VFTrackerThemes.preferredBpmOf)
                            ? VFTrackerThemes.preferredBpmOf(themeIdx) : 132)) +
                fxStyleSelect(themeIdx, junglePct, jungleLabel) +
                fxSlider('CROSSFADE', 'au:xfade', 0.2, 3, 0.05, xfade, 's')) +
                fxAudioSection('toggles', 'TOGGLES',
                '<div class="vf-fx-row"><span>SOUND FX</span>' + fxSeg([['OFF', 'OFF'], ['ON', 'ON']], soundOn ? 'ON' : 'OFF', 'au-sound') + '</div>' +
                '<div class="vf-fx-row"><span>MUSIC</span>' + fxSeg([['OFF', 'OFF'], ['ON', 'ON']], musicOn ? 'ON' : 'OFF', 'au-music') + '</div>' +
                '<div class="vf-fx-row"><button type="button" class="vf-fx-reset" data-au-reset="1">RESET AUDIO</button></div>');
            if (wantEditor) {
                let paneCollapsed = false;
                try { paneCollapsed = localStorage.getItem('vf_fx_audio_settings_collapsed') === '1'; } catch (err) { /* ignore */ }
                vfs._fxAudioSettingsCollapsed = paneCollapsed;
                h += '<div class="vf-fx-audio-split' + (paneCollapsed ? ' is-settings-collapsed' : '')
                    + (wantSplit ? '' : ' is-stacked') + '">'
                    + '<div class="vf-fx-audio-settings">' + audioHtml + '</div>'
                    + '<div class="vf-fx-audio-resize" role="button" tabindex="0" aria-expanded="' + (!paneCollapsed) + '"'
                    + ' title="' + (paneCollapsed
                        ? 'Click to show audio settings'
                        : (wantSplit ? 'Drag to resize · click to collapse' : 'Click to collapse settings')) + '"></div>'
                    + '<div class="vf-fx-music-host" id="vf-fx-music-editor"></div>'
                    + '</div>';
            } else {
                h += audioHtml;
            }
        } else if (vfs.fxTab === 'tools') {
            const soundCode = (typeof startupSound !== 'undefined' && startupSound.toCode) ? startupSound.toCode() : '';
            const menuUrl = (typeof youtubeSoundtrackManager !== 'undefined' && youtubeSoundtrackManager.getMenuUrl) ? (youtubeSoundtrackManager.getMenuUrl() || '') : '';
            const escHtml = function (s) {
                return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            };
            const soundCodeShow = escHtml(soundCode || '—');
            const menuUrlShow = escHtml(menuUrl || '—');
            h += '<div class="vf-fx-tools">' +
                '<section class="vf-fx-tools-sec">' +
                '<div class="vf-fx-title">AUDIO ASSETS</div>' +
                '<div class="vf-fx-tools-meta">' +
                '<div class="vf-fx-tools-readout"><span>SOUND CODE</span><output title="' + soundCodeShow + '">' + soundCodeShow + '</output></div>' +
                '<div class="vf-fx-tools-readout"><span>MENU SOUNDTRACK</span><output title="' + menuUrlShow + '">' + menuUrlShow + '</output></div>' +
                '</div>' +
                '<div class="vf-fx-tools-actions">' +
                '<button type="button" class="vf-fx-launch" data-tools-action="startupSound"><em>STARTUP SOUND</em><i aria-hidden="true">›</i></button>' +
                (fxDevModeOn() ? '<button type="button" class="vf-fx-launch" data-tools-action="soundtrackEditor"><em>SOUNDTRACK EDITOR</em><i aria-hidden="true">›</i></button>' : '') +
                '</div></section>' +
                '<section class="vf-fx-tools-sec">' +
                '<div class="vf-fx-title">EDITORS</div>' +
                '<div class="vf-fx-tools-actions">' +
                (fxDevModeOn() ? '<button type="button" class="vf-fx-launch" data-tools-action="bezelEditor"><em>BEZEL EDITOR</em><i aria-hidden="true">›</i></button>' : '') +
                (fxDevModeOn() ? '<button type="button" class="vf-fx-launch" data-tools-action="shotBehavior"><em>SHOT BEHAVIOR</em><i aria-hidden="true">›</i></button>' : '') +
                '<button type="button" class="vf-fx-launch" data-tools-action="factionCommand"><em>FACTION COMMAND</em><i aria-hidden="true">›</i></button>' +
                '<button type="button" class="vf-fx-launch" data-tools-action="assetGen"><em>ASSET GENERATOR</em><i aria-hidden="true">›</i></button>' +
                (fxDevModeOn() ? '<button type="button" class="vf-fx-launch" data-tools-action="transmissionEditor"><em>TRANSMISSION EDITOR</em><i aria-hidden="true">›</i></button>' : '') +
                (fxDevModeOn() ? '<button type="button" class="vf-fx-launch" data-tools-action="difficultyEditor"><em>COMBAT TUNING</em><i aria-hidden="true">›</i></button>' : '') +
                (fxDevModeOn() ? '<button type="button" class="vf-fx-launch" data-tools-action="themeEditor"><em>COLOR APPEARANCE</em><i aria-hidden="true">›</i></button>' : '') +
                '</div></section>' +
                (fxDevModeOn() ? '<section class="vf-fx-tools-sec">' +
                '<div class="vf-fx-title">CONTENT EDITORS</div>' +
                '<div class="vf-fx-tools-actions">' +
                '<button type="button" class="vf-fx-launch" data-tools-action="shipEditor"><em>SHIP EDITOR</em><i aria-hidden="true">›</i></button>' +
                '<button type="button" class="vf-fx-launch" data-tools-action="enemyEditor"><em>ENEMY EDITOR</em><i aria-hidden="true">›</i></button>' +
                '<button type="button" class="vf-fx-launch" data-tools-action="planetEditor"><em>PLANET EDITOR</em><i aria-hidden="true">›</i></button>' +
                '<button type="button" class="vf-fx-launch" data-tools-action="componentEditor"><em>COMPONENT EDITOR</em><i aria-hidden="true">›</i></button>' +
                '<button type="button" class="vf-fx-launch" data-tools-action="abilityEditor"><em>ABILITY EDITOR</em><i aria-hidden="true">›</i></button>' +
                '<button type="button" class="vf-fx-launch" data-tools-action="hudLayoutEditor"><em>HUD LAYOUT EDITOR</em><i aria-hidden="true">›</i></button>' +
                '<button type="button" class="vf-fx-launch" data-tools-action="deployZip"><em>GENERATE DEPLOY ZIP</em><i aria-hidden="true">›</i></button>' +
                '<button type="button" class="vf-fx-launch" data-tools-action="saveDevDefaults" data-ui-tip="WRITE ALL DEV SETTINGS INTO THE BUILD (SHIPPED IN THE DEPLOY ZIP)"><em>SAVE DEV DEFAULTS</em><i aria-hidden="true">›</i></button>' +
                '</div></section>' : '');
            if (fxDevModeOn()) {
                let ppBgv = 0, ppBga = 2;
                try {
                    const bv = parseInt(localStorage.getItem('vf_asset_gen_portrait_bgv_v1'), 10);
                    const ba = parseInt(localStorage.getItem('vf_asset_gen_portrait_bga_v1'), 10);
                    if (Number.isFinite(bv) && bv >= 0) ppBgv = bv % 32;
                    if (Number.isFinite(ba) && ba >= 0) ppBga = ba % 5;
                } catch (err) { /* ignore */ }
                if (typeof profileManager !== 'undefined' && profileManager.getActiveProfile) {
                    const p = profileManager.getActiveProfile();
                    if (p && p.portrait) {
                        if (p.portrait.bgv != null) ppBgv = ((p.portrait.bgv | 0) % 32 + 32) % 32;
                        if (p.portrait.bga != null) ppBga = ((p.portrait.bga | 0) % 5 + 5) % 5;
                    }
                }
                const bgaNames = (typeof heroPortrait !== 'undefined' && heroPortrait.NAMES && heroPortrait.NAMES.bga)
                    ? heroPortrait.NAMES.bga
                    : ['OFF', 'SLOW', 'NORMAL', 'FAST', 'TURBO'];
                h += '<section class="vf-fx-tools-sec">' +
                    '<div class="vf-fx-title">PILOT PORTRAIT</div>' +
                    '<div class="vf-fx-tools-sliders">' +
                    fxSlider('BACKDROP', 'pp:bgv', 0, 31, 1, ppBgv, '',
                        String(ppBgv + 1).padStart(2, '0') + ' / 32') +
                    fxSlider('ANIMATION', 'pp:bga', 0, 4, 1, ppBga, '',
                        bgaNames[ppBga] || String(ppBga)) +
                    '</div></section>';
            }
            h += '</div>';
        }
        h += '</div>';
        plate.innerHTML = h;
        const body = plate.querySelector('.vf-fx-body');
        restoreFxScroll();
        plate.insertAdjacentHTML('beforeend', '<div class="vf-fx-zoom" title="Scale"><input type="range" class="vf-fx-zoom-in" min="50" max="150" step="5" value="' + Math.round((vfs.fxZoom || 1) * 100) + '" aria-label="Remote scale"></div>' + ['nw', 'ne', 'sw', 'se'].map(function (c) { return '<i class="vf-fx-grip" data-corner="' + c + '" title="Resize" aria-hidden="true"></i>'; }).join(''));
        plate.insertAdjacentHTML('beforeend', '<button type="button" class="vf-fx-more vf-fx-more-up" aria-label="Scroll up" hidden></button><button type="button" class="vf-fx-more vf-fx-more-down" aria-label="Scroll down" hidden></button>');
        (function () {
            const up = plate.querySelector('.vf-fx-more-up'), down = plate.querySelector('.vf-fx-more-down');
            const sync = function () {
                const b = plate.querySelector('.vf-fx-body');
                if (!b) return;
                up.style.left = down.style.left = b.offsetLeft + 'px';
                up.style.width = down.style.width = b.offsetWidth + 'px';
                up.style.top = b.offsetTop + 'px';
                down.style.top = (b.offsetTop + b.offsetHeight - 22) + 'px';
                if (b.classList.contains('is-audio-split')) {
                    up.hidden = true;
                    down.hidden = true;
                    return;
                }
                up.hidden = !(b.scrollTop > 2);
                down.hidden = !(b.scrollTop + b.clientHeight < b.scrollHeight - 2);
            };
            const step = function (dir) { const b = plate.querySelector('.vf-fx-body'); if (b) b.scrollBy({ top: dir * b.clientHeight * 0.8, behavior: 'smooth' }); };
            up.addEventListener('click', function () { step(-1); });
            down.addEventListener('click', function () { step(1); });
            if (body) body.addEventListener('scroll', sync, { passive: true });
            requestAnimationFrame(sync);
            setTimeout(sync, 250);
            vfs.fxMoreSync = sync;
        })();
        applyFxGeom();
        mountFxMusicEditor();
        if (typeof NS.bindFxAudioSplitResize === 'function') NS.bindFxAudioSplitResize();
        } finally {
            vfs._fxFilling = false;
        }
    }
    // DevMode flips (Shift+C → vf-bezel-tools-sync) while the remote is open: redraw it right away so the
    // dev-only categories / tabs appear or disappear without a page refresh.
    // Direct hook too (startScreenManager.toggleDevMode calls it right after flipping the flag), so a
    // later exception in the rest of the toggle can never leave the open remote stale.
    NS.refreshFxRemote = function () {
        lastFxDev = fxDevModeOn();
        if (vfs.fxOpen && document.getElementById('vf-fx')) fillFxPlate();
    };
    let lastFxDev = fxDevModeOn();
    window.addEventListener('vf-bezel-tools-sync', function () {
        const dev = fxDevModeOn();
        if (dev === lastFxDev) return;
        lastFxDev = dev;
        if (vfs.fxOpen && document.getElementById('vf-fx')) fillFxPlate();
    });
})(window.vfFitScope || (window.vfFitScope = {}));

// HUE / SAT / LIGHT sliders (frame + fleet colours): the SAT and LIGHT tracks show the hue that is picked (--adj-h on their row).
(function hueTracks() {
    function sync(root) {
        (root || document).querySelectorAll('input.hs-fd-adj-h').forEach(function (h) {
            const p = h.parentElement;
            if (p && p.style.getPropertyValue('--adj-h') !== String(h.value)) p.style.setProperty('--adj-h', String(h.value));
        });
    }
    document.addEventListener('input', function (e) {
        const t = e.target;
        if (t && t.classList && t.classList.contains('hs-fd-adj-h') && t.parentElement) t.parentElement.style.setProperty('--adj-h', String(t.value));
    }, true);
    let raf = 0;
    new MutationObserver(function () {
        if (raf) return;
        raf = requestAnimationFrame(function () { raf = 0; sync(); });
    }).observe(document.documentElement, { childList: true, subtree: true });
    sync();
})();

// FIND BG: click anywhere afterwards; every layer under that point is listed, picking a row outlines that element,
// "BG OFF" clears its background / image (until reload), "HIDE" hides it.
window.vfPickLayers = function () {
    const note = document.createElement('div');
    note.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:2147483647;background:#000;color:#ff0;font:12px monospace;padding:6px 10px;border:1px solid #ff0;pointer-events:none';
    note.textContent = 'Click the unwanted area...';
    document.documentElement.appendChild(note);
    const paintOf = function (cs) {
        const o = [];
        if (cs.backgroundColor !== 'rgba(0, 0, 0, 0)') o.push('bg ' + cs.backgroundColor);
        if (cs.backgroundImage !== 'none') o.push('img ' + cs.backgroundImage.slice(0, 24));
        if (cs.boxShadow !== 'none') o.push('shadow');
        if (cs.borderImageSource !== 'none') o.push('border-img');
        return o.join(', ');
    };
    function onClick(e) {
        e.preventDefault(); e.stopPropagation();
        document.removeEventListener('click', onClick, true);
        note.remove();
        // rows: every element under the point, and its ::before / ::after as own rows when they paint something
        const rows = [];
        let pkN = 0;
        // The bezel layers are pointer-events:none, so they never showed up here: make them hit-testable just for this lookup
        // (top of the list = painted last = in front), then restore.
        const hitStyle = document.createElement('style');
        hitStyle.textContent = '#vf-bezel, #vf-bezel *, #vf-bezel-light, #vf-cables, #colorOverlay, .vf-fx-overlay > * { pointer-events: auto !important; }';
        document.head.appendChild(hitStyle);
        const stack = document.elementsFromPoint(e.clientX, e.clientY);
        hitStyle.remove();
        stack.forEach(function (el) {
            rows.push({ el: el, ps: '' });
            ['::before', '::after'].forEach(function (ps) {
                const cs = getComputedStyle(el, ps);
                if (cs.content !== 'none' && cs.display !== 'none' && paintOf(cs)) rows.push({ el: el, ps: ps });
            });
        });
        const hl = document.createElement('div');
        hl.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;outline:3px solid #f0f;outline-offset:-3px;background:rgba(255,0,255,.18);display:none';
        document.documentElement.appendChild(hl);
        const card = document.createElement('div');
        card.style.cssText = 'position:fixed;left:8px;top:8px;max-width:min(760px,96vw);max-height:94vh;overflow:auto;z-index:2147483647;background:#000e;color:#9f9;font:11px/1.35 monospace;padding:8px;border:1px solid #9f9';
        let sel = null;
        const nm = function (n) { return n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\s+/).slice(0, 2).join('.') : ''); };
        function show(row, node) {
            sel = row;
            const r = row.el.getBoundingClientRect();
            hl.style.display = 'block';
            hl.style.left = r.left + 'px'; hl.style.top = r.top + 'px'; hl.style.width = r.width + 'px'; hl.style.height = r.height + 'px';
            hl.style.outlineStyle = row.ps ? 'dashed' : 'solid';
            card.querySelectorAll('[data-i]').forEach(function (n) { n.style.background = n === node ? '#306' : ''; });
        }
        const info = document.createElement('div');
        info.style.cssText = 'color:#ff0;margin-bottom:4px';
        info.textContent = 'Rows = layers under the click (dashed outline = ::before/::after). Pick one, then BG OFF / HIDE. UP selects the parent.';
        card.appendChild(info);
        rows.forEach(function (row, i) {
            const el = row.el, cs = getComputedStyle(el, row.ps || null);
            const rc = el.getBoundingClientRect();
            const d = document.createElement('div');
            d.dataset.i = String(i);
            d.style.cssText = 'padding:2px 4px;cursor:pointer;white-space:pre-wrap';
            d.textContent = nm(el) + (row.ps ? ' ' + row.ps : '') + ' [' + Math.round(rc.width) + 'x' + Math.round(rc.height) + ' z=' + getComputedStyle(el).zIndex + (el.parentElement ? ' in ' + nm(el.parentElement) : '') + ']' + (paintOf(cs) ? '  → ' + paintOf(cs) : '');
            d.addEventListener('mouseenter', function () { show(row, d); });
            d.addEventListener('click', function () { show(row, d); });
            card.appendChild(d);
        });
        const bar = document.createElement('div');
        bar.style.cssText = 'margin-top:6px;display:flex;gap:6px;flex-wrap:wrap';
        const btn = function (label, fn) {
            const b2 = document.createElement('button');
            b2.type = 'button'; b2.textContent = label;
            b2.style.cssText = 'font:11px monospace;padding:3px 8px;background:#123;color:#9f9;border:1px solid #9f9;cursor:pointer';
            b2.addEventListener('click', function (ev) { ev.stopPropagation(); fn(); });
            bar.appendChild(b2);
        };
        const tag = function (row) {
            if (!row.el.hasAttribute('data-vf-pk')) row.el.setAttribute('data-vf-pk', String(++pkN + Date.now() % 100000));
            return '[data-vf-pk="' + row.el.getAttribute('data-vf-pk') + '"]' + row.ps;
        };
        const addRule = function (css) { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); };
        btn('BG OFF', function () {
            if (!sel) return;
            addRule(tag(sel) + '{background:none!important;background-color:transparent!important;box-shadow:none!important;border-image:none!important;filter:none!important}');
        });
        btn('HIDE', function () { if (sel) addRule(tag(sel) + '{' + (sel.ps ? 'display:none' : 'visibility:hidden') + '!important}'); });
        btn('UP (PARENT)', function () {
            if (!sel || !sel.el.parentElement || sel.el.parentElement === document.documentElement.parentNode) return;
            const par = { el: sel.el.parentElement, ps: '' };
            rows.push(par);
            const d = document.createElement('div');
            d.dataset.i = String(rows.length - 1);
            d.style.cssText = 'padding:2px 4px;cursor:pointer;white-space:pre-wrap';
            d.textContent = nm(par.el) + '  (parent)';
            d.addEventListener('click', function () { show(par, d); });
            card.insertBefore(d, bar);
            show(par, d);
        });
        btn('CLOSE', function () { card.remove(); hl.remove(); });
        card.appendChild(bar);
        document.documentElement.appendChild(card);
    }
    setTimeout(function () { document.addEventListener('click', onClick, true); }, 50);
};
