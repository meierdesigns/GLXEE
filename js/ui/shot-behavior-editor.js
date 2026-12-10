"use strict";

/**
 * Shot Behavior Editor — tweak flight / hitbox / fire cadence per weapon.
 * Open: Dev Mode → Tools → SHOT BEHAVIOR, or Weapons viewer → EDIT BEHAVIOR.
 */
class ShotBehaviorEditorUI {
    constructor() {
        this.visible = false;
        this.returnTo = null;
        this.selectedId = 'laser';
        this.draft = null;
        this._previewBullets = [];
        this._previewAnimId = null;
        this._previewLastTs = 0;
        // Settings of the shared card / column system (see the soundtrack editor).
        this.overlayId = 'shotBehaviorEditorOverlay';
        this.cardsKey = 'vf-sbe-cards-geom';
        this.navKey = 'vf-sbe-nav-geom';
        this.optionCards = ['sb-fire', 'sb-flight', 'sb-volley', 'sb-graphic', 'sb-hitbox'];
        this.optLabel = 'SETTINGS';
        this.mainLabel = 'PREVIEW';
        this._keyHandler = (e) => {
            if (e.key === 'Escape' && this.visible) {
                e.preventDefault();
                this.hide();
            }
        };
    }

    /** The overlay is built at first open: the shared card system loads after this file. */
    init() {}

    /** Borrowed at first open: the soundtrack editor is loaded after this file. */
    _borrowCardSystem() {
        for (const name of ['cardState', 'saveCardState', '_makeSortable', '_applyCardOrder', '_buildNavCards', '_makeCard',
            '_bindSplitter', '_navTarget', '_makeStrip', '_layoutColumns']) {
            ShotBehaviorEditorUI.prototype[name] = SoundtrackEditorUI.prototype[name];
        }
    }

    ensureOverlay() {
        if (document.getElementById('shotBehaviorEditorOverlay')) return;

        const overlay = document.createElement('div');
        overlay.id = 'shotBehaviorEditorOverlay';
        overlay.className = 'difficulty-editor-overlay shot-behavior-editor-overlay hidden';
        overlay.innerHTML = `
            <div class="difficulty-editor-panel">
                <header class="difficulty-editor-header">
                    <h2>SHOT BEHAVIOR</h2>
                    <button type="button" class="de-close" id="sbeX">×</button>
                </header>
                <div class="difficulty-editor-body">
                    <aside class="difficulty-editor-nav" id="sbeTypeSelect"></aside>
                    <main class="difficulty-editor-controls" id="sbeControls"></main>
                </div>
                <footer class="difficulty-editor-footer">
                    <button type="button" class="pe-btn" id="sbeClose">CLOSE</button>
                    <button type="button" class="pe-btn" id="sbeReset">RESET</button>
                    <button type="button" class="pe-btn pe-primary" id="sbeSave">SAVE</button>
                </footer>
            </div>
        `;
        // Preview parts live outside the markup: every rebuild of the cards moves the same nodes in again.
        const parts = document.createElement('div');
        parts.innerHTML = `
            <div class="sbe-pilot" id="sbePilot"></div>
            <div class="pe-preview-viewport" id="sbePreviewViewport"><canvas id="sbePreview" width="240" height="260"></canvas></div>
            <div class="sbe-switch" id="sbeSwitch">
                <button type="button" data-shape="graphic">GRAPHIC</button>
                <button type="button" data-shape="hit" class="on">HITBOX</button>
                <button type="button" class="sbe-zoom" data-zoom="out" title="Zoom out">−</button>
                <button type="button" class="sbe-zoom" data-zoom="fit" title="Reset view">1:1</button>
                <button type="button" class="sbe-zoom" data-zoom="in" title="Zoom in">+</button>
            </div>
            <canvas id="sbeShape" width="240" height="210"></canvas>
            <div class="sbe-hint" id="sbeHint">Hover a setting to preview it.</div>`;
        const [pilot, view, shapeSwitch, shape, hint] = Array.from(parts.children);
        this._parts = { view: [pilot, view], shape: [shapeSwitch, shape], effect: [hint] };
        document.body.appendChild(overlay);
        this._borrowCardSystem();
        this._bindSplitter(overlay.querySelector('.difficulty-editor-body'));
        overlay.querySelector('#sbeTypeSelect').addEventListener('click', (e) => {
            const title = e.target.closest('.de-section-title');
            if (!title) return;
            const closed = title.classList.toggle('ste-collapsed');
            const state = this.cardState();
            state.closed['nav:' + title.parentElement.dataset.card] = closed;
            this.saveCardState(state);
            title.nextElementSibling.style.display = closed ? 'none' : '';
        });
        this.bindShapeDrag(shape);
        shapeSwitch.addEventListener('click', (e) => {
            const zoom = e.target.closest('[data-zoom]');
            if (zoom) {
                if (zoom.dataset.zoom === 'fit') { this._zoom = 6; this._pan = null; }
                else this.setShapeZoom((this._zoom || 6) * (zoom.dataset.zoom === 'in' ? 1.4 : 1 / 1.4));
                return;
            }
            const btn = e.target.closest('[data-shape]');
            if (!btn) return;
            this._shapeMode = btn.dataset.shape;
            shapeSwitch.querySelectorAll('[data-shape]').forEach((x) => x.classList.toggle('on', x === btn));
        });

        overlay.querySelector('#sbeSave').addEventListener('click', () => this.save());
        overlay.querySelector('#sbeReset').addEventListener('click', () => this.reset());
        overlay.querySelector('#sbeClose').addEventListener('click', () => this.hide());
        overlay.querySelector('#sbeX').addEventListener('click', () => this.hide());
        document.addEventListener('keydown', this._keyHandler);
    }

    persistMenuState() {
        if (typeof menuStateManager !== 'undefined' && this.visible) {
            menuStateManager.setScreen('shot-behavior-editor', {
                weaponId: this.selectedId,
                returnTo: this.returnTo
            });
        }
    }

    show(weaponId, fromRestore, options) {
        this.ensureOverlay();
        if (weaponId) this.selectedId = String(weaponId);
        if (options && options.returnTo) this.returnTo = options.returnTo;
        else if (!fromRestore) this.returnTo = null;
        this.loadDraft();
        this.visible = true;
        document.getElementById('shotBehaviorEditorOverlay').classList.remove('hidden');
        this.renderTypeSelect();
        this.renderControls();
        this.pickPilot();
        this.resetPreview();
        this.startPreview();
        // Shot, flash and hit drawing are the game's own: they live in the combat bundle.
        if (window.ensureVfCombat) window.ensureVfCombat(() => {});
        if (!fromRestore) this.persistMenuState();
    }

    hide() {
        this.visible = false;
        this.stopPreview();
        const el = document.getElementById('shotBehaviorEditorOverlay');
        if (el) el.classList.add('hidden');
        const backTo = this.returnTo;
        this.returnTo = null;
        if (backTo === 'weapon-viewer' && typeof weaponViewerUI !== 'undefined') {
            weaponViewerUI.show({ weaponId: this.selectedId });
            return;
        }
        if (typeof menuStateManager !== 'undefined') {
            const container = document.querySelector('.game-container');
            const inGame = container && container.style.display !== 'none';
            menuStateManager.setScreen(inGame ? 'ingame' : 'start');
        }
    }

    loadDraft() {
        if (typeof weaponConfigManager === 'undefined') {
            this.draft = {
                id: this.selectedId,
                name: this.selectedId,
                damage: 10,
                speed: 12,
                cooldown: 250,
                energyCost: 4,
                width: 2,
                height: 12,
                bulletCount: 1,
                spreadAngle: 0,
                bulletSpacing: 4,
                waveAmp: 0,
                pierce: false
            };
            return;
        }
        const w = weaponConfigManager.getWeapon(this.selectedId);
        this.draft = {
            id: w.id,
            name: w.name,
            description: w.description || '',
            damage: w.damage,
            speed: w.speed,
            cooldown: w.cooldown,
            energyCost: w.energyCost,
            width: w.width,
            height: w.height,
            bulletCount: w.bulletCount || 1,
            spreadAngle: w.spreadAngle || 0,
            bulletSpacing: w.bulletSpacing || 4,
            waveAmp: w.waveAmp || 0,
            pierce: !!w.pierce,
            hitWidth: w.hitWidth || null,
            hitHeight: w.hitHeight || null,
            hitX: w.hitX || 0,
            hitY: w.hitY || 0,
            bulletType: w.bulletType,
            iconKey: w.iconKey,
            faction: w.faction,
            lightRadius: w.lightRadius,
            lightIntensity: w.lightIntensity
        };
    }

    renderTypeSelect() {
        const root = document.getElementById('sbeTypeSelect');
        if (!root) return;
        const ids = typeof weaponConfigManager !== 'undefined'
            ? weaponConfigManager.getIds()
            : [this.selectedId];
        // Clustered by weapon type (Dev Library choice, else the shot style): these four fire solid matter, the rest energy.
        const PHYSICAL = ['missile', 'spread', 'burst', 'pierce'];
        const isPhysical = (id) => typeof weaponConfigManager !== 'undefined' && !!weaponConfigManager.getWeaponTypeInfo
            && PHYSICAL.indexOf(weaponConfigManager.getWeaponTypeInfo(id).id) >= 0;
        const groups = {};
        root.innerHTML = '';
        [['energy', 'ENERGY', ids.filter((id) => !isPhysical(id))], ['physical', 'PHYSICAL', ids.filter(isPhysical)]]
            .forEach(([key, title, members]) => {
                if (!members.length) return;
                const head = document.createElement('div');
                head.className = 'de-section-title';
                head.textContent = `${title} · ${members.length}`;
                const list = document.createElement('div');
                list.className = 'sbe-list';
                list.id = 'sbeList-' + key;
                root.append(head, list);
                members.forEach((id) => { groups[id] = list; });
            });
        ids.forEach((id) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pe-planet-btn' + (id === this.selectedId ? ' active' : '');
            const meta = typeof weaponConfigManager !== 'undefined'
                ? weaponConfigManager.getWeapon(id)
                : { name: id };
            const icon = (typeof iconRenderer !== 'undefined' && iconRenderer.weaponImgHtml)
                ? iconRenderer.weaponImgHtml(id, 14, 'cv-ability-icon-img', meta.name)
                : '';
            btn.innerHTML = `${icon} <span>${meta.name || id}</span>`;
            btn.addEventListener('click', () => {
                this.selectedId = id;
                this.loadDraft();
                this.renderTypeSelect();
                this.renderControls();
                this.pickPilot();
                this.resetPreview();
                this.persistMenuState();
            });
            groups[id].appendChild(btn);
        });
        this._buildNavCards(root);
        root.querySelectorAll('.de-section-title.ste-collapsed').forEach((t) => { t.nextElementSibling.style.display = 'none'; });
    }

    renderControls() {
        this._hoverKey = null;
        this._hover = null;
        const root = document.getElementById('sbeControls');
        if (!root || !this.draft) return;
        root.innerHTML = '';
        root.classList.remove('ste-columns');
        // The setting rows are collected here first, then clustered into their cards.
        const bin = document.createElement('div');

        bin.appendChild(this.makeSlider('Speed', this.draft.speed, 1, 24, 0.5, (v) => {
            this.draft.speed = v;
            this.resetPreview();
        }));
        bin.appendChild(this.makeSlider('Damage', this.draft.damage, 1, 28, 1, (v) => {
            this.draft.damage = Math.round(v);
        }));
        bin.appendChild(this.makeSlider('Cooldown ms', this.draft.cooldown, 80, 1200, 10, (v) => {
            this.draft.cooldown = Math.round(v);
        }));
        bin.appendChild(this.makeSlider('Energy', this.draft.energyCost, 0, 12, 1, (v) => {
            this.draft.energyCost = Math.round(v);
        }));
        bin.appendChild(this.makeSlider('Width', this.draft.width, 1, 4, 1, (v) => {
            this.draft.width = Math.round(v);
            this.resetPreview();
        }));
        bin.appendChild(this.makeSlider('Height', this.draft.height, 3, 16, 1, (v) => {
            this.draft.height = Math.round(v);
            this.resetPreview();
        }));
        const hit = this.hitSizeOf(this.draft);
        bin.appendChild(this.makeSlider('Hit W', hit.w, 1, 20, 0.5, (v) => {
            this.draft.hitWidth = v;
            this.resetPreview();
        }));
        bin.appendChild(this.makeSlider('Hit H', hit.h, 1, 24, 0.5, (v) => {
            this.draft.hitHeight = v;
            this.resetPreview();
        }));
        bin.appendChild(this.makeSlider('Hit X', this.draft.hitX || 0, -12, 12, 0.5, (v) => {
            this.draft.hitX = v;
            this.resetPreview();
        }));
        bin.appendChild(this.makeSlider('Hit Y', this.draft.hitY || 0, -12, 12, 0.5, (v) => {
            this.draft.hitY = v;
            this.resetPreview();
        }));
        bin.appendChild(this.makeSlider('Count', this.draft.bulletCount || 1, 1, 8, 1, (v) => {
            this.draft.bulletCount = Math.round(v);
            this.resetPreview();
        }));
        bin.appendChild(this.makeSlider('Spread', this.draft.spreadAngle || 0, 0, 1.2, 0.05, (v) => {
            this.draft.spreadAngle = v;
            this.resetPreview();
        }));
        bin.appendChild(this.makeSlider('Spacing', this.draft.bulletSpacing || 4, 0, 12, 1, (v) => {
            this.draft.bulletSpacing = Math.round(v);
            this.resetPreview();
        }));
        bin.appendChild(this.makeSlider('Wave amp', this.draft.waveAmp || 0, 0, 4, 0.1, (v) => {
            this.draft.waveAmp = v;
            this.resetPreview();
        }));
        bin.appendChild(this.makeToggle('Pierce', !!this.draft.pierce, (v) => {
            this.draft.pierce = v;
        }));
        this.clusterControls(bin, root);
        this.addArtCard(root);
        const state = this.cardState();
        this._makeCard(root, state, 'sb-view', 'FLIGHT VIEW', this._parts.view);
        this._makeCard(root, state, 'sb-shape', 'SHAPE', this._parts.shape);
        this._makeCard(root, state, 'sb-effect', 'EFFECT', this._parts.effect);
        this._applyCardOrder(root, 'main');
        this._layoutColumns(root);
    }

    /** GRAPHIC cluster: the rendered projectile and the way to (re-)render it. */
    addArtCard(root) {
        const box = root.querySelector('.sbe-set[data-set="graphic"] > div');
        if (!box) return;
        const id = this.selectedId;
        const card = document.createElement('div');
        card.className = 'sbe-art';
        card.innerHTML = `<div class="sbe-art-view"><span>NO GRAPHIC YET</span></div>`
            + `<button type="button" class="pe-btn">RENDER IN GRAFIKREN</button>`;
        const img = new Image();
        img.onload = () => card.querySelector('.sbe-art-view').replaceChildren(img);
        img.alt = '';
        img.src = 'assets/shots/sprites/' + encodeURIComponent(id) + '.png?v=' + Date.now();
        card.querySelector('button').addEventListener('click', () => {
            if (typeof assetGenUI === 'undefined') return;
            this.returnTo = null;
            this.hide();
            assetGenUI.show({ type: 'shot', id: id, returnToSettings: false });
        });
        box.appendChild(card);
    }

    /** Move the setting rows into titled clusters (matched by their label). */
    clusterControls(bin, root) {
        const state = this.cardState();
        const rows = {};
        bin.querySelectorAll('.pe-row').forEach((row) => { rows[row.querySelector('label').textContent] = row; });
        [['fire', 'FIRE', ['Damage', 'Cooldown ms', 'Energy', 'Pierce']],
            ['flight', 'FLIGHT', ['Speed', 'Wave amp']],
            ['volley', 'VOLLEY', ['Count', 'Spread', 'Spacing']],
            ['graphic', 'GRAPHIC', ['Width', 'Height']],
            ['hitbox', 'HITBOX', ['Hit W', 'Hit H', 'Hit X', 'Hit Y']]].forEach(([key, title, labels]) => {
            const box = document.createElement('section');
            box.className = 'sbe-set';
            box.dataset.set = key;
            box.innerHTML = '<div></div>';
            labels.forEach((l) => { if (rows[l]) box.lastElementChild.appendChild(rows[l]); });
            this._makeCard(root, state, 'sb-' + key, title, [box]);
        });
    }

    makeToggle(labelText, value, onChange) {
        const row = document.createElement('div');
        row.className = 'pe-row';
        const label = document.createElement('label');
        label.textContent = labelText;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pe-btn' + (value ? ' pe-primary' : '');
        btn.textContent = value ? 'ON' : 'OFF';
        btn.addEventListener('click', () => {
            const next = !value;
            value = next;
            btn.textContent = next ? 'ON' : 'OFF';
            btn.classList.toggle('pe-primary', next);
            onChange(next);
        });
        row.appendChild(label);
        row.appendChild(btn);
        row.addEventListener('pointermove', () => this.showHover(labelText, onChange, !value, value ? 'ON' : 'OFF', value ? 'OFF' : 'ON'));
        row.addEventListener('pointerleave', () => this.clearHover());
        return row;
    }

    makeSlider(labelText, value, min, max, step, onChange) {
        const row = document.createElement('div');
        row.className = 'pe-row';
        const label = document.createElement('label');
        label.textContent = labelText;
        const val = document.createElement('span');
        val.className = 'pe-val';
        const format = (v) => (step < 1 ? Number(v).toFixed(2) : String(Math.round(v)));
        val.textContent = format(value);
        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(min);
        input.max = String(max);
        input.step = String(step);
        input.value = String(value);
        input.addEventListener('input', () => {
            const v = Number(input.value);
            val.textContent = format(v);
            this.clearHover();
            onChange(v);
        });
        // Hovering the track previews the value under the pointer without setting it.
        row.addEventListener('pointermove', (e) => {
            if (e.buttons) return;
            let v = Number(input.value);
            if (e.target === input && input.offsetWidth) {
                const r = Math.max(0, Math.min(1, e.offsetX / input.offsetWidth));
                v = Number((min + Math.round(r * (max - min) / step) * step).toFixed(4));
            }
            this.showHover(labelText, onChange, v, format(input.value), format(v));
        });
        row.addEventListener('pointerleave', () => this.clearHover());
        row.appendChild(label);
        row.appendChild(val);
        row.appendChild(input);
        return row;
    }

    /** The pilot (active one first) whose ship carries this weapon; else a hull that can mount it. */
    pickPilot() {
        const id = this.selectedId;
        const pm = typeof profileManager !== 'undefined' ? profileManager : null;
        const scm = typeof shipConfigManager !== 'undefined' ? shipConfigManager : null;
        const active = pm && pm.getActiveProfile ? pm.getActiveProfile() : null;
        const pilots = pm && pm.getProfiles ? pm.getProfiles() : [];
        pilots.sort((a, b) => Number(!!active && b.id === active.id) - Number(!!active && a.id === active.id));
        let found = null;
        pilots.some((p) => [p.activeShipId].concat(Object.keys(p.shipLoadouts || {})).some((shipId) => {
            const L = shipId && p.shipLoadouts && p.shipLoadouts[shipId];
            if (!L || (L.weaponSlots || L.weapons || []).indexOf(id) < 0) return false;
            found = { shipId, faction: p.faction, pilot: p.name || p.id, active: !!active && p.id === active.id };
            return true;
        }));
        if (!found && scm && scm.configs) {
            const shipId = Object.keys(scm.configs).find((k) => (scm.configs[k].availableWeapons || []).indexOf(id) >= 0);
            if (shipId) found = { shipId, faction: scm.configs[shipId].faction, pilot: null };
        }
        // Fresh from disk: it may just have been rendered.
        if (window.vfShotArt) ['', '_muzzle', '_impact'].forEach((suffix) => window.vfShotArt(id + suffix, true));
        this._pilot = found;
        this._shipImage = null;
        this._shipTop = null;
        this._rocks = [];
        const label = document.getElementById('sbePilot');
        if (!label) return;
        const ship = found && scm ? ((scm.getConfig(found.shipId) || {}).name || found.shipId) : '';
        label.textContent = !found ? 'NO PILOT OR HULL USES THIS WEAPON'
            : found.pilot ? `PILOT ${found.pilot} · ${ship}` : `NO PILOT USES IT · SAMPLE HULL ${ship}`;
    }

    /** The pilot's ship at the bottom of the flight preview (a plain muzzle until its art is there). */
    drawShip(ctx, canvas) {
        const pilot = this._pilot;
        const loader = typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader;
        if (!this._shipImage && pilot && loader && (!loader.isLoaded || loader.isLoaded())
            && typeof shipConfigManager !== 'undefined' && shipConfigManager.getMergedModel) {
            try {
                const model = Object.assign({}, shipConfigManager.getMergedModel(pilot.shipId),
                    { id: pilot.shipId, faction: pilot.faction, factionPreview: true });
                // Equipped parts are only readable for the active pilot.
                if (pilot.active && typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.applyLayoutToModel) {
                    shipLoadoutManager.applyLayoutToModel(model, pilot.shipId);
                    model.faction = pilot.faction;
                }
                const mw = Math.max(1, model.width || 20);
                const mh = Math.max(1, model.height || 16);
                const scale = Math.min(56 / mw, 48 / mh);
                const image = document.createElement('canvas');
                image.width = Math.ceil(mw * scale) + 8;
                image.height = Math.ceil(mh * scale) + 8;
                const ic = image.getContext('2d');
                ic.imageSmoothingEnabled = false;
                loader.renderShip(ic, model, 4, 4, scale, null, 0, { showThrusterGlow: true, allowColorMountSprites: true });
                this._shipImage = image;
                this._shipTop = canvas.height - image.height;
            } catch (e) {
                console.warn('[shot editor] ship preview failed', e);
                this._pilot = null;
            }
        }
        if (this._shipImage) {
            ctx.drawImage(this._shipImage, Math.round((canvas.width - this._shipImage.width) / 2), canvas.height - this._shipImage.height);
            return;
        }
        ctx.fillStyle = '#3a4656';
        ctx.fillRect(canvas.width / 2 - 6, canvas.height - 18, 12, 10);
        ctx.fillStyle = '#7a8a9c';
        ctx.fillRect(canvas.width / 2 - 3, canvas.height - 22, 6, 4);
    }

    /** Hit box in game: the weapon's own values, else the shot's tip. */
    hitSizeOf(src) {
        return {
            w: src.hitWidth || Math.max(2, Number(src.width) || 2),
            h: src.hitHeight || Math.max(3, Math.min(5, Number(src.height) || 8))
        };
    }

    showHover(label, apply, value, nowText, thenText) {
        const key = label + '|' + thenText + '|' + nowText;
        if (this._hoverKey === key || !this.draft) return;
        this._hoverKey = key;
        const real = this.draft;
        this._hover = null;
        this.draft = Object.assign({}, real);
        try {
            apply(value);
        } finally {
            this._hover = this.draft;
            this.draft = real;
        }
        this.resetPreview();
        const hint = document.getElementById('sbeHint');
        if (!hint) return;
        const TEXT = {
            'Damage': 'Damage of each projectile.',
            'Cooldown ms': 'Pause between volleys. Lower fires faster.',
            'Energy': 'Energy used per volley.',
            'Pierce': 'Shots pass through targets instead of stopping.',
            'Speed': 'How fast the projectiles fly.',
            'Wave amp': 'Side-to-side swing of the flight path.',
            'Count': 'Projectiles per volley.',
            'Spread': 'Fan angle between the projectiles.',
            'Spacing': 'Side-by-side distance (only without spread).',
            'Width': 'Drawn width of the shot.',
            'Height': 'Drawn length of the shot.',
            'Hit W': 'Width of the hit box (red outline), independent of the graphic.',
            'Hit H': 'Height of the hit box, measured back from the tip.',
            'Hit X': 'Shifts the hit box left or right.',
            'Hit Y': 'Shifts the hit box: negative ahead of the tip, positive back.'
        };
        const stats = (d) => {
            const perSec = 1000 / Math.max(1, d.cooldown);
            return [d.damage * (d.bulletCount || 1) * perSec, d.energyCost * perSec];
        };
        const was = stats(real), will = stats(this._hover);
        const line = (name, a, b, more) => `<div class="${b === a ? '' : (b > a) === more ? 'up' : 'down'}"><span>${name}</span><b>${a.toFixed(1)} → ${b.toFixed(1)}</b></div>`;
        hint.innerHTML = `<strong>${label}: ${nowText}${thenText !== nowText ? ' → ' + thenText : ''}</strong><p>${TEXT[label] || ''}</p>`
            + line('Damage / s', was[0], will[0], true) + line('Energy / s', was[1], will[1], false);
    }

    clearHover() {
        if (!this._hoverKey) return;
        this._hoverKey = null;
        this._hover = null;
        this.resetPreview();
        const hint = document.getElementById('sbeHint');
        if (hint) hint.textContent = 'Hover a setting to preview it.';
    }

    resetPreview() {
        this._previewBullets = [];
        this._previewAcc = 0;
        this.spawnPreviewVolley();
    }

    spawnPreviewVolley() {
        const d = this._hover || this.draft;
        if (!d) return;
        const canvas = document.getElementById('sbePreview');
        if (!canvas) return;
        const cx = canvas.width / 2;
        const y0 = this._shipTop != null ? this._shipTop : canvas.height - 28;
        const count = Math.max(1, Math.round(d.bulletCount || 1));
        const spread = Number(d.spreadAngle) || 0;
        const spacing = Number(d.bulletSpacing) || 0;
        const spd = Math.max(0.5, Number(d.speed) || 10);
        const w = Math.max(1, Number(d.width) || 2);
        const h = Math.max(3, Number(d.height) || 8);
        const wave = Number(d.waveAmp) || 0;
        const color = (typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getWeaponUiColor)
            ? (weaponConfigManager.getWeaponUiColor(d.id) || '#7ec8ff')
            : '#7ec8ff';
        for (let i = 0; i < count; i++) {
            const t = count === 1 ? 0 : (i / (count - 1)) - 0.5;
            const ang = t * spread * 2;
            const xOff = count > 1 && spread === 0 ? t * spacing * 2 : 0;
            this._previewBullets.push({
                x: cx - w / 2 + xOff,
                y: y0 - h,
                width: w,
                height: h,
                speed: spd * 0.55,
                angle: ang || undefined,
                waveAmp: wave,
                wavePhase: 0,
                type: wave > 0 ? 'wave_beam' : (d.bulletType || 'laser_beam'),
                color
            });
        }
    }

    startPreview() {
        this.stopPreview();
        this._previewLastTs = 0;
        const tick = (ts) => {
            if (!this.visible) return;
            const dt = this._previewLastTs ? Math.min(40, ts - this._previewLastTs) : 16;
            this._previewLastTs = ts;
            this.updatePreview(dt);
            this.drawPreview();
            this._previewAnimId = requestAnimationFrame(tick);
        };
        this._previewAnimId = requestAnimationFrame(tick);
    }

    stopPreview() {
        if (this._previewAnimId) {
            cancelAnimationFrame(this._previewAnimId);
            this._previewAnimId = null;
        }
    }

    updatePreview(dtMs) {
        const sm = (dtMs || 16) / 16.67;
        const canvas = document.getElementById('sbePreview');
        if (!canvas) return;
        this._previewAcc = (this._previewAcc || 0) + dtMs;
        const shown = this._hover || this.draft;
        const cd = Math.max(120, Number(shown && shown.cooldown) || 300);
        if (this._previewAcc >= cd || this._previewBullets.length === 0) {
            this._previewAcc = 0;
            this.spawnPreviewVolley();
        }
        for (let i = this._previewBullets.length - 1; i >= 0; i--) {
            const b = this._previewBullets[i];
            const s = Math.max(0.5, Number(b.speed) || 6) * sm;
            let bdx = 0;
            let bdy = -s;
            if (b.type === 'wave_beam' && b.waveAmp) {
                b.wavePhase = (b.wavePhase || 0) + 0.25 * sm;
                bdx = Math.sin(b.wavePhase) * b.waveAmp * sm;
            } else if (b.angle != null && Number.isFinite(Number(b.angle))) {
                const a = Number(b.angle);
                bdx = Math.sin(a) * s;
                bdy = -Math.cos(a) * s;
            }
            if (Math.abs(bdy) < s * 0.55) {
                bdx = 0;
                bdy = -s;
            }
            b.x += bdx;
            b.y += bdy;
            if (b.y + b.height < 0) this._previewBullets.splice(i, 1);
        }
        this.updateRocks(dtMs, canvas);
    }

    drawPreview() {
        const canvas = document.getElementById('sbePreview');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#07090e';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        this.drawShip(ctx, canvas);
        for (let i = 0; i < this._previewBullets.length; i++) {
            const b = this._previewBullets[i];
            const art = window.vfShotArt && window.vfShotArt(this.selectedId);
            this.drawIngameShot(ctx, art, Math.round(b.x), Math.round(b.y), Math.max(1, b.width), Math.max(1, b.height), b.color);
            // Hitbox outline: centred on the shot, from its tip backwards.
            const hb = this.hitSizeOf(this._hover || this.draft);
            ctx.strokeStyle = 'rgba(255,80,80,0.85)';
            ctx.lineWidth = 1;
            const shift = this._hover || this.draft;
            ctx.strokeRect(Math.round(b.x + b.width / 2 - hb.w / 2 + (shift.hitX || 0)) + 0.5, Math.round(b.y + (shift.hitY || 0)) + 0.5, Math.max(1, hb.w - 1), Math.max(1, hb.h - 1));
        }
        ctx.globalAlpha = 1;
        this.drawRocks(ctx);
        // Impact picture (if rendered) where shots hit.
        const impact = window.vfShotArt && window.vfShotArt(this.selectedId + '_impact');
        this._impacts = (this._impacts || []).filter((hit) => {
            if (impact) ctx.drawImage(impact, Math.round(hit.x - 8), Math.round(hit.y - 8), 16, 16);
            else if (!hit.burst && typeof ParticleSystem !== 'undefined') {
                // No picture: the particle flecks the game spawns on a hit.
                hit.burst = new ParticleSystem();
                hit.burst.createHitParticles(hit.x, hit.y, 5, '#ffb23c');
            }
            if (!impact && hit.burst) { hit.burst.update(); hit.burst.render(ctx); }
            return (hit.left -= 16) > 0;
        });
        this.drawShape();
    }

    /** One shot, enlarged, left of the ship: hit box in red; while hovering, the current size stays as a dashed outline. */
    /** Lower panel: the enlarged shot; graphic and hit box share one spot, anchored at the shot's tip. */
    shapeRect(src, part) {
        const Z = this._zoom || 6;
        const pan = this._pan || { x: 0, y: 0 };
        const cx = 120 + pan.x;
        const top = 105 - 4 * Z + pan.y;
        if (part === 'graphic') {
            const w = Math.max(1, Number(src.width) || 2) * Z;
            return { x: cx - w / 2, y: top, w: w, h: Math.max(3, Number(src.height) || 8) * Z };
        }
        const hit = this.hitSizeOf(src);
        return { x: cx + ((src.hitX || 0) - hit.w / 2) * Z, y: top + (src.hitY || 0) * Z, w: hit.w * Z, h: hit.h * Z };
    }

    /** Zoom the shape view; the middle of the view stays put. */
    setShapeZoom(z) {
        const next = Math.max(3, Math.min(24, z));
        const now = this._zoom || 6;
        const pan = this._pan || { x: 0, y: 0 };
        this._pan = { x: pan.x * next / now, y: pan.y * next / now };
        this._zoom = next;
    }

    /** Drag a corner handle to resize graphic or hit box, drag inside the hit box to move it. */
    bindShapeDrag(canvas) {
        const point = (e) => {
            const r = canvas.getBoundingClientRect();
            const k = Math.min(r.width / canvas.width, r.height / canvas.height) || 1;
            return {
                x: (e.clientX - r.left - (r.width - canvas.width * k) / 2) / k,
                y: (e.clientY - r.top - (r.height - canvas.height * k) / 2) / k
            };
        };
        const targetAt = (p) => {
            if (!this.draft) return null;
            const part = this._shapeMode || 'hit';
            const r = this.shapeRect(this.draft, part);
            if (Math.abs(p.x - r.x - r.w) <= 8 && Math.abs(p.y - r.y - r.h) <= 8) return { part, mode: 'size' };
            const inside = p.x >= r.x - 4 && p.x <= r.x + r.w + 4 && p.y >= r.y - 4 && p.y <= r.y + r.h + 4;
            return part === 'hit' && inside ? { part, mode: 'move' } : null;
        };
        const half = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v * 2) / 2));
        let drag = null;
        canvas.style.touchAction = 'none';
        canvas.addEventListener('pointerdown', (e) => {
            const p = point(e);
            if (e.button !== 0 || !this.draft) return;
            // Empty space drags the view.
            const t = targetAt(p) || { part: null, mode: 'pan' };
            e.preventDefault();
            this.clearHover();
            canvas.setPointerCapture(e.pointerId);
            drag = {
                t, p, pan: this._pan || { x: 0, y: 0 }, hit: this.hitSizeOf(this.draft), x: this.draft.hitX || 0, y: this.draft.hitY || 0,
                w: Number(this.draft.width) || 2, h: Number(this.draft.height) || 8
            };
        });
        canvas.addEventListener('pointermove', (e) => {
            const p = point(e);
            if (!drag) {
                const t = targetAt(p);
                canvas.style.cursor = !t ? 'grab' : t.mode === 'size' ? 'nwse-resize' : 'move';
                return;
            }
            const dx = (p.x - drag.p.x) / (this._zoom || 6);
            const dy = (p.y - drag.p.y) / (this._zoom || 6);
            const d = this.draft;
            if (drag.t.mode === 'pan') {
                this._pan = { x: drag.pan.x + p.x - drag.p.x, y: drag.pan.y + p.y - drag.p.y };
            } else if (drag.t.part === 'graphic') {
                // Width grows to both sides of the centre, length downwards.
                d.width = Math.max(1, Math.min(4, Math.round(drag.w + dx * 2)));
                d.height = Math.max(3, Math.min(16, Math.round(drag.h + dy)));
            } else if (drag.t.mode === 'move') {
                d.hitX = half(drag.x + dx, -12, 12);
                d.hitY = half(drag.y + dy, -12, 12);
            } else {
                d.hitWidth = half(drag.hit.w + dx * 2, 1, 20);
                d.hitHeight = half(drag.hit.h + dy, 1, 24);
            }
        });
        const end = () => {
            if (!drag) return;
            const panned = drag.t.mode === 'pan';
            drag = null;
            if (panned) return;
            this.renderControls();
            this.resetPreview();
        };
        canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            this.setShapeZoom((this._zoom || 6) * (e.deltaY < 0 ? 1.2 : 1 / 1.2));
        }, { passive: false });
        canvas.addEventListener('pointerup', end);
        canvas.addEventListener('pointercancel', end);
    }

    drawIngameShot(ctx, art, x, y, w, h, color) {
        if (art) { ctx.drawImage(art, x, y, w, h); return; }
        const tint = (typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getWeaponUiColor
            && weaponConfigManager.getWeaponUiColor(this.selectedId)) || color || '#7ec8ff';
        if (typeof renderManager !== 'undefined' && renderManager.drawTypedBullet) {
            const alpha = ctx.globalAlpha;
            ctx.save();
            renderManager.drawTypedBullet(ctx, { weaponId: this.selectedId, x: x, y: y, width: w, height: h }, tint, x, y, w, h);
            ctx.restore();
            ctx.globalAlpha = alpha;
        } else {
            ctx.fillStyle = tint;
            ctx.fillRect(x, y, w, h);
        }
    }

    drawShape() {
        const canvas = document.getElementById('sbeShape');
        const d = this._hover || this.draft;
        if (!canvas || !d) return;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#07090e';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const color = (typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getWeaponUiColor
            && weaponConfigManager.getWeaponUiColor(d.id)) || '#7ec8ff';
        const editHit = (this._shapeMode || 'hit') === 'hit';
        const graphic = this.shapeRect(d, 'graphic');
        const hit = this.shapeRect(d, 'hit');
        ctx.globalAlpha = editHit ? 0.55 : 1;
        const art = window.vfShotArt && window.vfShotArt(d.id);
        if (art) {
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(art, graphic.x, graphic.y, graphic.w, graphic.h);
        } else {
            // Enlarged from the shot's own pixel size, so the shape matches combat.
            const bw = Math.max(1, Number(d.width) || 2);
            const bh = Math.max(1, Number(d.height) || 8);
            ctx.save();
            ctx.translate(graphic.x, graphic.y);
            ctx.scale(graphic.w / bw, graphic.h / bh);
            this.drawIngameShot(ctx, null, 0, 0, bw, bh, color);
            ctx.restore();
        }
        ctx.globalAlpha = 1;
        const frame = (r, style) => { ctx.strokeStyle = style; ctx.strokeRect(r.x - 0.5, r.y - 0.5, r.w + 1, r.h + 1); };
        if (editHit) {
            ctx.fillStyle = 'rgba(255, 80, 80, 0.3)';
            ctx.fillRect(hit.x, hit.y, hit.w, hit.h);
        }
        // The part not being edited stays as a faint outline for alignment.
        ctx.globalAlpha = editHit ? 0.4 : 1;
        frame(graphic, '#c58cff');
        ctx.globalAlpha = editHit ? 1 : 0.4;
        frame(hit, '#ff5050');
        ctx.globalAlpha = 1;
        const active = editHit ? hit : graphic;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(active.x + active.w - 3, active.y + active.h - 3, 7, 7);
        if (this._hover) {
            ctx.setLineDash([3, 2]);
            frame(this.shapeRect(this.draft, editHit ? 'hit' : 'graphic'), '#ffffff');
            ctx.setLineDash([]);
        }
        const size = editHit ? this.hitSizeOf(d) : { w: d.width, h: d.height };
        ctx.font = '11px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = editHit ? '#ff8080' : '#c58cff';
        ctx.fillText((editHit ? 'HITBOX ' : 'GRAPHIC ') + size.w + ' × ' + size.h, 120, canvas.height - 6);
        ctx.textAlign = 'start';
    }

    /** Rocks drifting into the flight preview, hit with the same box the game uses. */
    updateRocks(dtMs, canvas) {
        const sm = (dtMs || 16) / 16.67;
        const rocks = this._rocks || (this._rocks = []);
        this._rockAcc = (this._rockAcc || 0) + dtMs;
        if (this._rockAcc > 1100 && rocks.length < 4) {
            this._rockAcc = 0;
            const r = 6 + Math.random() * 6;
            rocks.push({ x: canvas.width / 2 + (Math.random() - 0.5) * canvas.width * 0.5, y: -r, r: r, hp: 40, speed: 0.35 + Math.random() * 0.4, flash: 0 });
        }
        const d = this._hover || this.draft;
        const hit = this.hitSizeOf(d);
        for (let i = rocks.length - 1; i >= 0; i--) {
            const rock = rocks[i];
            rock.y += rock.speed * sm;
            rock.flash = Math.max(0, rock.flash - dtMs);
            for (let j = this._previewBullets.length - 1; j >= 0 && rock.hp > 0; j--) {
                const b = this._previewBullets[j];
                const x = b.x + b.width / 2 - hit.w / 2 + (d.hitX || 0);
                const y = b.y + (d.hitY || 0);
                // Swept by one step, so fast shots cannot jump over a rock.
                const reach = hit.h + b.speed * sm;
                if (b.hitRock === rock || x > rock.x + rock.r || x + hit.w < rock.x - rock.r
                    || y > rock.y + rock.r || y + reach < rock.y - rock.r) continue;
                b.hitRock = rock;
                rock.hp -= Number(d.damage) || 1;
                rock.flash = 90;
                this._impacts = this._impacts || [];
                this._impacts.push({ x: b.x + b.width / 2, y: b.y, left: 160 });
                if (!d.pierce) this._previewBullets.splice(j, 1);
            }
            if (rock.hp <= 0 || rock.y - rock.r > canvas.height) rocks.splice(i, 1);
        }
    }

    drawRocks(ctx) {
        (this._rocks || []).forEach((rock) => {
            ctx.fillStyle = rock.flash ? '#ffffff' : '#8a7a68';
            ctx.beginPath();
            for (let i = 0; i < 7; i++) {
                const a = i / 7 * Math.PI * 2;
                const r = rock.r * (i % 2 ? 0.8 : 1);
                ctx.lineTo(rock.x + Math.cos(a) * r, rock.y + Math.sin(a) * r);
            }
            ctx.fill();
        });
    }

    save() {
        if (typeof weaponConfigManager === 'undefined' || !this.draft) return;
        weaponConfigManager.setWeapon(this.selectedId, this.draft);
        this.loadDraft();
        this.renderTypeSelect();
        this.renderControls();
        this.resetPreview();
        const header = document.querySelector('#shotBehaviorEditorOverlay .planet-editor-header h2');
        if (header) {
            const prev = header.textContent;
            header.textContent = 'SAVED';
            setTimeout(() => { header.textContent = prev || 'SHOT BEHAVIOR'; }, 700);
        }
    }

    reset() {
        if (typeof weaponConfigManager === 'undefined') return;
        weaponConfigManager.resetWeapon(this.selectedId);
        this.loadDraft();
        this.renderControls();
        this.resetPreview();
    }
}

const shotBehaviorEditorUI = new ShotBehaviorEditorUI();
shotBehaviorEditorUI.init();
window.shotBehaviorEditorUI = shotBehaviorEditorUI;
