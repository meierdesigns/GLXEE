"use strict";

// Backdrop Editor (dev mode → EDIT dock → BACKDROP): the start-screen station backdrop as cards.
// PREVIEW shows the live backdrop; RES / PIXEL and one card per layer (STATION, SHIP, PLANET) replace
// the old floating BACKDROP panel. Values are remembered (vf_backdrop_adjust_v1) and applied on load.
class BackdropEditorUI {
    constructor() {
        this.overlayId = 'backdropEditorOverlay';
        this.cardsKey = 'vf-bde-cards-geom';
        this.navKey = 'vf-bde-nav-geom';
        this.optionCards = ['bd-res', 'bd-station', 'bd-ship', 'bd-planet', 'bd-actions'];
        this.mainLabel = 'PREVIEW';
        this.previewAs = 'base';
        this.bgKind = 'vista';
        // Remember who / which background was open last.
        try {
            const sel = JSON.parse(localStorage.getItem('vf_bde_sel_v1') || '{}') || {};
            if (['base', 'terran', 'kronax', 'pirate', 'machine', 'voidborn'].indexOf(sel.previewAs) >= 0) this.previewAs = sel.previewAs;
            if (/^(vista|menu|station|hangar|workshop|shop|craft|upgrade|travel|explorations|profiles)$/.test(sel.bgKind || '')) this.bgKind = sel.bgKind;
        } catch (e) { /* defaults */ }
        this._home = null;
        this.ensureOverlay();
    }

    isOpen() {
        const o = document.getElementById(this.overlayId);
        return !!o && !o.classList.contains('hidden');
    }

    /** The live backdrop of the start screen (made here when the start screen has not built it yet). */
    backdrop() {
        const sm = typeof startScreenManager !== 'undefined' ? startScreenManager : null;
        if (!sm || typeof StartStationBackdrop === 'undefined') return null;
        if (!sm._stationBackdrop) {
            sm._stationBackdrop = new StartStationBackdrop();
            const pm = typeof profileManager !== 'undefined' ? profileManager : null;
            let base = null;
            try { base = pm && pm.getRecentProfiles ? ((pm.hasActiveProfile() && pm.getActiveProfile()) || pm.getRecentProfiles(1)[0] || null) : null; } catch (e) { base = null; }
            sm._stationBackdrop.setBase(base);
        }
        return sm._stationBackdrop;
    }

    ensureOverlay() {
        if (document.getElementById(this.overlayId)) return;
        const overlay = document.createElement('div');
        overlay.id = this.overlayId;
        overlay.className = 'difficulty-editor-overlay hidden';
        overlay.innerHTML = `
            <div class="difficulty-editor-panel">
                <header class="difficulty-editor-header">
                    <h2>BACKDROP EDITOR</h2>
                    <span class="bde-window-actions"><button type="button" class="de-close" id="bdRestore" title="Restore smaller Backdrop editor" aria-label="Restore smaller Backdrop editor">❐</button><button type="button" class="de-close" id="bdClose">×</button></span>
                </header>
                <div class="difficulty-editor-body">
                    <aside class="difficulty-editor-nav" id="bdNav"></aside>
                    <main class="difficulty-editor-controls" id="bdControls"></main>
                </div>
                <footer class="difficulty-editor-footer">
                    <span class="bde-bar-icon" aria-hidden="true">◉</span>
                    <span class="ss-code-hint bde-status" id="bdStatus"></span>
                    <span class="ag-status-services bde-services" aria-label="Service status">
                        <span class="ag-service-state" id="bdBridgeInd" data-state="unknown" title="Asset bridge">◉</span>
                        <span class="ag-service-state" id="bdComfyInd" data-state="unknown" title="ComfyUI">◉</span>
                        <button type="button" class="ag-status-action" id="bdBridgeRestart" title="Stop and start the asset bridge (loads changed bridge code)">RESTART BRIDGE</button>
                        <button type="button" class="ag-status-action" id="bdComfyStart">START COMFYUI</button>
                        <a class="ag-status-action" id="bdComfyOpen" href="http://127.0.0.1:6767" target="_blank" rel="noopener">OPEN COMFYUI ↗</a>
                    </span>
                    <span class="bde-render-bar">
                        <button type="button" class="pe-btn" id="bdStop">STOP</button>
                        <button type="button" class="pe-btn" id="bdAccept">ACCEPT</button>
                        <button type="button" class="pe-btn pe-primary" id="bdRender">RENDER</button>
                    </span>
                    <button type="button" class="pe-btn" id="bdBack">BACK</button>
                </footer>
            </div>`;
        document.documentElement.appendChild(overlay);
        const q = (s) => overlay.querySelector(s);
        let scrollT = 0;
        overlay.addEventListener('scroll', (e) => {
            if (e.target.closest && e.target.closest('#bdNav, #bdControls, .ste-col, .difficulty-editor-nav')) {
                clearTimeout(scrollT);
                scrollT = setTimeout(() => this.saveScroll(), 150);
            }
        }, true);
        this._bindSplitter(q('.difficulty-editor-body'));
        q('#bdNav').addEventListener('click', (e) => {
            const title = e.target.closest('.de-section-title');
            if (!title) return;
            const closed = title.classList.toggle('ste-collapsed');
            const state = this.cardState();
            state.closed['nav:' + title.parentElement.dataset.card] = closed;
            this.saveCardState(state);
            title.nextElementSibling.style.display = closed ? 'none' : '';
        });
        const kf = () => { const kind = this.bgKind || 'vista'; const fac = (this.previewAs && this.previewAs !== 'base') ? this.previewAs : (document.documentElement.getAttribute('data-vf-faction') || 'terran'); return [kind, fac]; };
        q('#bdRender').addEventListener('click', () => { const [kind, fac] = kf(); const pb = document.querySelector('#bdControls .bde-prompt-main'); this.runRender(pb ? pb.value : this.composePrompt(kind, fac), kind, fac); });
        q('#bdStop').addEventListener('click', () => { const b = this._batch; if (b) b.cancel = true; try { assetGenClient.interrupt(); } catch (e) { /* ignore */ } this.setStatus('Interrupted.'); });
        q('#bdAccept').addEventListener('click', () => { const [kind, fac] = kf(); this.acceptRender(kind, fac); });
        q('#bdComfyStart').addEventListener('click', () => this.startComfy());
        q('#bdBridgeRestart').addEventListener('click', async () => {
            this.setStatus('Restarting the asset bridge…');
            try { await assetGenClient.stopBridgeViaDevServer(); } catch (e) { /* maybe not running */ }
            try { await new Promise((r) => setTimeout(r, 800)); await assetGenClient.startBridgeViaDevServer(); await new Promise((r) => setTimeout(r, 1500)); } catch (e) { this.setStatus(String(e && e.message || e)); return; }
            this.refreshComfyStatus();
        });
        q('#bdClose').addEventListener('click', () => this.hide());
        q('#bdRestore').addEventListener('click', () => {
            const bd = this.backdrop();
            if (bd) bd._smallBackdropEditorClosed = false;
            this.hide();
        });
        q('#bdBack').addEventListener('click', () => this.hide());
        overlay.addEventListener('keydown', (e) => {
            if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') && e.key !== 'Escape') return;
            e.stopPropagation();
            if (e.key === 'Escape') this.hide();
        });
    }

    show() {
        this.ensureOverlay();
        const bd = this.backdrop();
        if (!bd) { console.error('[backdrop editor] StartStationBackdrop is not available'); return; }
        bd._largeBackdropEditorOpen = true;
        if (bd.devPanel) bd.devPanel.style.display = 'none';
        if (typeof startScreenManager !== 'undefined' && startScreenManager) {
            this._returnToSettings = !!(startScreenManager.showSettings || startScreenManager.overlayMode || startScreenManager.embeddedMode);
            if (startScreenManager.overlayMode) startScreenManager.hideOverlay();
            if (startScreenManager.embeddedMode) startScreenManager.hideEmbedded();
        }
        if (typeof settingsManager !== 'undefined' && settingsManager.hideSettings) settingsManager.hideSettings();
        const overlay = document.getElementById(this.overlayId);
        // The game scales body with a transform, making it a stacking context.
        // Keep this full-screen editor at the document root so the dev dock and
        // stage cannot paint over it.
        if (overlay.parentNode !== document.documentElement) document.documentElement.appendChild(overlay);
        overlay.style.zIndex = '2147483002';
        overlay.classList.remove('hidden');
        if (this.previewAs !== 'base') bd.hover({ id: 'bd-preview-' + this.previewAs, name: this.previewAs.toUpperCase(), faction: this.previewAs });
        this.render();
    }

    scrollTargets() {
        const o = document.getElementById(this.overlayId);
        return o ? Array.from(o.querySelectorAll('#bdNav, #bdControls, .ste-col, .difficulty-editor-nav')) : [];
    }
    saveScroll() {
        try {
            const out = {};
            this.scrollTargets().forEach((n, i) => { out[(n.id || n.className.split(' ')[0]) + ':' + i] = n.scrollTop; });
            localStorage.setItem('vf_bde_scroll_v1', JSON.stringify(out));
        } catch (e) { /* not kept */ }
    }
    restoreScroll() {
        let pos = {};
        try { pos = JSON.parse(localStorage.getItem('vf_bde_scroll_v1') || '{}') || {}; } catch (e) { pos = {}; }
        const apply = () => this.scrollTargets().forEach((n, i) => { const v = pos[(n.id || n.className.split(' ')[0]) + ':' + i]; if (v) n.scrollTop = v; });
        requestAnimationFrame(() => { apply(); setTimeout(apply, 120); });
    }

    saveSel() { try { localStorage.setItem('vf_bde_sel_v1', JSON.stringify({ previewAs: this.previewAs, bgKind: this.bgKind })); } catch (e) { /* not kept */ } }

    hide() {
        const overlay = document.getElementById(this.overlayId);
        this._giveBack();
        if (overlay) overlay.classList.add('hidden');
        const bd = this.backdrop();
        if (bd) bd._largeBackdropEditorOpen = false;
        if (bd) bd.hover(null);
        if (this._returnToSettings && typeof startScreenManager !== 'undefined' && startScreenManager) {
            this._returnToSettings = false;
            startScreenManager.showSettings = true;
            startScreenManager.showCredits = false;
            if (startScreenManager.hasActiveProfile && startScreenManager.hasActiveProfile() && typeof homeStationUI !== 'undefined') {
                if (!homeStationUI.isVisible) homeStationUI.show({ skipPersist: true });
                startScreenManager.show({ asOverlay: true, showSettings: true });
            } else {
                startScreenManager.show({ forceMenu: true });
            }
        }
    }

    /** The backdrop element goes back behind the start screen. */
    _giveBack() {
        const bd = this.backdrop();
        if (!bd || !this._home) return;
        const { parent, next } = this._home;
        this._home = null;
        if (parent && parent.isConnected) parent.insertBefore(bd.el, next && next.parentNode === parent ? next : null);
        else if (bd.el.parentNode) bd.el.remove();
    }

    render() {
        this.renderNav();
        const host = document.getElementById('bdControls');
        host.innerHTML = '';
        host.classList.remove('ste-columns');
        const bd = this.backdrop();
        const state = this.cardState();
        const el = (...a) => this._el(...a);
        const make = (key, label, kids) => this._makeCard(host, state, key, label, kids);

        // PREVIEW: the live backdrop itself, moved into the card.
        const stage = el('div', 'bde-stage');
        if (!this._home) this._home = { parent: bd.el.parentNode, next: bd.el.nextSibling };
        stage.appendChild(bd.el);
        // Any other screen background of the faction (assets/factions/<id>/ui/bg-<kind>.png) shows on top of the live vista.
        if (this.bgKind && this.bgKind !== 'vista') {
            const fac = (this.previewAs && this.previewAs !== 'base') ? this.previewAs : (document.documentElement.getAttribute('data-vf-faction') || 'terran');
            const img = el('div', 'bde-bg');
            img.style.backgroundImage = 'url("assets/factions/' + fac + '/ui/bg-' + this.bgKind + '.png?v=' + (this._rev || 0) + '")';
            stage.appendChild(img);
            stage.classList.add('has-bg');
        }
        const meta = el('p', 'ss-code-hint bde-meta');
        meta.id = 'bdMeta';
        this.attachZoom(stage);
        make('bd-view', 'PREVIEW', [stage, meta]);

        // RES / PIXEL
        const px = el('div', 'bde-px');
        [1, 2, 4].forEach((v) => {
            const b = this._button(String(v), () => {
                try { if (typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.setFx) uiAppearanceManager.setFx('pixelSize', String(v)); } catch (e) { /* ignore */ }
                bd.W = 0; bd.H = 0; bd._gpCell = 0;
                bd._syncSize();
                this.syncMeta();
            });
            b.dataset.px = String(v);
            px.appendChild(b);
        });
        make('bd-res', 'RESOLUTION', [
            this._slider('RES', 0.25, 3, 0.05, bd.devResMult, (v) => {
                bd.devResMult = v;
                bd.W = 0; bd.H = 0;
                bd._syncSize();
                this.save();
                this.syncMeta();
            }, (v) => v.toFixed(2) + 'x'),
            el('label', 'te-label', 'PIXEL'), px]);

        // One card per layer
        const layers = [['station', 'STATION', 'bd-station'], ['ship', 'SHIP', 'bd-ship'], ['planet', 'PLANET', 'bd-planet']];
        layers.forEach(([key, label, card]) => {
            const a = bd.adjust[key];
            const redraw = () => { bd.draw(bd._faction, bd._tier, bd._seed, bd._lastFrameT); this.save(); };
            make(card, label, [
                this._slider('X', -200, 200, 1, a.dx, (v) => { a.dx = v; redraw(); }, (v) => v.toFixed(0)),
                this._slider('Y', -200, 200, 1, a.dy, (v) => { a.dy = v; redraw(); }, (v) => v.toFixed(0)),
                this._slider('SCALE', 0.2, 6, 0.05, a.scale, (v) => { a.scale = v; redraw(); }, (v) => v.toFixed(2))
            ]);
        });

        // STYLE (per faction, saved) -> composes the prompt of the render card
        const rd = this._rd || (this._rd = { busy: false, dataUrl: '', stagingId: '', manual: false });
        const kind = this.bgKind || 'vista';
        const fac = (this.previewAs && this.previewAs !== 'base') ? this.previewAs : (document.documentElement.getAttribute('data-vf-faction') || 'terran');
        const facOf = () => fac;
        const st = this.styleOf(fac);
        const promptBox = document.createElement('textarea');
        const autoPrompt = () => { const p = this.composePrompt(kind, fac); this._lastAuto = p; return p; };
        const refresh = () => {
            this.saveStyle();
            promptBox.value = autoPrompt();
            this.scheduleProfile(kind, fac);
        };
        const C = { look: '#7fb8ee', light: '#ffc857', tech: '#6fe0a8', fac: (bd.palettes[fac] && bd.palettes[fac].accent) || '#c8a0ff' };
        const sl = (cat, label, min, max, step, key, fmt) => {
            const row = this._slider(label, min, max, step, st[key], (v) => { st[key] = v; refresh(); }, fmt || ((v) => String(v)));
            row.querySelector('label').style.color = C[cat];
            return row;
        };
        const dd = (cat, label, key, options) => {
            const row = this._el('div', 'de-slider-row bde-row');
            const lab = this._el('label', 'te-label', label);
            lab.style.color = C[cat];
            const sel = document.createElement('select');
            sel.className = 'bde-select';
            options.forEach((o) => { const op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; if (String(st[key]) === String(o[0])) op.selected = true; sel.appendChild(op); });
            sel.addEventListener('change', () => { st[key] = isNaN(Number(sel.value)) ? sel.value : Number(sel.value); refresh(); });
            sel.addEventListener('keydown', (e) => e.stopPropagation());
            row.append(lab, sel, this._el('span', 'bde-out', ''));
            return row;
        };
        const motif = document.createElement('input');
        motif.type = 'text'; motif.className = 'bde-prompt'; motif.value = st.motif;
        motif.addEventListener('input', () => { st.motif = motif.value; refresh(); });
        motif.addEventListener('keydown', (e) => e.stopPropagation());
        const motifLab = this._el('label', 'te-label', fac.toUpperCase() + ' MOTIF');
        motifLab.style.color = C.fac;
        const pal = bd.palettes[fac] || { hull: '#3A6EA5', edge: '#1a3048', accent: '#7ec8ff' };
        const mixHex = (a, b, t) => { const p = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; const x = p(a), y = p(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
        const colRow = (label, key, dflt) => {
            if (!st[key]) st[key] = dflt;
            const row = this._el('div', 'de-slider-row bde-row');
            const lab = this._el('label', 'te-label', label);
            lab.style.color = st[key];
            const inp = document.createElement('input');
            inp.type = 'color'; inp.className = 'bde-color'; inp.value = st[key];
            const out = this._el('span', 'bde-out', st[key].toUpperCase());
            inp.addEventListener('input', () => { st[key] = inp.value; lab.style.color = inp.value; out.textContent = inp.value.toUpperCase(); refresh(); });
            row.append(lab, inp, out);
            return row;
        };
        const resetCols = this._button('RESET FACTION COLOURS', () => { ['colHull', 'colAccent', 'colShadow', 'colSecond', 'colDetail', 'colLight', 'colScreen', 'colObj1', 'colObj2', 'colObj3', 'colBloom', 'colEye', 'colCocoon', 'colOptic'].forEach((k) => { delete st[k]; }); this.saveStyle(); this.render(); });
        const crestRows = [
            dd('fac', 'CREST STYLE', 'crestMode', [['wall', 'Painted on the wall (takes its light)'], ['banner', 'Hanging banner (object in the scene)'], ['plaque', 'Metal plaque'], ['engraved', 'Engraved / embossed'], ['glow', 'Glowing sign']]),
            dd('fac', 'CREST POSITION', 'crestPos', [['auto', 'Auto: find a wall in the scene'], ['top', 'Top centre'], ['left', 'Left wall'], ['right', 'Right wall'], ['center', 'Centre'], ['bl', 'Bottom left'], ['br', 'Bottom right'], ['tl', 'Top left'], ['tr', 'Top right']]),
            sl('fac', 'CREST SIZE', 5, 50, 1, 'crestSize', (v) => v + '%'),
            sl('fac', 'CREST OPACITY', 20, 100, 5, 'crestOpacity', (v) => v + '%'),
        ];
        make('bd-style', 'STYLE · ' + fac.toUpperCase(), [
            dd('look', 'STYLE', 'look', [['pixel', 'Pixel art'], ['painterly', 'Painterly pixel'], ['dither', 'Dithered retro'], ['flat', 'Flat vector'], ['noir', 'Dark noir']]),
            sl('fac', 'FACTION STRENGTH', 0, 100, 5, 'factionPower', (v) => (v < 34 ? 'subtle' : v < 67 ? 'clear' : 'unmistakable')),
            dd('look', 'ROOM LOOK', 'roomLook', [[1, 'Each room: own mood, light & views'], [0, 'Same look for all rooms']]),
            dd('look', 'CAMERA', 'camera', [['wide', 'Wide establishing'], ['corridor', 'One-point corridor'], ['pano', 'Panorama'], ['cutaway', 'Interior cutaway'], ['low', 'Low angle, looking up'], ['worm', 'Worm\'s-eye from the floor, looking up'], ['ceiling', 'Straight up at the ceiling'], ['towering', 'From the ground up a huge structure'], ['high', 'High angle, looking down'], ['iso', 'Isometric'], ['door', 'Through a doorway'], ['side', 'Side view, flat'], ['detail', 'Close-up on a detail'], ['corner', 'Corner view, two walls'], ['fish', 'Fisheye / curved'], ['window', 'Looking out of a window'], ['balcony', 'From a balcony overlooking']]),
            sl('look', 'CAMERA HEIGHT', 0, 100, 5, 'height', (v) => (v < 34 ? 'floor level' : v < 67 ? 'eye level' : 'overhead')),
            sl('look', 'LENS', 0, 100, 5, 'lens', (v) => (v < 34 ? 'ultra wide' : v < 67 ? 'normal' : 'telephoto')),
            sl('look', 'TILT', -30, 30, 5, 'tilt', (v) => (v === 0 ? 'level' : (v > 0 ? '+' : '') + v + '°')),
            ...this.extraControls(fac, st, C, sl, dd, colRow, refresh),
            dd('look', 'FOCAL POINT', 'focus', [['center', 'Centre'], ['left', 'Left third'], ['right', 'Right third'], ['deep', 'Far end / vanishing point'], ['low', 'Foreground object']]),
            this._button('🎲 RANDOM CAMERA', () => { this.rollCamera(fac); const r = this._rd; if (r) r.manual = false; this.render(); }),
            sl('look', 'DETAIL', 1, 10, 1, 'detail'),
            sl('look', 'DEPTH', 1, 5, 1, 'depth', (v) => v + ' layers'),
            sl('light', 'LIGHT', 0, 100, 5, 'light', (v) => v + '%'),
            sl('light', 'HAZE', 0, 100, 5, 'haze', (v) => v + '%'),
            sl('light', 'CONTRAST', 0, 100, 5, 'contrast', (v) => v + '%'),
            sl('tech', 'COLORS', 4, 256, 4, 'colors'),
            sl('tech', 'STEPS', 2, 20, 1, 'steps'),
            dd('tech', 'GEN SIZE', 'genSize', [[512, '512'], [768, '768'], [1024, '1024'], [1344, '1344']]),
            sl('tech', 'SEED', -1, 999999, 1, 'seed', (v) => (v < 0 ? 'random' : String(v))),
            ...((fo) => fo ? [dd('fac', 'ARCHITECTURE', 'arch', fo.arch.map((o, i) => [i, o[0]])), dd('fac', 'PROPS', 'props', fo.props.map((o, i) => [i, o[0]])), dd('fac', 'LIGHTING', 'lighting', fo.lighting.map((o, i) => [i, o[0]]))] : [])(BackdropEditorUI.FAC_OPTS()[fac]),
            sl('fac', 'WEAR', 0, 100, 5, 'wear', (v) => (v < 34 ? 'pristine' : v < 67 ? 'used' : 'ruined')),
            sl('fac', 'CLUTTER', 0, 100, 5, 'clutter', (v) => v + '%'),
            sl('fac', 'SCALE', 0, 100, 5, 'scale', (v) => (v < 34 ? 'cramped' : v < 67 ? 'roomy' : 'vast')),
            dd('fac', 'WINDOW VIEW', 'view', [['auto', 'Only where the room has one'], ['planet', 'Planet outside'], ['stars', 'Starfield'], ['nebula', 'Nebula'], ['none', 'No window']]),
            dd('fac', 'ACTIVITY', 'activity', [['quiet', 'Quiet / empty'], ['busy', 'Busy (signs of crew)'], ['alert', 'Red alert'], ['damaged', 'Battle damaged']]),
            dd('fac', 'EMBLEM', 'emblem', [[1, 'Faction banners & insignia'], [0, 'No insignia']]),
            motifLab, motif,
            colRow('HULL', 'colHull', pal.hull), colRow('ACCENT', 'colAccent', pal.accent), colRow('SHADOW', 'colShadow', pal.edge),
            colRow('LIGHTS', 'colLight', mixHex(pal.accent, '#ffffff', 0.45)),
            sl('fac', 'COLOUR VARIETY', 0, 100, 5, 'variety', (v) => (v < 20 ? 'one colour world' : v < 60 ? 'some accents' : 'colourful objects')),
            colRow('OBJECT COLOUR 1', 'colObj1', '#d9534f'), colRow('OBJECT COLOUR 2', 'colObj2', '#f0c040'), colRow('OBJECT COLOUR 3', 'colObj3', '#4f9fd9'), resetCols]);

        make('bd-crest', 'CREST · ' + fac.toUpperCase(), st.crest ? crestRows : [el('p', 'ss-code-hint', 'Crest is off: nothing is stamped into the renders. Switch it on with the icon in the header.')]);
        {
            const addToggle = (head, key, onLabel, offLabel, title, extra) => {
                if (!head) return;
                const t = document.createElement('span');
                t.className = 'bde-head-toggle' + (st[key] ? ' is-on' : '');
                t.setAttribute('role', 'switch');
                t.setAttribute('aria-checked', st[key] ? 'true' : 'false');
                t.title = title;
                t.textContent = onLabel;   // icon only; the state is the colour, the name is in the tooltip
                t.title = title + ' - ' + (st[key] ? 'ON' : 'OFF');
                t.addEventListener('click', (e) => {
                    e.stopPropagation();
                    st[key] = st[key] ? 0 : 1;
                    if (extra) extra(st[key]);
                    this.saveStyle();
                    if (this._rd) this._rd.manual = false;
                    this.render();
                });
                head.insertBefore(t, head.querySelector('.ste-card-fill'));
            };
            addToggle(host.querySelector('[data-card="bd-crest"] .ste-card-head'), 'crest', '⚜', '⚜', 'Stamp the faction crest (assets/factions/<id>/ui/emblem.png) into every rendered background', null);
            const sHead = host.querySelector('[data-card="bd-style"] .ste-card-head');
            addToggle(sHead, 'autosave', '💾', '💾', 'Save every finished render to assets/factions/<id>/ui/bg-<kind>.png at once (no ACCEPT needed)', null);
            addToggle(sHead, 'vary', '🎲', '🎲', 'Random camera for every scene (every render and every background you pick)', (on) => { if (on) this.rollCamera(fac); });
            [sHead, host.querySelector('[data-card="bd-crest"] .ste-card-head')].forEach((hd) => {
                const ts = hd && hd.querySelectorAll('.bde-head-toggle');
                if (ts && ts[0]) ts[0].style.marginLeft = 'auto';
                if (ts) Array.from(ts).slice(1).forEach((t) => { t.style.marginLeft = '0'; });
            });
        }

        // RENDER (ComfyUI via the asset bridge, same pipeline as the Asset Generator)
        promptBox.className = 'bde-prompt';
        promptBox.rows = 5;
        promptBox.value = autoPrompt();
        promptBox.addEventListener('input', () => { rd.text = promptBox.value; });   // a change of any setting rebuilds the prompt; lasting additions go into EXTRA WORDS
        promptBox.addEventListener('keydown', (e) => e.stopPropagation());
        const rbtns = el('div', 'de-slider-row ste-btn-row');
        const bRender = this._button('RENDER', () => this.runRender(promptBox.value, kind, fac), 'pe-primary');
        promptBox.classList.add('bde-prompt-main');
        const extraLab = el('label', 'te-label', 'EXTRA WORDS (always appended to the prompt)');
        const extra = document.createElement('input');
        extra.type = 'text'; extra.className = 'bde-prompt'; extra.value = st.extra || '';
        extra.addEventListener('keydown', (e) => e.stopPropagation());
        extra.addEventListener('input', () => { st.extra = extra.value; refresh(); });
        rbtns.append(this._button('REBUILD PROMPT', () => { promptBox.value = autoPrompt(); }));
        { const pl = el('label', 'te-label', 'PROMPT (' + kind.toUpperCase() + ' · ' + fac.toUpperCase() + ')'); pl.style.color = C.fac; make('bd-render', 'RENDER · COMFYUI', [pl, promptBox, extraLab, extra, rbtns]); }
        this.refreshComfyStatus();

        // BATCH: render the whole background package of one or all factions (not the vista), saved as they finish
        {
            const bs = this.batchState();
            const kindsRow = el('div', 'bde-batch-kinds');
            ['main', 'menu', 'station', 'hangar', 'workshop', 'shop', 'craft', 'upgrade', 'travel', 'explorations', 'profiles'].forEach((k) => {
                const lab = document.createElement('label');
                lab.className = 'bde-batch-chk';
                const cb = document.createElement('input');
                cb.type = 'checkbox'; cb.checked = bs.kinds.indexOf(k) >= 0;
                cb.addEventListener('change', () => { const kk = bs.kinds.filter((x) => x !== k); if (cb.checked) kk.push(k); this.setSelected(kk); });
                lab.append(cb, document.createTextNode(' ' + k.toUpperCase()));
                kindsRow.appendChild(lab);
            });
            const scope = document.createElement('select');
            scope.className = 'bde-select';
            [[0, 'Only ' + fac.toUpperCase()], [1, 'All 5 factions']].forEach((o) => { const op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; if (Number(bs.all) === o[0]) op.selected = true; scope.appendChild(op); });
            scope.addEventListener('change', () => { bs.all = scope.value === '1'; });
            const saveSel = document.createElement('select');
            saveSel.className = 'bde-select';
            [[1, 'Save every result at once'], [0, 'Keep as preview only']].forEach((o) => { const op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; if (Number(bs.save) === o[0]) op.selected = true; saveSel.appendChild(op); });
            saveSel.addEventListener('change', () => { bs.save = saveSel.value === '1'; });
            const brow = el('div', 'de-slider-row ste-btn-row');
            brow.append(
                this._button('CANCEL', () => { bs.cancel = true; try { assetGenClient.interrupt(); } catch (e) { /* ignore */ } }),
                this._button('START PACKAGE', () => this.runBatch(), 'pe-primary'));
            make('bd-batch', 'PACKAGE · ALL BACKGROUNDS (NO VISTA)', [el('label', 'te-label', 'BACKGROUNDS'), kindsRow, el('label', 'te-label', 'FACTIONS'), scope, el('label', 'te-label', 'RESULT'), saveSel, brow]);
        }

        // ACTIONS: destructive left, confirming right.
        const status = el('p', 'ss-code-hint');
        const row = el('div', 'de-slider-row ste-btn-row');
        row.append(
            this._button('RESET', () => {
                bd.adjust = StartStationBackdrop.cloneDefaults();
                bd.devResMult = StartStationBackdrop.DEFAULT_RES;
                bd.W = 0; bd.H = 0;
                bd._syncSize();
                this.save();
                this.render();
            }),
            this._button('COPY VALUES', () => {
                const text = 'Station backdrop dev values:\n' + JSON.stringify(bd.adjust, null, 2) + '\nres: ' + bd.devResMult + '\npixelSize: ' + bd._gp();
                if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => {});
                status.textContent = 'Values copied.';
            }, 'pe-primary'));
        make('bd-actions', 'ACTIONS', [el('p', 'ss-code-hint', 'Changes are saved at once and used by the start screen.'), row, status]);

        this._applyCardOrder(host, 'main');
        this._layoutColumns(host);
        this.syncMeta();
        this.restoreScroll();
    }

    static STYLE_DEFAULTS() { return { look: 'painterly', camera: 'wide', detail: 7, depth: 4, light: 55, haze: 35, contrast: 60, colors: 24, steps: 8, genSize: 1024, seed: -1, roomLook: 1, factionPower: 80, autosave: 0, crest: 0, crestMode: 'wall', crestPos: 'auto', crestSize: 16, crestOpacity: 90, variety: 50, height: 50, lens: 40, tilt: 0, focus: 'center', vary: 0, arch: 0, props: 0, lighting: 0, wear: 30, clutter: 40, scale: 50, view: 'planet', activity: 'quiet', emblem: 1, keep2: 90, profile: 'natural', sat: 100, hue: 0, bri: 100, mix: 70 }; }
    /** Faction specific choices: [label, prompt words]. */
    static FAC_OPTS() {
        return {
            terran: { arch: [['Riveted steel hall', 'riveted steel plating, structural ribs, glass panels'], ['Clean white lab', 'clean white panels, glossy surfaces, minimal design'], ['Naval bridge', 'naval command deck, brass trim, consoles'], ['Brutalist concrete bunker', 'brutalist concrete walls, heavy bolted doors, utilitarian lighting'], ['Orbital greenhouse ring', 'curved orbital ring with greenery, glass roof and white struts'], ['Art-deco starliner lobby', 'art-deco lobby, brass and marble, geometric patterns, grand staircase'], ['Frontier colony dome', 'prefab colony dome interior, modular pods, dust and work lamps'], ['Research atrium', 'multi-storey research atrium, glass lifts, suspended walkways']],
                props: [['Consoles & screens', 'holo consoles and monitors'], ['Crates & cargo', 'stacked cargo crates, forklifts'], ['Banners & flags', 'fleet banners and flags'], ['Hologram displays', 'floating hologram displays and data panels'], ['Cryo pods & medbay', 'cryo pods and medical beds'], ['Plants & benches', 'potted plants, benches and vending machines'], ['Drones & robots', 'service drones and maintenance robots'], ['Flags & plaques', 'framed plaques, medals and wall flags']],
                lighting: [['Cool white', 'cool white strip lights'], ['Blue night shift', 'dim blue night lighting'], ['Warm amber', 'warm amber work lights'], ['Overcast skylight', 'soft diffuse light from a skylight'], ['Emergency strobes', 'amber emergency strobes and warning lights'], ['Sunrise through glass', 'low golden sun streaming through windows'], ['Holo glow', 'blue holographic glow as main light']] },
            kronax: { arch: [['Forge hall', 'forge hall with furnaces and anvils, black iron'], ['Armoured bunker', 'thick armoured bunker walls, bolted slabs'], ['War throne room', 'war throne room with spikes and skull trophies'], ['Colosseum arena', 'sunken war arena with tiers of stone and iron, blood sand floor'], ['Skull cathedral', 'cathedral of black iron with towering arches and skull ossuaries'], ['Siege tunnel', 'narrow riveted siege tunnel, heavy blast doors, hanging braziers'], ['Smelting works', 'huge smelting works with molten rivers, catwalks and chimneys'], ['Warlord command citadel', 'citadel command hall with war maps carved in metal slabs']],
                props: [['Chains & hooks', 'hanging chains and hooks'], ['Weapon racks', 'weapon racks and trophies'], ['Molten channels', 'channels of molten metal'], ['Skull trophies', 'skulls and bones mounted as trophies'], ['Armour stands', 'armour stands and heavy helmets'], ['Siege engines', 'parked siege engines and cannons'], ['Braziers & fire pits', 'burning braziers and fire pits'], ['Prisoner cages', 'hanging cages and shackles']],
                lighting: [['Forge glow', 'orange forge glow from below'], ['Blood red', 'deep red emergency lighting'], ['Ember sparks', 'drifting embers and sparks'], ['Torchlight', 'flickering torchlight with deep shadows'], ['Lava underglow', 'red lava underglow lighting from below'], ['Furnace backlight', 'strong furnace backlight, silhouettes and haze'], ['Dim blood moon', 'dim red moonlight through slits']] },
            pirate: { arch: [['Scrap hold', 'cobbled scrap-metal cargo hold'], ['Smuggler bar', 'cramped smuggler bar with mismatched furniture'], ['Hidden dock', 'hidden asteroid dock with patched hull plates'], ['Wrecked freighter interior', 'inside a half-wrecked freighter, torn bulkheads, bent beams'], ['Asteroid tavern', 'rough-hewn asteroid cavern turned tavern, barrels and string lights'], ['Black market bazaar', 'tarp-covered black market bazaar, stalls in several layers, neon scraps'], ['Stolen warship deck', 'captured warship deck patched with mismatched plates and flags'], ['Junkyard dock', 'floating junkyard dock with cranes, wreck piles and sparks']],
                props: [['Loot piles', 'piles of loot and crates'], ['Jolly flags & rags', 'tattered flags and hanging rags'], ['Jury-rigged cables', 'tangled jury-rigged cables and pipes'], ['Barrels & kegs', 'barrels, kegs and bottles'], ['Treasure chests', 'open treasure chests with spilling coins'], ['Stolen goods', 'stacked stolen cargo with mismatched labels'], ['Wanted posters', 'wanted posters, maps pinned to walls'], ['Parrot & mascots', 'odd mascots, trinkets and skull-and-bones charms']],
                lighting: [['Lantern light', 'warm swinging lanterns'], ['Neon signs', 'flickering neon signs'], ['Dim & smoky', 'dim smoky air with shafts of light'], ['Candle & lamp mix', 'many small candles and oil lamps'], ['Sodium street light', 'dirty yellow sodium lights and steam'], ['Strobing neon', 'strobing pink and green neon'], ['Moonlit hull gaps', 'moonlight shafts through hull gaps']] },
            machine: { arch: [['Collective cube interior', 'inside a giant machine cube, endless grid of identical modules, tangled conduits, green light slits'], ['Regeneration alcoves', 'wall of regeneration alcoves in rows, each with a dormant drone and green glow'], ['Assimilation chamber', 'assimilation chamber with cable-fed platforms and clamps'], ['Server cathedral', 'endless server racks like a cathedral, symmetric'], ['Assembly line', 'automated assembly line with robotic arms'], ['Core chamber', 'central core chamber, concentric rings'], ['Monolith vault', 'sealed monolithic vault, perfectly flat black walls with thin glowing seams'], ['Fabricator cathedral', 'huge fabricator hall with symmetric rows of arms and conveyors'], ['Data lattice', 'infinite lattice of crossing beams and floating data cubes'], ['Cooling tunnel', 'long cooling tunnel with coolant pipes and frost, rhythmic lights'], ['Hive of drones', 'hive hall with honeycomb docking cells for drones']],
                props: [['Cable bundles & conduits', 'thick cable bundles, pistons and conduits everywhere'], ['Dormant drones in alcoves', 'dormant cyborg drones standing in alcoves'], ['Assimilation clamps', 'robotic clamps, tubes and injectors'], ['Data conduits', 'glowing data conduits'], ['Robot arms', 'idle robotic arms'], ['Drone swarms', 'hovering drones'], ['Server racks', 'rows of server racks with blinking diodes'], ['Idle androids', 'powered-down androids standing in rows'], ['Floating cubes', 'floating geometric cubes and rings'], ['Power coils', 'tesla-like power coils and capacitors'], ['Scanner gates', 'scanner gates and laser grids']],
                lighting: [['Borg green glow', 'sickly green light from slits and status panels, near darkness'], ['Green grid pulse', 'rhythmic green pulses running along cables'], ['Teal pulse', 'pulsing teal light strips'], ['Cold white', 'sterile cold white light'], ['Scanning beams', 'sweeping scanner beams'], ['Laser grid light', 'thin red laser grids cutting through darkness'], ['Soft status glow', 'only soft status indicator glow, mostly dark'], ['Spotlit centre', 'one cold spotlight on the centre, black surroundings'], ['Data-stream flicker', 'flickering data-stream light on walls']] },
            voidborn: { arch: [['Living cavern', 'living cavern of ribbed flesh and bone'], ['Crystal grotto', 'crystalline grotto with violet crystals'], ['Ritual hall', 'ritual hall with floating shards'], ['Throat of the beast', 'tunnel like the throat of a living beast, ribbed muscular walls'], ['Shard sanctum', 'sanctum of floating obsidian shards and a pulsing violet core'], ['Spore garden', 'garden of giant glowing spore pods and drifting motes'], ['Bone cathedral', 'cathedral built from enormous bones and fused ribs'], ['Dream gallery', 'surreal gallery with warped geometry and mirror-like membranes']],
                props: [['Tendrils & veins', 'writhing tendrils and glowing veins'], ['Egg clusters', 'clusters of pulsing eggs'], ['Floating shards', 'floating void shards'], ['Pulsing eggs', 'pulsing translucent eggs and sacs'], ['Hanging cocoons', 'hanging cocoons with glowing shapes inside'], ['Eye-stalks', 'eye-like growths on stalks'], ['Crystal clusters', 'violet crystal clusters growing from walls'], ['Ritual altars', 'ritual altars of bone and fused shards']],
                lighting: [['Bioluminescent', 'soft bioluminescent glow'], ['Void purple', 'deep purple void light'], ['Eclipse', 'dark eclipse light with a bright rim'], ['Aurora ripples', 'slow aurora-like ripples of light'], ['Pulsing heartbeat', 'light pulsing like a heartbeat'], ['Dark with sparks', 'near darkness with drifting glowing spores'], ['Shard prism light', 'prism-split violet light through crystals']] }
        };
    }
    /** Every room has its own mood, light, signature objects and good camera angles (so the set doesn't look the same). */
    static ROOMS() {
        return {
            main: { desc: 'neutral deep-space view of the faction galaxy, nebula and stars, no structures', mood: 'epic, calm', light: 'soft nebula glow', feats: 'nebula clouds, star fields, distant planets', cams: ['wide'], height: 50, lens: 18, focus: 'deep' },
            menu: { desc: 'grand main hall, the first impression of the faction, imposing and welcoming', mood: 'proud, cinematic, calm', light: 'dramatic key light from tall windows, long shadows', feats: 'monumental central doorway, banners, a huge viewport, polished floor reflections', cams: ['corridor', 'wide', 'low'], height: 30, lens: 15, focus: 'deep' },
            station: { desc: 'main concourse of a space station, a living crossroads', mood: 'busy, lively, open', light: 'bright mixed light from shop signs and skylights', feats: 'galleries on several levels, escalators, hanging signs, crowds of silhouettes, a big window to space', cams: ['balcony', 'high', 'wide'], height: 75, lens: 30, focus: 'center' },
            hangar: { desc: 'enormous ship hangar bay with parked spacecraft', mood: 'industrial, echoing, tense', light: 'hard floodlights, hazard stripes, steam in the beams', feats: 'landing pads, gantry cranes, fuel hoses, a large bay door open to space, docked ships', cams: ['low', 'worm', 'wide'], height: 15, lens: 10, focus: 'deep' },
            workshop: { desc: 'a ship repair platform floating in open space, seen from directly above', mood: 'industrial, focused', light: 'bright even work lamps, well lit', feats: 'riveted steel platform plates, two floodlights on brackets outside the platform edges, stars and faint nebula all around', cams: ['high'], height: 100, lens: 60, focus: 'center' },
            shop: { desc: 'cramped trading shop interior, a cosy market stall', mood: 'warm, intimate, mysterious', light: 'warm pools of light from lamps and glowing wares, dark corners', feats: 'shelves full of goods, a counter with a shopkeeper silhouette, hanging cables, price signs, crates', cams: ['detail', 'door', 'corner'], height: 45, lens: 55, focus: 'left' },
            craft: { desc: 'crafting workshop full of tools and half-built machines', mood: 'focused, hot, creative', light: 'sparks and welding glare, orange workbench lamps', feats: 'workbenches, anvil or fabricator, tool walls, robotic arm, scattered parts, a half-built module', cams: ['corner', 'iso', 'side'], height: 60, lens: 45, focus: 'right' },
            upgrade: { desc: 'upgrade bay where a ship is dismantled and rebuilt in a gantry', mood: 'technical, expectant, clean', light: 'cold white scanning beams from above, projected blueprints', feats: 'a ship held in a gantry, holographic schematics, lifting rails, parts racks', cams: ['towering', 'high', 'low'], height: 55, lens: 20, focus: 'center' },
            travel: { desc: 'navigation bridge with a star map and big forward windows', mood: 'quiet, awe, vast', light: 'soft glow of star map and consoles, starlight through windows', feats: 'a holographic galaxy map, helm consoles, a huge panoramic window, a planet or nebula outside', cams: ['window', 'pano', 'fish'], height: 40, lens: 20, focus: 'deep' },
            explorations: { desc: 'exploration briefing room with maps and mission boards', mood: 'strategic, dim, anticipating', light: 'projector light cones, a lit table in a dark room', feats: 'a big table map, mission boards with notes, planet models, a screen wall, a chair ring', cams: ['high', 'iso', 'cutaway'], height: 85, lens: 40, focus: 'low' },
            profiles: { desc: 'crew quarters and pilot lounge', mood: 'personal, quiet, lived-in', light: 'soft lamp light, a window with a glowing planet, evening feel', feats: 'bunks, lockers, personal items, posters, a table with cups, a small viewport', cams: ['corner', 'door', 'side'], height: 40, lens: 55, focus: 'right' },
            vista: { desc: 'open space view of a station, planet and a ship', mood: 'epic, silent, grand', light: 'rim light from a nearby sun', feats: 'station in the middle distance, giant planet, small ship', cams: ['wide', 'pano', 'low'], height: 50, lens: 30, focus: 'left' }
        };
    }
    /** Extra, faction-only settings: sliders / dropdowns / one colour, each with the prompt words it adds. */
    static EXTRAS() {
        const amount = (v, none, few, lots) => (v < 15 ? '' : v < 50 ? few : v < 80 ? lots : 'extremely ' + lots);
        return {
            machine: [
                { key: 'term', label: 'TERMINATOR FEEL', type: 'range', def: 60, fmt: (v) => (v < 20 ? 'off' : v < 50 ? 'a hint' : v < 80 ? 'strong' : 'full war machine'), words: (st) => (st.term > 80 ? 'post-apocalyptic machine war factory, Skynet-style, brushed steel and soot, red scanning lights, cold hostile atmosphere' : st.term > 50 ? 'Skynet-style machine stronghold, brushed steel, red scanner lights' : st.term > 20 ? 'hint of a hostile machine war base' : '') },
                { key: 'endo', label: 'ENDOSKELETONS', type: 'range', def: 45, fmt: (v) => (v < 15 ? 'none' : v < 50 ? 'a few' : v < 80 ? 'many' : 'hundreds'), words: (st) => (st.endo < 15 ? '' : (st.endo > 80 ? 'hundreds of ' : st.endo > 50 ? 'many ' : 'a few ') + ({ rows: 'chrome endoskeletons standing dormant in rows', pile: 'piles of scrapped chrome endoskeletons', line: 'chrome endoskeletons hanging on an assembly line', skulls: 'chrome endoskeleton skulls', walkers: 'inactive chrome endoskeleton soldiers with plasma rifles', parts: 'loose endoskeleton limbs and heads in bins' })[st.endoMode]) },
                { key: 'endoMode', label: 'ENDOSKELETON SETUP', type: 'select', def: 'rows', options: [['rows', 'Dormant in rows'], ['pile', 'Scrap piles'], ['line', 'On an assembly line'], ['skulls', 'Skulls only'], ['walkers', 'Inactive soldiers'], ['parts', 'Spare parts in bins']], words: () => '' },
                { key: 'optics', label: 'RED OPTICS', type: 'range', def: 55, fmt: (v) => (v < 15 ? 'none' : v < 50 ? 'a few' : 'many'), words: (st) => (st.optics < 15 ? '' : (st.optics > 50 ? 'many ' : 'a few ') + 'glowing ' + 'COLOR(colOptic)' + ' optic sensors in the dark') },
                { key: 'colOptic', label: 'OPTIC COLOUR', type: 'colour', def: '#ff2a1a', words: () => '' },
                { key: 'hk', label: 'HUNTER-KILLERS', type: 'range', def: 30, fmt: (v) => (v < 15 ? 'none' : v < 50 ? 'a few' : 'swarm'), words: (st) => (st.hk < 15 ? '' : (st.hk > 50 ? 'a swarm of ' : 'a few ') + 'hunter-killer drones with searchlights hovering') },
                { key: 'war', label: 'WAR DAMAGE', type: 'range', def: 40, fmt: (v) => v + '%', words: (st) => (st.war > 70 ? 'scorched, shot-up walls, rubble, burning fires and thick smoke' : st.war > 35 ? 'bullet scars, scorch marks and smoke' : '') },
                { key: 'lasers', label: 'LASER GRIDS', type: 'range', def: 30, fmt: (v) => (v < 15 ? 'none' : v + '%'), words: (st) => (st.lasers > 60 ? 'dense red laser grids and scanning beams' : st.lasers > 15 ? 'red scanning laser beams' : '') }
            ],
            voidborn: [
                { key: 'bloom', label: 'BLOSSOMS', type: 'range', def: 55, fmt: (v) => (v < 15 ? 'none' : v < 50 ? 'a few' : v < 80 ? 'many' : 'everywhere'), words: (st) => amount(st.bloom, '', 'a few glowing alien blossoms', 'many glowing alien blossoms') },
                { key: 'bloomType', label: 'BLOSSOM TYPE', type: 'select', def: 'lotus', options: [['lotus', 'Luminous lotus'], ['orchid', 'Strange orchids'], ['thorn', 'Thorny dark roses'], ['cap', 'Glowing mushroom caps'], ['jelly', 'Floating jellyfish blooms'], ['lily', 'Giant lilies'], ['bell', 'Hanging bell flowers'], ['star', 'Star-shaped crystal flowers']], words: (st) => st.bloom >= 15 ? ({ lotus: 'luminous lotus-like blossoms', orchid: 'strange orchid blooms', thorn: 'thorny dark rose blooms', cap: 'glowing mushroom caps', jelly: 'floating jellyfish-like blooms', lily: 'giant lilies', bell: 'hanging bell-shaped flowers', star: 'star-shaped crystal flowers' })[st.bloomType] : '' },
                { key: 'bloomPlace', label: 'BLOSSOMS GROW ON', type: 'select', def: 'walls', options: [['walls', 'Walls'], ['ceiling', 'Ceiling (hanging)'], ['floor', 'Floor like a meadow'], ['pillars', 'Pillars and ribs'], ['water', 'Dark water surface']], words: (st) => st.bloom >= 15 ? ({ walls: 'growing on the walls', ceiling: 'hanging from the ceiling', floor: 'carpeting the floor like a meadow', pillars: 'wrapped around pillars and ribs', water: 'floating on dark water' })[st.bloomPlace] : '' },
                { key: 'colBloom', label: 'BLOSSOM COLOUR', type: 'colour', def: '#ff7ae0', words: (st) => st.bloom >= 15 ? 'blossoms in ' + 'COLOR(colBloom)' : '' },
                { key: 'growth', label: 'OVERGROWTH', type: 'range', def: 45, fmt: (v) => v + '%', words: (st) => (st.growth > 70 ? 'architecture swallowed by thick vines and moss' : st.growth > 35 ? 'creeping vines and moss' : '') },
                { key: 'veins', label: 'PULSING VEINS', type: 'range', def: 55, fmt: (v) => v + '%', words: (st) => (st.veins > 70 ? 'dense glowing veins across every surface' : st.veins > 35 ? 'glowing veins on the walls' : '') },
                { key: 'crystals', label: 'CRYSTALS', type: 'range', def: 40, fmt: (v) => v + '%', words: (st) => (st.crystals > 70 ? 'large violet crystal clusters everywhere' : st.crystals > 35 ? 'violet crystal clusters' : '') },
                { key: 'spores', label: 'SPORES', type: 'range', def: 45, fmt: (v) => v + '%', words: (st) => (st.spores > 70 ? 'thick clouds of drifting glowing spores' : st.spores > 35 ? 'drifting glowing spores' : '') },
                { key: 'bone', label: 'BONE <> FLESH', type: 'range', def: 50, fmt: (v) => (v < 34 ? 'all flesh' : v < 67 ? 'mixed' : 'all bone'), words: (st) => (st.bone < 34 ? 'soft fleshy tissue, no bone' : st.bone > 66 ? 'pale bone and ribs, little flesh' : '') },
                { key: 'cocoons', label: 'COCOONS', type: 'range', def: 35, fmt: (v) => (v < 15 ? 'none' : v < 50 ? 'a few' : v < 80 ? 'many' : 'a whole hive'), words: (st) => (st.cocoons < 15 ? '' : (st.cocoons > 80 ? 'a whole hive of ' : st.cocoons > 50 ? 'many ' : 'a few ') + 'translucent cocoons ' + ({ ceiling: 'hanging from the ceiling', walls: 'embedded in the walls like honeycomb', floor: 'in nests on the floor', pillars: 'wrapped around pillars', everywhere: 'hanging and embedded everywhere' })[st.cocoonPlace] + ', each holding ' + ({ humans: 'a captive human silhouette', pilots: 'a captive pilot in a flight suit', ships: 'a captured small ship', aliens: 'a captive alien creature', unknown: 'a vague unidentifiable shape', skeletons: 'a half-dissolved skeleton', mixed: 'different captives' })[st.cocoonHold] + ' glimpsed through the membrane') },
                { key: 'cocoonHold', label: 'CAPTIVES', type: 'select', def: 'humans', options: [['humans', 'Human silhouettes'], ['pilots', 'Pilots in flight suits'], ['ships', 'Captured small ships'], ['aliens', 'Other alien creatures'], ['unknown', 'Unidentifiable shapes'], ['skeletons', 'Half-dissolved skeletons'], ['mixed', 'Mixed']], words: () => '' },
                { key: 'cocoonPlace', label: 'COCOONS ARE', type: 'select', def: 'ceiling', options: [['ceiling', 'Hanging from the ceiling'], ['walls', 'Embedded in the walls'], ['floor', 'In nests on the floor'], ['pillars', 'Wrapped around pillars'], ['everywhere', 'Everywhere']], words: () => '' },
                { key: 'colCocoon', label: 'COCOON GLOW', type: 'colour', def: '#9d7bff', words: (st) => (st.cocoons >= 15 ? 'cocoons glowing from inside in ' + 'COLOR(colCocoon)' : '') },
                { key: 'alien', label: 'ALIENNESS', type: 'range', def: 70, fmt: (v) => (v < 30 ? 'earthlike' : v < 65 ? 'strange' : 'utterly alien'), words: (st) => (st.alien > 80 ? 'utterly alien non-euclidean architecture, impossible geometry, chitinous plates, tentacle-like columns, membranes, nothing familiar from earth' : st.alien > 55 ? 'strange alien architecture, chitin, membranes and tentacle-like columns, unfamiliar shapes' : st.alien > 30 ? 'faintly alien shapes' : '') },
                { key: 'eyes', label: 'WATCHING EYES', type: 'range', def: 45, fmt: (v) => (v < 15 ? 'none' : v < 50 ? 'a few' : v < 80 ? 'many' : 'hundreds'), words: (st) => (st.eyes < 15 ? '' : (st.eyes > 80 ? 'hundreds of ' : st.eyes > 50 ? 'many ' : 'a few ') + ({ cluster: 'clusters of small eyes', cyclops: 'giant single eyes', stalk: 'eyes on stalks', slit: 'eyelid slits opening in the walls', compound: 'compound insect-like eyes', star: 'tiny eyes like stars', pupil: 'slit-pupil reptilian eyes', closed: 'closed sleeping eyes about to open' })[st.eyeType]) },
                { key: 'eyeType', label: 'EYE TYPE', type: 'select', def: 'cluster', options: [['cluster', 'Clusters of small eyes'], ['cyclops', 'Giant single eyes'], ['stalk', 'Eyes on stalks'], ['slit', 'Eyelid slits in the walls'], ['compound', 'Compound insect eyes'], ['star', 'Tiny eyes like stars'], ['pupil', 'Slit-pupil eyes'], ['closed', 'Closed, about to open']], words: () => '' },
                { key: 'eyePlace', label: 'EYES ARE', type: 'select', def: 'walls', options: [['walls', 'In the walls'], ['ceiling', 'In the ceiling'], ['floor', 'On the floor'], ['dark', 'Hidden in the dark background'], ['blossom', 'In the blossoms'], ['crystal', 'Inside crystals'], ['everywhere', 'Everywhere']], words: (st) => (st.eyes < 15 ? '' : ({ walls: 'eyes set into the walls', ceiling: 'eyes in the ceiling looking down', floor: 'eyes on the floor looking up', dark: 'eyes glowing in the dark background, watching from afar', blossom: 'an eye in the centre of each blossom', crystal: 'eyes trapped inside crystals', everywhere: 'eyes on every surface' })[st.eyePlace]) },
                { key: 'eyeSize', label: 'EYE SIZE', type: 'range', def: 40, fmt: (v) => (v < 20 ? 'tiny' : v < 45 ? 'small' : v < 70 ? 'large' : v < 90 ? 'huge' : 'gigantic'), words: (st) => (st.eyes < 15 ? '' : st.eyeSize < 20 ? 'tiny pinprick eyes' : st.eyeSize < 45 ? '' : st.eyeSize < 70 ? 'large prominent eyes' : st.eyeSize < 90 ? 'huge eyes the size of doors' : 'gigantic eyes filling whole walls') },
                { key: 'colEye', label: 'EYE COLOUR', type: 'colour', def: '#c8ff3c', words: (st) => (st.eyes >= 15 ? 'glowing ' + 'COLOR(colEye)' + ' eyes' : '') },
            ]
        };
    }

    /** The unmistakable design language of each faction (materials, shapes, culture). */
    static IDENTITY() {
        return {
            terran: { id: 'clean humanist engineering, white and steel hulls with blue holographic glow, rounded rectangular panels, orderly grids, rivets and hazard markings, corporate-naval human culture', light: 'clean white and soft blue light', not: 'no spikes, no organic tissue, no rust' },
            kronax: { id: 'brutal warrior empire, black iron and blood-red metal, massive angular slabs, spikes and chains, forge glow, jagged heavy silhouettes, trophy skulls and war banners, grim battle-scarred industrial brutalism, soot, scorched and dented metal, heavy dark realism', light: 'dim orange forge glow, deep red-black shadows, smoke and embers', not: 'no clean white panels, no soft shapes, no glass, no cartoon, no cute or toy-like shapes, no bright saturated colours, no smiling faces' },
            pirate: { id: 'scavenger outlaw culture, patched mismatched plates, rust and tarps, graffiti, hanging cables, jury-rigged lamps, crooked improvised construction, ragged flags', light: 'warm patchy lamp light and dark corners', not: 'no clean symmetry, no polished surfaces' },
            machine: { id: 'Borg-like collective hive crossed with a Terminator-style machine war factory, dark green-black and brushed-steel industrial interior, dense cabling and conduits, modular cube architecture, regeneration alcoves, chrome endoskeleton parts, red scanner lights and green status lights, exposed pistons and tubes, cold, claustrophobic, utterly inhuman, no organic or decorative shapes', light: 'sickly green glow from slits and status panels, near darkness', not: 'no humans, no windows, no warm colours, no wood, no plants, no decoration, no rust' },
            voidborn: { id: 'utterly alien biomechanical horror-beauty, otherworldly non-human architecture, purple bone-like ribs, chitin plates, flowing curved tissue and membranes, tentacle-like columns, pulsing veins, crystals and alien blossoms, many watching eyes, asymmetric dreamlike geometry, Giger-like', light: 'violet bioluminescent glow in darkness', not: 'no straight metal panels, no rivets, no human furniture' }
        };
    }
    static MOTIFS() {
        return {
            terran: 'clean riveted steel and glass, blue-white lights, orderly engineering',
            kronax: 'brutal scorched red-black armour plating, glowing forge vents, spikes and chains, grim and menacing',
            pirate: 'scavenged rusty plating, jury-rigged cables, warm amber lanterns, clutter',
            machine: 'Borg-style collective: green-black machine hive, cable-choked corridors, cube modules, glowing green lines',
            voidborn: 'purple organic growths, ribbed alien tissue, bioluminescent veins'
        };
    }
    styleOf(fac) {
        if (!this._styles) { try { this._styles = JSON.parse(localStorage.getItem('vf_bde_style_v1') || '{}') || {}; } catch (e) { this._styles = {}; } }
        if (!this._styles[fac]) this._styles[fac] = {};
        const st = this._styles[fac];
        const d = BackdropEditorUI.STYLE_DEFAULTS();
        Object.keys(d).forEach((k) => { if (st[k] == null) st[k] = d[k]; });
        if (st.motif == null) st.motif = BackdropEditorUI.MOTIFS()[fac] || '';
        (BackdropEditorUI.EXTRAS()[fac] || []).forEach((e) => { if (st[e.key] == null) st[e.key] = e.def; });
        if (st._v3 !== 5) {
            st.arch = 0; st.props = 0; st.lighting = 0; st.view = 'auto';
            const oldMotifs = ['cold teal circuitry, geometric panels, pulsing data conduits, no organic shapes', 'brutal red-black armour plating, glowing forge vents, spikes and chains', 'clean riveted steel and glass, blue-white lights, orderly engineering', 'scavenged rusty plating, jury-rigged cables, warm amber lanterns, clutter', 'purple organic growths, ribbed alien tissue, bioluminescent veins'];
            if (st.motif == null || oldMotifs.indexOf(st.motif) >= 0) st.motif = BackdropEditorUI.MOTIFS()[fac] || '';   // faction fitting defaults (earlier values were one-size-fits-all)
            const D = { terran: [25, 40, 30], kronax: [65, 55, 20], pirate: [80, 85, 35], machine: [8, 15, 0], voidborn: [50, 45, 40] }[fac] || [30, 40, 30];
            st.wear = D[0]; st.clutter = D[1]; st.variety = D[2]; st.activity = 'quiet'; st._v3 = 5;
        }
        return st;
    }
    /** Source of the colour profile: the fresh render of this background, else the file that is in the game now. */
    profileSource(kind, fac) {
        const rd = this._rd || {};
        if (rd.raw && rd.rawKey === fac + '/' + kind) return rd.raw;
        if (this.bgKind && this.bgKind !== 'vista') return 'assets/factions/' + fac + '/ui/bg-' + kind + '.png?v=' + (this._rev || 0);
        return '';
    }

    scheduleProfile(kind, fac) {
        clearTimeout(this._profTimer);
        /* colours no longer recolour the render */
    }

    /** The render is used exactly as ComfyUI made it (colours only steer the prompt); nothing is recoloured afterwards. */
    async applyProfileNow(kind, fac) {
        const rd = this._rd;
        if (rd.raw && rd.rawKey === fac + '/' + kind) {
            rd.dataUrl = await this.composeCrest(rd.raw, fac); rd.dataKey = fac + '/' + kind;
            const stage = document.querySelector('#bdControls .bde-stage');
            if (stage) {
                let el = stage.querySelector('.bde-bg');
                if (!el) { el = document.createElement('div'); el.className = 'bde-bg'; stage.appendChild(el); }
                stage.classList.add('has-bg');
                el.style.backgroundImage = 'url("' + rd.dataUrl + '")';
            }
            this.setStatus('Ready · ACCEPT to save as bg-' + kind + '.png');
        }
    }

    async _unusedRecolour(kind, fac) {
        const src = this.profileSource(kind, fac);
        if (!src) return;
        const rd = this._rd;
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
        const st = this.styleOf(fac);
        const bd = this.backdrop();
        const pal = (bd && bd.palettes[fac]) || { hull: '#3A6EA5', edge: '#1a3048', accent: '#7ec8ff' };
        const hex = (h) => { const n = parseInt(String(h).slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
        const sh = hex(st.colShadow || pal.edge), hu = hex(st.colHull || pal.hull), ac = hex(st.colAccent || pal.accent);
        const cv = document.createElement('canvas');
        cv.width = img.naturalWidth; cv.height = img.naturalHeight;
        const cx = cv.getContext('2d', { willReadFrequently: true });
        cx.drawImage(img, 0, 0);
        const im = cx.getImageData(0, 0, cv.width, cv.height), d = im.data;
        const keep = st.keep2 / 100;
        const sat = st.sat / 100, bri = st.bri / 100, mix = st.mix / 100, hr = st.hue * Math.PI / 180;
        const cosH = Math.cos(hr), sinH = Math.sin(hr);
        const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        for (let i = 0; i < d.length; i += 4) {
            let r = d[i], g = d[i + 1], b = d[i + 2];
            const L = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            if (st.profile !== 'natural') {
                const t = Math.min(1, Math.max(0, L));
                let c;
                if (st.profile === 'faction') c = t < 0.5 ? lerp(sh, hu, t * 2) : lerp(hu, ac, (t - 0.5) * 2);
                else if (st.profile === 'tint') c = [hu[0] * t * 1.6, hu[1] * t * 1.6, hu[2] * t * 1.6];
                else c = lerp(sh, ac, t);
                // Keep the render's own hues: the profile only decides the tone (luminance); the original chroma is scaled to it.
                // Grade, don't replace: the render keeps its own hue and chroma, scaled to the profile's tone; only the
                // chroma of the profile colour is added back in proportion to (1 - KEEP ORIGINAL HUE).
                const lm = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255, lo = Math.max(L, 0.03);
                const k = lm / lo, w = 1 - keep;
                const m2 = [Math.min(255, r * k + (c[0] - lm * 255) * w), Math.min(255, g * k + (c[1] - lm * 255) * w), Math.min(255, b * k + (c[2] - lm * 255) * w)];
                r += (m2[0] - r) * mix; g += (m2[1] - g) * mix; b += (m2[2] - b) * mix;
            }
            // hue rotation (YIQ-style), then saturation, then brightness
            const rr = r * (0.299 + 0.701 * cosH + 0.168 * sinH) + g * (0.587 - 0.587 * cosH + 0.330 * sinH) + b * (0.114 - 0.114 * cosH - 0.497 * sinH);
            const gg = r * (0.299 - 0.299 * cosH - 0.328 * sinH) + g * (0.587 + 0.413 * cosH + 0.035 * sinH) + b * (0.114 - 0.114 * cosH + 0.292 * sinH);
            const bb = r * (0.299 - 0.300 * cosH + 1.250 * sinH) + g * (0.587 - 0.588 * cosH - 1.050 * sinH) + b * (0.114 + 0.886 * cosH - 0.203 * sinH);
            const l2 = 0.299 * rr + 0.587 * gg + 0.114 * bb;
            d[i] = Math.max(0, Math.min(255, (l2 + (rr - l2) * sat) * bri));
            d[i + 1] = Math.max(0, Math.min(255, (l2 + (gg - l2) * sat) * bri));
            d[i + 2] = Math.max(0, Math.min(255, (l2 + (bb - l2) * sat) * bri));
        }
        cx.putImageData(im, 0, 0);
        rd.dataUrl = cv.toDataURL('image/png');
        rd.dataKey = fac + '/' + kind;
        const stage = document.querySelector('#bdControls .bde-stage');
        if (stage) {
            let el = stage.querySelector('.bde-bg');
            if (!el) { el = document.createElement('div'); el.className = 'bde-bg'; stage.appendChild(el); }
            stage.classList.add('has-bg');
            el.style.backgroundImage = 'url("' + rd.dataUrl + '")';
        }
        this.setStatus('Colour profile applied · ACCEPT to save as bg-' + kind + '.png');
    }

    /** Rough colour name for a hex value (prompts work better with words than with hex codes). */
    colorName(hex) {
        const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
        if (!m) return '';
        const r = parseInt(m[1], 16) / 255, g = parseInt(m[2], 16) / 255, b = parseInt(m[3], 16) / 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
        const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
        let h = 0;
        if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; }
        const tone = l < 0.15 ? 'very dark ' : l < 0.35 ? 'dark ' : l > 0.8 ? 'pale ' : l > 0.62 ? 'light ' : '';
        if (sat < 0.12) return tone + (l < 0.2 ? 'black' : l > 0.8 ? 'white' : 'grey');
        const names = [[15, 'red'], [40, 'orange'], [65, 'yellow'], [95, 'lime green'], [165, 'green'], [195, 'teal'], [255, 'blue'], [290, 'purple'], [335, 'magenta'], [361, 'red']];
        return tone + names.find((n) => h < n[0])[1];
    }
    /** Build the faction crest into a rendered background (only when the CREST toggle is on): it takes on the wall's light and texture. */
    async composeCrest(dataUrl, fac) {
        const st = this.styleOf(fac);
        if (!st.crest) return dataUrl;
        const load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
        let crest;
        try { crest = await load('assets/factions/' + fac + '/ui/emblem-hi.png?v=' + (this._rev || 0)); } catch (e) { crest = null; }
        if (!crest) { try { crest = await load('assets/factions/' + fac + '/ui/emblem.png'); } catch (e) { return dataUrl; } }
        const base = await load(dataUrl);
        const W = base.naturalWidth, H = base.naturalHeight;
        const cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        const cx = cv.getContext('2d', { willReadFrequently: true });
        cx.imageSmoothingEnabled = false;
        cx.drawImage(base, 0, 0);
        // size / position
        const PS = 2;                                    // crest pixels are as coarse as the picture's pixels
        const w = Math.max(8, Math.round(W * st.crestSize / 100 / PS) * PS);
        const h = Math.max(8, Math.round(w * crest.naturalHeight / crest.naturalWidth / PS) * PS);
        const m = Math.round(W * 0.04);
        const P = { top: [(W - w) / 2, m], center: [(W - w) / 2, (H - h) / 2], left: [m, (H - h) / 2], right: [W - w - m, (H - h) / 2], tl: [m, m], tr: [W - w - m, m], bl: [m, H - h - m], br: [W - w - m, H - h - m] }[st.crestPos] || [m, m];
        let x0 = Math.round(P[0] / PS) * PS, y0 = Math.round(P[1] / PS) * PS;
        // crest at the picture's own pixel size
        const small = document.createElement('canvas');
        small.width = w / PS; small.height = h / PS;
        const sx = small.getContext('2d', { willReadFrequently: true });
        sx.imageSmoothingEnabled = true;
        sx.drawImage(crest, 0, 0, small.width, small.height);
        const cpx = sx.getImageData(0, 0, small.width, small.height);
        // The emblem files carry their own dark backdrop square: key it out from the edges (flood fill on the background colour).
        {
            const sw = small.width, sh2 = small.height, d = cpx.data;
            const c0 = [d[0], d[1], d[2]], seen = new Uint8Array(sw * sh2), stk = [];
            const near = (i) => d[i + 3] < 40 || (Math.abs(d[i] - c0[0]) + Math.abs(d[i + 1] - c0[1]) + Math.abs(d[i + 2] - c0[2])) < 60;
            const push = (x, y) => { if (x < 0 || y < 0 || x >= sw || y >= sh2) return; const k = y * sw + x; if (seen[k] || !near(k * 4)) return; seen[k] = 1; stk.push(k); };
            for (let x = 0; x < sw; x++) { push(x, 0); push(x, sh2 - 1); }
            for (let y = 0; y < sh2; y++) { push(0, y); push(sw - 1, y); }
            while (stk.length) { const k = stk.pop(), x = k % sw, y = (k / sw) | 0; push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1); }
            for (let k = 0; k < sw * sh2; k++) if (seen[k]) d[k * 4 + 3] = 0;
        }
        const up = document.createElement('canvas');
        up.width = w; up.height = h;
        const ux = up.getContext('2d', { willReadFrequently: true });
        ux.imageSmoothingEnabled = false;
        // AUTO: find a calm, flat patch of the picture (a wall) instead of a fixed spot
        let X0 = x0, Y0 = y0;
        if (st.crestPos === 'auto') {
            const g = cx.getImageData(0, 0, W, H).data, step = Math.max(PS * 4, 8);
            const lumAt = (x, y) => { const i = (y * W + x) * 4; return 0.299 * g[i] + 0.587 * g[i + 1] + 0.114 * g[i + 2]; };
            let best = null;
            const bw = st.crestMode === 'banner' ? Math.round(w * 1.35) : w, bh = st.crestMode === 'banner' ? Math.round(h * 2.1) : h;
            for (let yy = Math.round(H * 0.04); yy + bh < H * 0.86; yy += step) {
                for (let xx = Math.round(W * 0.04); xx + bw < W * 0.96; xx += step) {
                    let sum = 0, sq = 0, k = 0;
                    for (let py = yy; py < yy + bh; py += 4) for (let px = xx; px < xx + bw; px += 4) { const l = lumAt(px, py); sum += l; sq += l * l; k++; }
                    const mean = sum / k, v = sq / k - mean * mean;
                    const cxn = Math.abs((xx + bw / 2) / W - 0.5);
                    const score = v + (mean < 45 ? 1500 : 0) + (mean > 215 ? 600 : 0) + (st.crestMode === 'banner' ? 0 : cxn * 60) + (yy / H) * 80;
                    if (!best || score < best.s) best = { s: score, x: xx, y: yy };
                }
            }
            if (best) { X0 = Math.round((best.x + (st.crestMode === 'banner' ? (bw - w) / 2 : 0)) / PS) * PS; Y0 = Math.round((best.y + (st.crestMode === 'banner' ? h * 0.35 : 0)) / PS) * PS; }
        }
        if (st.crestMode === 'banner') {
            // a hanging cloth banner in the faction colour that carries the crest (a real object of the scene)
            const palB = this.backdrop() && this.backdrop().palettes[fac] ? this.backdrop().palettes[fac].hull : '#555555';
            const hb = [parseInt(palB.slice(1, 3), 16), parseInt(palB.slice(3, 5), 16), parseInt(palB.slice(5, 7), 16)];
            const bw = Math.round(w * 1.35 / PS) * PS, bh = Math.round(h * 2.1 / PS) * PS;
            const bx = Math.round((X0 + w / 2 - bw / 2) / PS) * PS, by = Math.max(0, Math.round((Y0 - h * 0.35) / PS) * PS);
            const wallB = cx.getImageData(bx, by, bw, bh);
            let br = 0, bg2 = 0, bb = 0, bn = 0;
            for (let i = 0; i < wallB.data.length; i += 4) { br += wallB.data[i]; bg2 += wallB.data[i + 1]; bb += wallB.data[i + 2]; bn++; }
            const wl = (0.299 * br + 0.587 * bg2 + 0.114 * bb) / bn / 255;
            const lightK = Math.max(0.45, Math.min(1.25, 0.5 + wl));
            // contact shadow on the wall
            cx.fillStyle = 'rgba(0,0,0,0.35)'; cx.fillRect(bx + PS * 2, by + PS * 2, bw, bh);
            const notch = Math.round(bw * 0.25 / PS) * PS;
            for (let yy = 0; yy < bh; yy += PS) {
                for (let xx = 0; xx < bw; xx += PS) {
                    const fromBottom = bh - yy;
                    if (fromBottom < notch && Math.abs(xx - bw / 2) < (notch - fromBottom) * (bw / 2 / notch)) continue;   // swallowtail
                    const fold = 0.86 + 0.14 * Math.sin(xx / PS * 0.85 + yy / PS * 0.05);
                    const edge = (xx < PS * 2 || xx >= bw - PS * 2 || fromBottom < PS * 2) ? 0.65 : 1;
                    const r = hb[0] * 0.75 * fold * edge * lightK, g = hb[1] * 0.75 * fold * edge * lightK, b = hb[2] * 0.75 * fold * edge * lightK;
                    cx.fillStyle = 'rgb(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(b) + ')';
                    cx.fillRect(bx + xx, by + yy, PS, PS);
                }
            }
            cx.fillStyle = 'rgb(' + Math.round(70 * lightK) + ',' + Math.round(62 * lightK) + ',' + Math.round(55 * lightK) + ')';
            cx.fillRect(bx - PS * 2, by, bw + PS * 4, PS * 3);   // the rod it hangs from
        }
        x0 = X0; y0 = Y0;
        // wall behind it: average colour and light
        const wall = cx.getImageData(x0, y0, w, h);
        let ar = 0, ag = 0, ab = 0, n = 0;
        for (let i = 0; i < wall.data.length; i += 4) { ar += wall.data[i]; ag += wall.data[i + 1]; ab += wall.data[i + 2]; n++; }
        ar /= n; ag /= n; ab /= n;
        const aL = Math.max(20, 0.299 * ar + 0.587 * ag + 0.114 * ab);
        const mode = st.crestMode || 'wall', op = st.crestOpacity / 100;
        // the crest scaled up (nearest) so each pixel matches the picture's pixel grid
        const cpUp = document.createElement('canvas'); cpUp.width = small.width; cpUp.height = small.height;
        const cpx2 = cpUp.getContext('2d'); cpx2.putImageData(cpx, 0, 0);
        ux.drawImage(cpUp, 0, 0, w, h);
        const cr = ux.getImageData(0, 0, w, h);
        const out = cx.createImageData(w, h);
        const acc = this.backdrop() && this.backdrop().palettes[fac] ? this.backdrop().palettes[fac].accent : '#ffffff';
        const ac = [parseInt(acc.slice(1, 3), 16), parseInt(acc.slice(3, 5), 16), parseInt(acc.slice(5, 7), 16)];
        // plaque / shadow first
        if (mode === 'plaque') {
            cx.fillStyle = 'rgba(' + Math.round(ar * 0.25) + ',' + Math.round(ag * 0.25) + ',' + Math.round(ab * 0.25) + ',0.85)';
            cx.fillRect(x0 - PS * 3, y0 - PS * 3, w + PS * 6, h + PS * 6);
            cx.strokeStyle = 'rgba(' + Math.round(ar * 1.3) + ',' + Math.round(ag * 1.3) + ',' + Math.round(ab * 1.3) + ',0.7)';
            cx.lineWidth = PS; cx.strokeRect(x0 - PS * 3, y0 - PS * 3, w + PS * 6, h + PS * 6);
        }
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const i = (y * w + x) * 4, a = cr.data[i + 3] / 255;
                if (a < 0.5) continue;                                         // hard pixel edge like the rest of the picture
                const bl = 0.299 * wall.data[i] + 0.587 * wall.data[i + 1] + 0.114 * wall.data[i + 2];
                const light = Math.max(0.55, Math.min(1.5, bl / aL));          // the wall's light and texture shows through
                let r = cr.data[i], g = cr.data[i + 1], b = cr.data[i + 2];
                if (mode === 'glow') { r = r * 0.4 + ac[0] * 0.6; g = g * 0.4 + ac[1] * 0.6; b = b * 0.4 + ac[2] * 0.6; r = Math.min(255, r * 1.3); g = Math.min(255, g * 1.3); b = Math.min(255, b * 1.3); }
                else if (mode === 'engraved') { const L = 0.299 * r + 0.587 * g + 0.114 * b; const k = (L / 255 - 0.4) * 0.7; r = ar * (1 + k); g = ag * (1 + k); b = ab * (1 + k); }
                else {
                    // painted / cast onto the wall: the wall's own texture and light carry through, the crest only tints it
                    const Lc = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
                    const gray = 0.299 * r + 0.587 * g + 0.114 * b;
                    const tr = gray + (r - gray) * 0.55, tg = gray + (g - gray) * 0.55, tb = gray + (b - gray) * 0.55;       // muted crest colour
                    const edge = (x === 0 || y === 0 || x === w - 1 || y === h - 1 || cr.data[i - 4 + 3] < 128 || cr.data[i + 4 + 3] < 128 || cr.data[i - w * 4 + 3] < 128 || cr.data[i + w * 4 + 3] < 128);
                    const wr = wall.data[i], wg = wall.data[i + 1], wb = wall.data[i + 2];
                    const body = (0.42 + Lc * 0.85) * (edge ? 0.62 : 1);                                                      // worn, darker edges
                    r = (wr * body) * 0.55 + tr * light * 0.45 * (edge ? 0.7 : 1);
                    g = (wg * body) * 0.55 + tg * light * 0.45 * (edge ? 0.7 : 1);
                    b = (wb * body) * 0.55 + tb * light * 0.45 * (edge ? 0.7 : 1);
                    // weathering: chipped specks, more at the edges
                    const hsh = Math.sin((x * 12.9898 + y * 78.233) * 43758.5453) % 1;
                    if (Math.abs(hsh) < (edge ? 0.28 : 0.07)) { r = wr; g = wg; b = wb; }
                }                const o = mode === 'engraved' ? 0.9 : op;
                out.data[i] = Math.max(0, Math.min(255, wall.data[i] + (r - wall.data[i]) * o));
                out.data[i + 1] = Math.max(0, Math.min(255, wall.data[i + 1] + (g - wall.data[i + 1]) * o));
                out.data[i + 2] = Math.max(0, Math.min(255, wall.data[i + 2] + (b - wall.data[i + 2]) * o));
                out.data[i + 3] = 255;
            }
        }
        // soft contact shadow / glow under the crest
        const sh = document.createElement('canvas'); sh.width = w; sh.height = h;
        const shx = sh.getContext('2d'); shx.putImageData(out, 0, 0);
        const layer = document.createElement('canvas'); layer.width = W; layer.height = H;
        const lx = layer.getContext('2d'); lx.imageSmoothingEnabled = false;
        if (mode === 'glow') { cx.save(); cx.shadowColor = 'rgba(' + ac.join(',') + ',0.9)'; cx.shadowBlur = PS * 8; cx.drawImage(sh, x0, y0); cx.restore(); }
        else if (mode !== 'engraved') { cx.save(); cx.shadowColor = 'rgba(0,0,0,0.35)'; cx.shadowBlur = PS; cx.shadowOffsetX = PS; cx.shadowOffsetY = PS; cx.drawImage(sh, x0, y0); cx.restore(); }
        cx.drawImage(sh, x0, y0);
        return cv.toDataURL('image/png');
    }

    /** Give the room its own good view (a camera from its list, its height / lens / focus with a little jitter). */
    applyRoomView(kind, fac) {
        const st = this.styleOf(fac);
        if (st.vary) { this.rollCamera(fac); return; }
        const room = st.roomLook ? BackdropEditorUI.ROOMS()[kind] : null;
        if (!room) return;
        const pick = (a) => a[Math.floor(Math.random() * a.length)];
        const j = (v, d) => Math.max(0, Math.min(100, v + Math.round((Math.random() * 2 - 1) * d / 5) * 5));
        st.camera = pick(room.cams);
        st.height = j(room.height, 15);
        st.lens = j(room.lens, 15);
        st.focus = Math.random() < 0.7 ? room.focus : pick(['center', 'left', 'right', 'deep']);
        st.tilt = 0;
        this.saveStyle();
    }

    /** Faction-only controls (EXTRAS): defaults are filled in styleOf, the prompt words are added in composePrompt. */
    extraControls(fac, st, C, sl, dd, colRow, refresh) {
        const list = BackdropEditorUI.EXTRAS()[fac] || [];
        return list.map((e) => {
            if (e.type === 'range') return sl('fac', e.label, 0, 100, 5, e.key, e.fmt);
            if (e.type === 'select') return dd('fac', e.label, e.key, e.options);
            return colRow(e.label, e.key, e.def);
        });
    }

    /** Roll a new perspective: camera type, height, lens, tilt and focal point. */
    rollCamera(fac) {
        const st = this.styleOf(fac);
        const pick = (a) => a[Math.floor(Math.random() * a.length)];
        st.camera = pick(['wide', 'corridor', 'pano', 'cutaway', 'low', 'worm', 'ceiling', 'towering', 'high', 'iso', 'door', 'side', 'detail', 'corner', 'fish', 'window', 'balcony']);
        st.height = pick([5, 20, 50, 75, 95]);
        st.lens = pick([5, 25, 50, 75, 95]);
        st.tilt = Math.random() < 0.25 ? pick([-15, -10, 10, 15]) : 0;
        st.focus = pick(['center', 'left', 'right', 'deep', 'low']);
        this.saveStyle();
    }
    saveStyle() { try { localStorage.setItem('vf_bde_style_v1', JSON.stringify(this._styles || {})); } catch (e) { /* not kept */ } }
    composePrompt(kind, fac) {
        const st = this.styleOf(fac);
        const bd = this.backdrop();
        const pal = (bd && bd.palettes[fac]) || { hull: '#3A6EA5', edge: '#1a3048', accent: '#7ec8ff' };
        const LOOK = { pixel: 'crisp pixel art, limited palette', painterly: 'painterly pixel art, rich shading', dither: 'retro dithered pixel art', flat: 'flat shaded pixel art, bold shapes', noir: 'dark moody pixel art, deep shadows' };
        const CAM = { worm: "worm's-eye view from the floor looking up, ceiling converging above", ceiling: 'camera on the floor pointing straight up at the ceiling', towering: 'looking up from the ground at a towering structure', low: 'low angle looking up', high: 'high angle looking down on the room', iso: 'isometric diorama view', door: 'seen through a doorway', side: 'flat side cross-section view', detail: 'close-up of a detailed area', corner: 'corner view, two walls meeting', fish: 'fisheye lens, curved perspective', window: 'looking out of a large window from inside', balcony: 'from a balcony overlooking the hall', wide: 'wide establishing shot', corridor: 'one-point perspective down a deep corridor', pano: 'ultra-wide panorama', cutaway: 'interior cutaway view' };
        const fo = BackdropEditorUI.FAC_OPTS()[fac];
        const idn = BackdropEditorUI.IDENTITY()[fac];
        const room = BackdropEditorUI.ROOMS()[kind];
        const useRoom = st.roomLook && room;
        const lvl = (v, lo, mid, hi) => (v < 30 ? lo : v > 70 ? hi : mid);
        const nm = (c, dflt) => this.colorName(c || dflt);
        const P = [];
        if (kind === 'main') {
            // MAIN BG: a neutral deep-space view of the faction's galaxy, no rooms, buildings or characters
            const GAL = {
                terran: 'calm blue-white nebula, a bright spiral galaxy core, distant blue planets and moons, clean star fields',
                kronax: 'dark smoldering red-black nebula, drifting ash and ember clouds, scorched lava worlds, a dim dying red giant, grim and ominous, mature realistic space',
                pirate: 'dusty amber nebula, dense asteroid fields, scattered debris clouds, distant rust-coloured planets',
                machine: 'cold cyan-green nebula, sharp geometric dust lanes, faint grid-like star patterns, distant dark planets',
                voidborn: 'violet and magenta nebula with luminous spores drifting in the void, glowing teal gas filaments, distant organic planets'
            };
            const bright2 = st.light > 70 ? 'bright, luminous' : st.light < 30 ? 'dark, moody' : '';
            P.push((bright2 ? bright2 + ' ' : '') + (LOOK[st.look] || LOOK.pixel) + ', wide space landscape, 16:9, empty open space');
            P.push('neutral view into the ' + fac + ' home galaxy: ' + (GAL[fac] || 'nebula and star fields'));
            P.push('no buildings, no interiors, no rooms, no ships, no characters, no text, quiet darker centre so a game screen stays readable');
            P.push('dominant colours: ' + [nm(st.colHull, pal.hull) + ' main clouds', nm(st.colAccent, pal.accent) + ' accents', nm(st.colShadow, pal.edge) + ' shadows', nm(st.colLight, pal.accent) + ' stars and glow'].join(', '));
            if (st.haze > 70) P.push('thick nebula gas'); else if (st.haze < 15) P.push('clear space, crisp stars');
            if (st.contrast > 70) P.push('high contrast'); else if (st.contrast < 25) P.push('low contrast, soft');
            if (st.detail >= 8) P.push('highly detailed'); else if (st.detail <= 3) P.push('simple shapes');
            if (st.extra && st.extra.trim()) P.push(st.extra.trim());
            return P.filter(Boolean).join('. ');
        }
        // WORKSHOP: the work area under the ship in the wizard, strictly seen from straight above (no perspective controls)
        if (kind === 'workshop') {
            P.push((LOOK[st.look] || LOOK.pixel) + ', top-down game background, 16:9, orthographic bird\'s-eye view from directly above, camera pointing straight down at the floor, flat 2D layout, no perspective, no horizon, no walls seen from the side');
            P.push(room.desc + (idn && st.factionPower >= 20 ? ', built in the ' + fac + ' style: ' + idn.id : ', ' + fac + ' faction'));
            P.push(room.feats + ', all seen from above, placed along the edges');
            P.push('empty octagonal assembly platform with a yellow hazard rim in the middle, nothing standing on it, no ships, no vehicles, no characters, no text, no UI');
            P.push('bright, well lit, medium-light floor');
            P.push('dominant colours: ' + [nm(st.colHull, pal.hull) + ' floor', nm(st.colAccent, pal.accent) + ' accents', nm(st.colShadow, pal.edge) + ' shadows'].join(', '));
            if (st.extra && st.extra.trim()) P.push(st.extra.trim());
            return P.filter(Boolean).join('. ');
        }
        // 1 style + frame
        const captives = fac === 'voidborn' && st.cocoons >= 15;
        const endo = fac === 'machine' && st.endo >= 15;
        const bright = st.light > 70 ? 'bright, well lit' : st.light < 30 ? 'dark, moody' : '';
        P.push((bright ? bright + ' ' : '') + (LOOK[st.look] || LOOK.pixel) + ', environment concept art, 16:9, ' + (captives ? 'no free-standing characters, only captives sealed inside cocoons' : endo ? 'no humans, only inactive machine bodies' : 'empty scene without characters') + ', no text, no UI');
        // 2 room + faction (the two things that decide what the picture is)
        P.push((useRoom ? room.desc : kind) + (idn && st.factionPower >= 20 ? ', built in the ' + fac + ' style: ' + idn.id : ', ' + fac + ' faction'));
        if (st.motif && (st.factionPower < 20 || st.motif !== (BackdropEditorUI.MOTIFS()[fac] || ''))) P.push(st.motif);   // the stock motif is already part of the faction style
        // 3 view
        const view = [CAM[st.camera]];
        if (st.height < 30) view.push('camera near the floor'); else if (st.height > 70) view.push('camera high above');
        if (st.lens < 30) view.push('ultra wide-angle, strong perspective'); else if (st.lens > 70) view.push('telephoto, compressed perspective');
        if (st.tilt) view.push('dutch angle');
        view.push(({ center: 'centred composition', left: 'focal point on the left third', right: 'focal point on the right third', deep: 'leading lines to a far vanishing point', low: 'large foreground object with depth behind' })[st.focus]);
        P.push(view.filter(Boolean).join(', '));
        // 4 mood + light
        const light = [useRoom && ('mood ' + room.mood), useRoom && (idn && st.factionPower >= 60 ? idn.light : room.light), fo && fo.lighting[st.lighting] && fo.lighting[st.lighting][1]].filter(Boolean);
        // LIGHT: the overall brightness (this slider was not part of the prompt at all before)
        let lightL = Array.from(new Set(light));
        if (st.light > 70) { lightL = lightL.filter((t) => !/dark|dim|shadow/i.test(t)); lightL.unshift(st.light > 88 ? 'very brightly lit, high-key lighting, strong light fills the whole room, almost no dark areas' : 'brightly lit, high-key lighting, well illuminated room, clearly visible details'); }
        else if (st.light < 30) lightL.unshift(st.light < 15 ? 'very dark, low-key lighting, deep black shadows, only a few small light sources' : 'dim, moody low-key lighting');
        if (lightL.length) P.push(lightL.join(', '));
        // 5 things in the picture
        const ex = (BackdropEditorUI.EXTRAS()[fac] || []).map((e) => { const w = e.words && e.words(st); return w ? w.replace(/COLOR\((\w+)\)/g, (m, k) => this.colorName(st[k])) : ''; }).filter(Boolean);
        const things = [useRoom && room.feats, ex.length && ex.join(', '), fo && fo.arch[st.arch] && fo.arch[st.arch][1], fo && fo.props[st.props] && fo.props[st.props][1]].filter(Boolean);
        if (things.length) P.push(things.join(', '));
        // 6 colours (defaults come from the faction palette, so they always reach the prompt)
        const cols = [nm(st.colHull, pal.hull) + ' main surfaces', nm(st.colAccent, pal.accent) + ' accents', nm(st.colShadow, pal.edge) + ' shadows', nm(st.colLight, pal.accent) + ' lamps and glow'];
        P.push('dominant colours: ' + cols.join(', '));
        if (st.variety >= 20) P.push('objects and props in other colours (' + [st.colObj1 || '#d9534f', st.colObj2 || '#f0c040', st.colObj3 || '#4f9fd9'].map((c) => this.colorName(c)).join(', ') + ')' + (st.variety >= 60 ? ', every object its own colour' : ', a few colour accents'));
        // 7 modifiers only when they say something
        const mods = [];
        if (st.wear < 25) mods.push('pristine, clean'); else if (st.wear > 70) mods.push('ruined, decayed, worn');
        else if (st.wear > 45) mods.push('worn, used');
        if (st.clutter < 25) mods.push('sparse, uncluttered'); else if (st.clutter > 70) mods.push('densely cluttered');
        if (st.scale < 25) mods.push('cramped tight space'); else if (st.scale > 70) mods.push('vast cavernous space');
        if (st.haze > 70) mods.push('heavy volumetric haze'); else if (st.haze < 15) mods.push('clear air');
        if (st.contrast > 70) mods.push('high contrast'); else if (st.contrast < 25) mods.push('low contrast, soft');
        if (st.detail >= 8) mods.push('highly detailed'); else if (st.detail <= 3) mods.push('simple shapes');
        if (st.depth >= 4) mods.push('strong foreground, midground and background layers');
        const act = ({ busy: 'signs of crew activity', alert: 'red alert lighting', damaged: 'battle damaged, sparks and debris' })[st.activity];
        if (act) mods.push(act);
        const win = ({ planet: 'a window showing a planet', stars: 'a window showing stars', nebula: 'a window showing a nebula' })[st.view];
        if (win && (!useRoom || /window|viewport/.test(room.feats + room.desc))) mods.push(win);
        if (st.emblem) mods.push(fac === 'machine' ? 'glowing machine glyphs and identification codes on the walls' : fac + ' banners and insignia on the walls');
        if (mods.length) P.push(mods.join(', '));
        if (fac === 'kronax') P.push('mature, grim, gritty and menacing, dark desaturated tones, realistic heavy materials, battle-worn, not cartoonish, not childish, no toy-like shapes');
        if (idn && st.factionPower >= 40) P.push(idn.not);
        if (st.extra && st.extra.trim()) P.push(st.extra.trim());
        return P.filter(Boolean).join('. ');
    }


    setStatus(t) { const n = document.getElementById('bdStatus'); if (n) n.textContent = t; }

    setIndicators(bridgeOk, comfyOk) {
        const set = (id, ok, label) => { const el = document.getElementById(id); if (!el) return; el.dataset.state = ok ? 'online' : 'offline'; el.title = label + ' ' + (ok ? 'online' : 'offline'); };
        set('bdBridgeInd', bridgeOk, 'Asset bridge');
        set('bdComfyInd', comfyOk, 'ComfyUI');
        const st = document.getElementById('bdComfyStart'); if (st) st.hidden = !!comfyOk;
        const op = document.getElementById('bdComfyOpen'); if (op) op.hidden = !comfyOk;
    }

    async refreshComfyStatus() {
        try {
            const h = await assetGenClient.health();
            this.setIndicators(!!(h && h.ok), !!(h && h.ok && h.comfy));
            if (this._rd && (this._rd.busy || (this._batch && this._batch.running))) return;
            if (!h || h.ok === false) { this.setStatus('Bridge offline · ' + ((h && h.error) || '')); return; }
            this.setStatus(h.comfy ? 'Bridge OK · ComfyUI OK · ready' : 'Bridge OK · ComfyUI offline · press START COMFYUI');
        } catch (e) { this.setIndicators(false, false); this.setStatus('Bridge unreachable'); }
        if (this.isOpen() && !this._healthTimer) this._healthTimer = setInterval(() => { if (this.isOpen()) this.refreshComfyStatus(); else { clearInterval(this._healthTimer); this._healthTimer = 0; } }, 8000);
    }

    async startComfy() {
        this.setStatus('Starting ComfyUI…');
        try {
            let h = await assetGenClient.health(true);
            if (!h || h.ok === false) { await assetGenClient.startBridgeViaDevServer(); h = await assetGenClient.health(true); }
            await assetGenClient.startComfy();
            this.setStatus('ComfyUI starting… (can take a minute)');
            for (let i = 0; i < 40; i++) {
                await new Promise((r) => setTimeout(r, 2000));
                const c = await assetGenClient.comfyStatus().catch(() => null);
                if (c && (c.running || c.online || c.ready)) { this.setStatus('ComfyUI running.'); return; }
            }
            this.setStatus('ComfyUI did not answer yet.');
        } catch (e) { this.setStatus(String(e && e.message || e)); }
    }

    async runRender(prompt, kind, fac) {
        const rd = this._rd;
        if (rd.busy) return;
        rd.busy = true;
        this.setStatus('Rendering via ComfyUI…');
        this.applyRoomView(kind, fac);
        if (prompt === this._lastAuto) { prompt = this.composePrompt(kind, fac); this._lastAuto = prompt; const pb = document.querySelector('#bdControls .bde-prompt-main'); if (pb) pb.value = prompt; }   // untouched: follow the new view; hand-edited: keep
        const stopDenoise = this.startDenoise();
        const poll = 0;
        try {
            const entry = { type: 'backdrop', id: 'bd-' + fac + '-' + kind, filenamePrefix: 'backdrops/vf_' + fac + '_' + kind, promptSuffix: prompt, size: 640 };
            const sty = this.styleOf(fac);
            const res = await assetGenClient.generate(entry, { prompt, prependStyle: false, mode: 'scene', colorMode: true, size: 640, genSize: sty.genSize, steps: sty.steps, colors: sty.colors, seed: sty.seed >= 0 ? sty.seed : undefined, outWidth: 640, outHeight: 360 });
            rd.stagingId = res.stagingId; rd.raw = res.previewDataUrl; rd.rawKey = fac + '/' + kind;
            await this.applyProfileNow(kind, fac);
            if (this.styleOf(fac).autosave) { await this.acceptRender(kind, fac); return; }
            this.setStatus('Ready · seed ' + res.seed + ' · ACCEPT to save as bg-' + kind + '.png');
        } catch (e) { this.setStatus(String(e && e.message || e)); }
        finally { stopDenoise(); rd.busy = false; }
    }

    /** Live denoise view in the preview stage: moving static that thins out per step, the sampler's preview frames and a step bar (same look as the Asset Generator). */
    startDenoise(host, label) {
        const stage = host || document.querySelector('#bdControls .bde-stage');
        if (!stage || typeof assetGenClient === 'undefined' || !assetGenClient.progress) return () => {};
        const box = document.createElement('div');
        box.className = 'bde-denoise';
        box.innerHTML = '<div class="ag-denoise"><div class="ag-denoise-frame"><img class="ag-denoise-img" alt="" hidden><canvas class="ag-denoise-noise" width="160" height="90"></canvas></div><div class="ag-denoise-bar"><i></i></div><span class="ag-denoise-txt">starting…</span></div>';
        stage.appendChild(box);
        const img = box.querySelector('.ag-denoise-img'), bar = box.querySelector('.ag-denoise-bar i'), txt = box.querySelector('.ag-denoise-txt'), noise = box.querySelector('canvas');
        const nx = noise.getContext('2d'), px = nx.createImageData(noise.width, noise.height);
        const paint = () => { const d = px.data; for (let i = 0; i < d.length; i += 4) { d[i] = d[i + 1] = d[i + 2] = (Math.random() * 256) | 0; d[i + 3] = 255; } nx.putImageData(px, 0, 0); };
        paint();
        const nt = setInterval(paint, 90);
        let alive = true, started = false, lastSeq = -1, url = null, timer = 0;
        const tick = async () => {
            if (!alive) return;
            try {
                const p = await assetGenClient.progress();
                if (!alive) return;
                if (!started) started = !p.max || p.value < p.max;
                if (started && p.max) {
                    bar.style.width = Math.round(100 * p.value / p.max) + '%';
                    if (!img.hidden) noise.style.opacity = String(Math.max(0, 0.75 * (1 - p.value / p.max)));
                    txt.textContent = 'denoise step ' + p.value + ' / ' + p.max;
                    this.setStatus((label || 'Rendering') + ' · denoise step ' + p.value + ' / ' + p.max);
                }
                if (started && p.hasPreview && p.seq !== lastSeq) {
                    lastSeq = p.seq;
                    const u = await assetGenClient.progressPreviewUrl();
                    if (u && alive) { img.src = u; img.hidden = false; if (url) URL.revokeObjectURL(url); url = u; }
                }
            } catch (e) { /* bridge busy */ }
            if (alive) timer = setTimeout(tick, 250);
        };
        tick();
        return () => { alive = false; clearTimeout(timer); clearInterval(nt); if (url) URL.revokeObjectURL(url); box.remove(); };
    }

    /** While a package renders: switch the big preview to another background without rebuilding the list (progress stays visible). */
    showPreviewOnly(id, card) {
        this.bgKind = id;
        this._batchLook = true;
        this.saveSel();
        document.querySelectorAll('#bdNav .bde-bg-card').forEach((c) => c.classList.toggle('ag-on', c === card));
        const stage = document.querySelector('#bdControls .bde-stage');
        if (!stage) return;
        stage.querySelectorAll('.bde-bg, .bde-denoise').forEach((n) => n.remove());
        if (id === 'vista') { stage.classList.remove('has-bg'); return; }
        const th = card && card.querySelector('.bde-bg-thumb');
        const img = document.createElement('div');
        img.className = 'bde-bg';
        img.style.backgroundImage = (th && th.style.backgroundImage) || '';
        stage.appendChild(img);
        stage.classList.add('has-bg');
    }

    /** Preview: wheel = zoom at the cursor, drag = pan, double-click = fit; a few seconds after the last move it glides back to fit-all. */
    attachZoom(stage) {
        const S = { z: 1, x: 0, y: 0, timer: 0, drag: null };
        const apply = () => {
            stage.style.setProperty('--bz', String(S.z));
            stage.style.setProperty('--bx', S.x + 'px');
            stage.style.setProperty('--by', S.y + 'px');
            stage.classList.toggle('is-zoomed', S.z > 1.001);
        };
        const clamp = () => {
            const w = stage.clientWidth, h = stage.clientHeight;
            S.x = Math.min(0, Math.max(w - w * S.z, S.x));
            S.y = Math.min(0, Math.max(h - h * S.z, S.y));
        };
        const fit = () => {
            stage.classList.add('is-fitting');
            S.z = 1; S.x = 0; S.y = 0; apply();
            setTimeout(() => stage.classList.remove('is-fitting'), 600);
        };
        const later = () => { clearTimeout(S.timer); if (S.z > 1.001) S.timer = setTimeout(fit, 4000); };
        stage.addEventListener('wheel', (e) => {
            if (e.defaultPrevented) return;
            e.preventDefault();
            stage.classList.remove('is-fitting');
            const r = stage.getBoundingClientRect();
            const mx = e.clientX - r.left, my = e.clientY - r.top;
            const nz = Math.min(8, Math.max(1, S.z * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
            S.x = mx - (mx - S.x) * (nz / S.z);
            S.y = my - (my - S.y) * (nz / S.z);
            S.z = nz; clamp(); apply(); later();
        }, { passive: false });
        stage.addEventListener('pointerdown', (e) => {
            if (e.defaultPrevented) {
                clearTimeout(S.timer);
                return;
            }
            if (S.z <= 1.001 || e.button !== 0) return;
            stage.classList.remove('is-fitting');
            S.drag = { x: e.clientX - S.x, y: e.clientY - S.y };
            stage.setPointerCapture(e.pointerId);
            stage.classList.add('is-panning');
        });
        stage.addEventListener('pointermove', (e) => {
            if (!S.drag) return;
            S.x = e.clientX - S.drag.x; S.y = e.clientY - S.drag.y;
            clamp(); apply(); later();
        });
        const end = () => { S.drag = null; stage.classList.remove('is-panning'); later(); };
        stage.addEventListener('pointerup', end);
        stage.addEventListener('pointercancel', end);
        stage.addEventListener('dblclick', fit);
        apply();
    }

    batchState() {
        return this._batch || (this._batch = { kinds: [], all: false, save: true, running: false, cancel: false });
    }

    /** Selection of the thumbnail grid and the PACKAGE card are the same list. */
    setSelected(kinds) {
        const bs = this.batchState();
        bs.kinds = kinds.filter((k) => k !== 'vista');
        document.querySelectorAll('#bdControls .bde-batch-chk input').forEach((cb) => { cb.checked = bs.kinds.indexOf(cb.parentNode.textContent.trim().toLowerCase()) >= 0; });
        document.querySelectorAll('#bdNav .bde-bg-card').forEach((c) => {
            const on = bs.kinds.indexOf(c.dataset.kind) >= 0;
            c.classList.toggle('is-picked', on);
            const cb = c.querySelector('.bde-pick'); if (cb) cb.checked = on;
        });
        const n = document.querySelector('#bdNav .bde-bulk-run');
        if (n) n.textContent = 'RENDER SELECTED (' + bs.kinds.length + ')';
    }

    async runBatch() {
        const bs = this._batch, rd = this._rd;
        if (!bs || bs.running || (rd && rd.busy)) return;
        const facs = bs.all ? ['terran', 'kronax', 'pirate', 'machine', 'voidborn'] : [(this.previewAs && this.previewAs !== 'base') ? this.previewAs : (document.documentElement.getAttribute('data-vf-faction') || 'terran')];
        const jobs = [];
        facs.forEach((fac) => bs.kinds.forEach((kind) => { if (kind !== 'vista') jobs.push([fac, kind]); }));
        if (!jobs.length) { this.setStatus('Nothing selected for the package.'); return; }
        bs.running = true; bs.cancel = false; this._batchLook = false;
        let done = 0, failed = 0;
        for (const [fac, kind] of jobs) {
            if (bs.cancel) break;
            const tag = (done + failed + 1) + '/' + jobs.length + ' · ' + fac.toUpperCase() + ' · ' + kind.toUpperCase();
            this.setStatus('Package ' + tag + ' · rendering…');
            // The thumbnail of this background shows the denoising live (the list follows the faction being rendered).
            if (this.previewAs !== fac) { this.previewAs = fac; this.saveSel(); this.renderNav(); }
            const card = document.querySelector('#bdNav .bde-bg-card[data-kind="' + kind + '"]');
            const thumb = card && card.querySelector('.bde-bg-thumb');
            if (card) { card.classList.add('is-rendering'); try { card.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ } }
            const stopThumb = thumb ? this.startDenoise(thumb, 'Package ' + tag) : () => {};
            // The big preview shows the same denoising as long as it looks at this background.
            const bigStage = document.querySelector('#bdControls .bde-stage');
            const stopBig = (bigStage && (!this._batchLook || this.bgKind === kind)) ? this.startDenoise(bigStage, 'Package ' + tag) : () => {};
            if (bigStage && !this._batchLook) { this.bgKind = kind; }
            const stopDenoise = () => { stopThumb(); stopBig(); };
            try {
                const st = this.styleOf(fac);
                this.applyRoomView(kind, fac);
                const prompt = this.composePrompt(kind, fac);
                const entry = { type: 'backdrop', id: 'bd-' + fac + '-' + kind, filenamePrefix: 'backdrops/vf_' + fac + '_' + kind, promptSuffix: prompt, size: 640 };
                const res = await assetGenClient.generate(entry, { prompt, prependStyle: false, mode: 'scene', colorMode: true, size: 640, genSize: st.genSize, steps: st.steps, colors: st.colors, seed: st.seed >= 0 ? st.seed : undefined, outWidth: 640, outHeight: 360 });
                res.previewDataUrl = await this.composeCrest(res.previewDataUrl, fac);
                if (bs.save) {
                    await assetGenClient.writePng('assets/factions/' + fac + '/ui/bg-' + kind + '.png', res.previewDataUrl);
                    this._rev = Date.now();
                    await this.refreshGameArt(fac, kind);
                }
                stopDenoise();
                if (thumb) thumb.style.backgroundImage = 'url("' + res.previewDataUrl + '")';
                if (card) { card.classList.remove('is-rendering'); card.classList.add('is-done'); }
                const stage = document.querySelector('#bdControls .bde-stage');
                if (stage && (this.bgKind === kind || !this._batchLook)) {
                    let el = stage.querySelector('.bde-bg');
                    if (!el) { el = document.createElement('div'); el.className = 'bde-bg'; stage.appendChild(el); }
                    stage.classList.add('has-bg');
                    el.style.backgroundImage = 'url("' + res.previewDataUrl + '")';
                }
                done++;
            } catch (e) {
                failed++;
                if (bs.cancel) break;
                this.setStatus('Package ' + tag + ' failed: ' + String(e && e.message || e));
                await new Promise((r) => setTimeout(r, 1500));
            } finally { stopDenoise(); if (card) card.classList.remove('is-rendering'); }
        }
        bs.running = false;
        this.setStatus('Package ' + (bs.cancel ? 'cancelled' : 'finished') + ' · ' + done + ' rendered' + (failed ? ', ' + failed + ' failed' : '') + (bs.save ? ' and saved' : ''));
        if (bs.save) this.renderNav();
    }

    /** The game paints these files through CSS url()s without a revision: refresh the browser cache entry and repaint what shows them. */
    async refreshGameArt(fac, kind) {
        const url = 'assets/factions/' + fac + '/ui/bg-' + kind + '.png';
        try { await fetch(url, { cache: 'reload' }); } catch (e) { /* offline */ }
        try {
            const img = new Image();
            await new Promise((res) => { img.onload = res; img.onerror = res; img.src = url + '?v=' + Date.now(); });
        } catch (e) { /* ignore */ }
        try { if (typeof window.vfRepaintBackdrops === 'function') await window.vfRepaintBackdrops(); } catch (e) { /* ignore */ }
        try {
            const sm = typeof startScreenManager !== 'undefined' ? startScreenManager : null;
            if (sm && sm._stationBackdrop && sm._stationBackdrop.draw) sm._stationBackdrop.draw(sm._stationBackdrop._faction, sm._stationBackdrop._tier, sm._stationBackdrop._seed, sm._stationBackdrop._lastFrameT);
        } catch (e) { /* ignore */ }
    }

    async acceptRender(kind, fac) {
        const rd = this._rd;
        if (!rd || !rd.dataUrl || rd.dataKey !== fac + '/' + kind) { this.setStatus('Nothing to save yet - press RENDER (or change the colour profile of the current background) first.'); return; }
        const path = 'assets/factions/' + fac + '/ui/bg-' + kind + '.png';
        this.setStatus('Saving ' + path + '…');
        try {
            // writePng keeps the colours; /api/accept would turn everything but portraits grayscale.
            await assetGenClient.writePng(path, rd.dataUrl);
            this._rev = Date.now();
            await this.refreshGameArt(fac, kind);
            this.setStatus('Saved ' + path + ' · the game cache is refreshed; if a screen still shows the old picture, reload the game (F5).');
            this.bgKind = kind; this.saveSel();
            this.renderNav();
            const stage = document.querySelector('#bdControls .bde-stage');
            const bg = stage && stage.querySelector('.bde-bg');
            if (bg) bg.style.backgroundImage = 'url("' + rd.dataUrl + '")';
        } catch (e) {
            this.setStatus('Save failed: ' + String(e && e.message || e) + (/unreachable|fetch/i.test(String(e && e.message)) ? ' (asset bridge not running?)' : ''));
        }
    }

    /** Left list: whose station the preview shows. */
    renderNav() {
        const nav = document.getElementById('bdNav');
        if (!nav) return;
        nav.innerHTML = '';
        const title = document.createElement('div');
        title.className = 'de-section-title';
        title.textContent = 'PREVIEW AS';
        const list = document.createElement('div');
        list.id = 'bdList';
        list.className = 'bde-fac-tabs';
        const COL = { base: '#9fd6ff', terran: '#7ec8ff', kronax: '#ff7a4a', pirate: '#d4a84a', machine: '#50e0a8', voidborn: '#f09cff' };
        [['base', 'MY PILOT'], ['terran', 'TERRAN'], ['kronax', 'KRONAX'], ['pirate', 'PIRATE'], ['machine', 'MACHINE'], ['voidborn', 'VOIDBORN']].forEach(([id, label]) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'bde-fac-tab' + (this.previewAs === id ? ' ag-on' : '');
            b.style.setProperty('--ag-faction-color', COL[id]);
            b.title = label;
            b.setAttribute('aria-label', label);
            const emblem = (id !== 'base' && typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml)
                ? iconRenderer.imgHtml('faction' + id.charAt(0).toUpperCase() + id.slice(1), 24, 'ag-fac-img', COL[id], false) : '';
            if (emblem) b.innerHTML = '<span class="ag-fac-ico">' + emblem + '</span>';
            else b.textContent = id === 'base' ? 'ME' : label.slice(0, 3);
            b.addEventListener('click', () => {
                if (this._batch && this._batch.running) { this.setStatus('Package is rendering: the faction follows the render. Pick a background to switch the preview.'); return; }
                this.previewAs = id;
                this.saveSel();
                const bd = this.backdrop();
                if (bd) bd.hover(id === 'base' ? null : { id: 'bd-preview-' + id, name: label, faction: id });
                this.renderNav();
                this._rd && (this._rd.manual = false);
                this.render();
            });
            list.appendChild(b);
        });
        const bgTitle = document.createElement('div');
        bgTitle.className = 'de-section-title';
        bgTitle.textContent = 'BACKGROUND';
        const bgList = document.createElement('div');
        bgList.id = 'bdBgList';
        bgList.className = 'bde-bg-grid';
        const thumbFac = (this.previewAs && this.previewAs !== 'base') ? this.previewAs : (document.documentElement.getAttribute('data-vf-faction') || 'terran');
        [['vista', 'STATION VISTA (LIVE)'], ['main', 'MAIN BG (BEHIND SCREEN)'], ['menu', 'MENU'], ['station', 'STATION'], ['hangar', 'HANGAR'], ['workshop', 'WORKSHOP (TOP-DOWN)'], ['shop', 'SHOP'], ['craft', 'CRAFT'], ['upgrade', 'UPGRADE'], ['travel', 'TRAVEL'], ['explorations', 'EXPLORATIONS'], ['profiles', 'PROFILES']].forEach(([id, label]) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'bde-bg-card' + ((this.bgKind || 'vista') === id ? ' ag-on' : '') + (id !== 'vista' && this.batchState().kinds.indexOf(id) >= 0 ? ' is-picked' : '');
            b.dataset.kind = id;
            const th = document.createElement('span');
            th.className = 'bde-bg-thumb';
            if (id === 'vista') th.classList.add('is-live');
            th.style.backgroundImage = 'url("assets/factions/' + thumbFac + '/ui/bg-' + id + '.png?v=' + (this._rev || 0) + '")' + (id === 'vista' ? ', radial-gradient(circle at 30% 70%, #4a3a9a 0 22%, transparent 23%), radial-gradient(circle at 65% 35%, #2f8f6b 0 9%, transparent 10%)' : '');
            const lb = document.createElement('span');
            lb.className = 'bde-bg-label';
            lb.textContent = label;
            b.append(th, lb);
            if (id !== 'vista') {
                const pick = document.createElement('input');
                pick.type = 'checkbox'; pick.className = 'bde-pick'; pick.title = 'Include in bulk render';
                pick.checked = this.batchState().kinds.indexOf(id) >= 0;
                let shift = false;
                pick.addEventListener('click', (e) => { e.stopPropagation(); shift = e.shiftKey; });
                pick.addEventListener('change', () => {
                    const ORDER = ['main', 'menu', 'station', 'hangar', 'workshop', 'shop', 'craft', 'upgrade', 'travel', 'explorations', 'profiles'];
                    let k = this.batchState().kinds.filter((x) => x !== id);
                    if (shift && pick.checked && this._anchor && ORDER.indexOf(this._anchor) >= 0) {
                        const a = Math.min(ORDER.indexOf(this._anchor), ORDER.indexOf(id)), z = Math.max(ORDER.indexOf(this._anchor), ORDER.indexOf(id));
                        k = Array.from(new Set(k.concat(ORDER.slice(a, z + 1))));
                    } else if (pick.checked) k.push(id);
                    this._anchor = id;
                    this.setSelected(k);
                });
                b.appendChild(pick);
            }
            b.addEventListener('click', (e) => {
                // Shift = range from the last clicked card, Ctrl / Cmd = add or remove one; neither switches the preview.
                const ORDER = ['main', 'menu', 'station', 'hangar', 'workshop', 'shop', 'craft', 'upgrade', 'travel', 'explorations', 'profiles'];
                if ((e.shiftKey || e.ctrlKey || e.metaKey) && id !== 'vista') {
                    const bs = this.batchState();
                    if (e.shiftKey) {
                        const from = ORDER.indexOf(this._anchor), to = ORDER.indexOf(id);
                        const a = from < 0 ? to : Math.min(from, to), z = from < 0 ? to : Math.max(from, to);
                        const range = ORDER.slice(a, z + 1);
                        this.setSelected(Array.from(new Set(bs.kinds.concat(range))));
                    } else {
                        this.setSelected(bs.kinds.indexOf(id) >= 0 ? bs.kinds.filter((x) => x !== id) : bs.kinds.concat(id));
                        this._anchor = id;
                    }
                    return;
                }
                if (id !== 'vista') this._anchor = id;
                if (this._batch && this._batch.running) { this.showPreviewOnly(id, b); return; }   // the package keeps rendering; only the preview switches
                this.bgKind = id; this.saveSel(); this.applyRoomView(id, thumbFac); if (this._rd) this._rd.manual = false; this.render();
            });
            bgList.appendChild(b);
        });
        const bulk = document.createElement('div');
        bulk.className = 'bde-bulk';
        const ALLK = ['main', 'menu', 'station', 'hangar', 'workshop', 'shop', 'craft', 'upgrade', 'travel', 'explorations', 'profiles'];
        const mk = (label, fn, cls) => { const b = this._button(label, fn, cls); return b; };
        const runB = mk('RENDER SELECTED (' + this.batchState().kinds.length + ')', () => this.runBatch(), 'pe-primary bde-bulk-run');
        bulk.append(mk('ALL (NO VISTA)', () => this.setSelected(ALLK)), mk('NONE', () => this.setSelected([])), runB, mk('CANCEL', () => { const bs = this.batchState(); bs.cancel = true; try { assetGenClient.interrupt(); } catch (e) { /* ignore */ } }));
        const sticky = document.createElement('div');
        sticky.className = 'bde-sticky';
        sticky.append(list, bulk);
        nav.append(sticky, bgTitle, bgList);
        this._buildNavCards(nav);
        nav.querySelectorAll('.de-section-title.ste-collapsed').forEach((t) => { t.nextElementSibling.style.display = 'none'; });
    }

    syncMeta() {
        const bd = this.backdrop();
        const meta = document.getElementById('bdMeta');
        if (!bd || !meta) return;
        const gp = bd._gp();
        meta.textContent = bd.W + '×' + bd.H + (gp > 0 ? ' · gp ' + gp + 'px' : ' · full') + ' · res ' + (Number(bd.devResMult) || 1).toFixed(2) + 'x';
        document.querySelectorAll('#bdControls [data-px]').forEach((b) => b.classList.toggle('pe-primary', gp > 0 && Number(b.dataset.px) === gp));
    }

    save() {
        const bd = this.backdrop();
        if (!bd) return;
        try { localStorage.setItem('vf_backdrop_adjust_v1', JSON.stringify({ adjust: bd.adjust, res: bd.devResMult })); } catch (e) { /* not kept */ }
    }

    _el(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text != null) node.textContent = text;
        return node;
    }

    _button(label, onClick, cls) {
        const b = this._el('button', 'pe-btn' + (cls ? ' ' + cls : ''), label);
        b.type = 'button';
        b.addEventListener('click', onClick);
        return b;
    }

    _slider(label, min, max, step, value, onInput, fmt) {
        const row = this._el('div', 'de-slider-row bde-row');
        const name = this._el('label', 'te-label', label);
        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(min); input.max = String(max); input.step = String(step);
        input.value = String(value);
        const out = this._el('span', 'bde-out', fmt(Number(value)));
        input.addEventListener('input', () => {
            const v = Number(input.value);
            out.textContent = fmt(v);
            onInput(v);
        });
        input.addEventListener('keydown', (e) => e.stopPropagation());
        row.append(name, input, out);
        return row;
    }
}
// Same card and column system as the soundtrack editor (loaded just before this file).
const BDE_SHARED_METHODS = ['cardState', 'saveCardState', '_makeSortable', '_applyCardOrder', '_buildNavCards', '_makeCard',
    '_bindSplitter', '_navTarget', '_makeStrip', '_layoutColumns'];
for (const name of BDE_SHARED_METHODS) BackdropEditorUI.prototype[name] = SoundtrackEditorUI.prototype[name];
const backdropEditorUI = new BackdropEditorUI();
