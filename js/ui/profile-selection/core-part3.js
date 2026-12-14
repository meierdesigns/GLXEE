"use strict";

// ProfileSelectionManager members, continued from core.js (kept under ~500 lines per file).
extendClass(ProfileSelectionManager, {
    /** Inline dialog sits inside the terminal screen's padding: let the top/bottom bars bleed out to the screen edges. */
    fitWizardBars() {
        const ov = this.overlay;
        if (!ov || !ov.isConnected) return;
        const screen = this.host && this.host.closest('.start-screen-content, .start-screen');
        let l = 0;
        let r = 0;
        let t = 0;
        let b = 0;
        if (screen) {
            const o = ov.getBoundingClientRect();
            const s = screen.getBoundingClientRect();
            const k = ov.offsetWidth ? o.width / ov.offsetWidth : 1;   // stage scale
            l = Math.max(0, (o.left - s.left) / k);
            r = Math.max(0, (s.right - o.right) / k);
            t = Math.max(0, (o.top - s.top) / k);
            b = Math.max(0, (s.bottom - o.bottom) / k);
        }
        ov.style.setProperty('--ps-bleed-l', l + 'px');
        ov.style.setProperty('--ps-bleed-r', r + 'px');
        ov.style.setProperty('--ps-bleed-t', t + 'px');
        ov.style.setProperty('--ps-bleed-b', b + 'px');
        if (!this._bleedResize) {
            this._bleedResize = () => this.fitWizardBars();
            window.addEventListener('resize', this._bleedResize);
        }
    },
    /** A picked face opens the SETUP tab, without rebuilding the step. */
    enableSetupStep() {
        const o = this._startOpts;
        const li = this.overlay && this.overlay.querySelectorAll('.profile-stepper-step')[2];
        const span = li && li.querySelector('span.profile-stepper-btn');
        if (!o || !span || li.classList.contains('is-current')) return;
        o.reached = Math.max(2, Number(o.reached) || 0);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'profile-stepper-btn';
        btn.tabIndex = -1;
        btn.title = 'Go to SETUP';
        btn.setAttribute('data-step-go', 'name');
        btn.innerHTML = span.innerHTML;
        btn.addEventListener('click', () => { this.createStep = 'name'; this.createUI(); });
        span.replaceWith(btn);
        li.classList.add('is-done');
        if (this.savePilotState) this.savePilotState();
    },
    /** A new wizard step fades and slides in (from the right going on, from the left going back). Re-renders of the same step stay still. */
    animateStepChange(from, to) {
        if (from === to || !this.overlay) return;
        const order = ['faction', 'pilot', 'name', 'parts', 'galaxy', 'mission'];
        const shift = from && order.indexOf(to) < order.indexOf(from) ? -28 : 28;
        this.overlay.querySelectorAll('.profile-selection-content').forEach((el) => {
            if (!el.animate) return;
            // "translate" leaves any transform of the element itself alone.
            el.animate([{ opacity: 0, translate: `${shift}px 0` }, { opacity: 1, translate: '0 0' }],
                { duration: 380, easing: 'cubic-bezier(0.25, 0.7, 0.25, 1)' });
        });
    },
    renderNameMode(setHtml, reuse, profiles) {
        const create = this.mode === 'create';
        const step = create ? (this.createStep || 'faction') : 'name';
        const pickFaction = create && step === 'faction';
        const pilotStep = create && step === 'pilot';
        const galaxyStep = create && step === 'galaxy';
        const missionStep = create && step === 'mission';                    // last step: pick a story path offered by the start profile
        const partsStep = create && step === 'parts';                        // pick parts with a point budget, move hull areas
        const startStep = create && !pickFaction && !pilotStep && !partsStep && !galaxyStep && !missionStep;
        const title = !create ? 'RENAME PROFILE' : (pickFaction ? 'CHOOSE FACTION' : (pilotStep ? 'CREATE YOUR PILOT' : (galaxyStep ? 'CHOOSE YOUR GALAXY' : (missionStep ? 'CHOOSE YOUR STORY' : (partsStep ? 'CHOOSE YOUR PARTS' : 'START SETUP')))));
        // Wizard progress: faction -> pilot -> setup -> parts -> galaxy -> story (same order the NEXT/BACK buttons walk).
        const stepIdx = pickFaction ? 0 : (pilotStep ? 1 : (partsStep ? 3 : (galaxyStep ? 4 : (missionStep ? 5 : 2))));
        // Steps already visited stay reachable after going back; they belong to the faction they were chosen for.
        const so = this._startOpts;
        const reached = Math.max(stepIdx, so && so.faction === this.pendingFaction ? Number(so.reached) || 0 : 0);
        const open = (i) => i !== stepIdx && i <= reached;
        const stepperHtml = create ? `<ol class="profile-stepper onboarding-stepper" aria-label="Step ${stepIdx + 1} of 6">${[['faction', 'FACTION'], ['pilot', 'PILOT'], ['name', 'SETUP'], ['parts', 'PARTS'], ['galaxy', 'GALAXY'], ['mission', 'STORY']].map(([key, label], i) => `
            <li class="profile-stepper-step${open(i) ? ' is-done' : ''}${i === stepIdx ? ' is-current' : ''}"${i === stepIdx ? ' aria-current="step"' : ''}>
                ${open(i) ? `<button type="button" class="profile-stepper-btn" data-step-go="${key}" tabindex="-1" title="Go to ${label}">` : '<span class="profile-stepper-btn">'}
                <span class="profile-stepper-dot">${ProfileSelectionManager.stepIconHtml(key)}</span><span class="profile-stepper-label">${label}</span>
                ${open(i) ? '</button>' : '</span>'}
            </li>`).join('')}</ol>` : '';
        // The faction bar stays on top for the faction and pilot steps; from SETUP on the faction is settled.
        const showSwatches = create && (pickFaction || pilotStep);
        const swatchesHtml = showSwatches ? `
            <div class="profile-faction-picker${pickFaction ? '' : ' is-compact'}">
                <div class="profile-faction-swatches">
                    ${this.getFactionIds().map((id) => `
                        <button type="button" class="profile-faction-swatch${id === this.pendingFaction ? ' selected' : ''}"
                            data-faction="${id}" title="${this.getFactionLabel(id)}" tabindex="-1"
                            style="--faction-color: ${this.getFactionColor(id)}">
                            <span class="profile-faction-swatch-emblem">${this.getFactionEmblemHtml(id, 48)}</span>
                            <span class="profile-faction-swatch-label">${this.getFactionLabel(id)}</span>
                        </button>
                    `).join('')}
                </div>
            </div>` : '';
        const previewHtml = create && !galaxyStep && !partsStep ? `
            <div class="profile-faction-info-row">
            <div class="profile-faction-preview">
                ${startStep
                    ? `<div class="profile-setup-stage" aria-label="Faction homeworld">
                    <div class="profile-faction-ship-wrap">
                        <canvas class="profile-faction-ship" width="320" height="224" aria-label="Faction ship preview"></canvas>
                    </div>
                    <button type="button" class="profile-test-btn" id="psTestShip" tabindex="-1" title="Fly the chosen hull in a small test arena">TEST SHIP</button>
                </div>`
                    : `<div class="profile-faction-ship-wrap">
                    <canvas class="profile-faction-ship" width="200" height="140" aria-label="Faction ship preview"></canvas>
                    <span class="profile-faction-preview-emblem pfc-crest profile-faction-ship-badge"></span>
                </div>`}
                ${startStep ? '<div class="profile-kit-ship"></div>' : ''}
                ${startStep ? '' : `<div class="profile-faction-preview-text pfc" data-pfc>
                    <strong class="profile-faction-preview-name pfc-name"></strong>
                    ${pilotStep ? '' : '<small class="profile-faction-preview-trait pfc-traits"></small><small class="profile-faction-preview-hero pfc-hero"></small>'}
                    ${create && !pickFaction && !pilotStep ? this.renderPreferredWeaponHtml() : ''}
                </div>`}
                ${startStep ? `<div class="profile-loadout">${this.renderLoadoutHtml()}</div><div class="profile-kit-info">${this.renderKitInfoHtml()}</div>` : ''}
            </div>
            <div class="profile-faction-lore profile-faction-tabcard" role="note">
                <div class="profile-faction-tabs" role="tablist">
                    <button type="button" class="profile-faction-tab active" data-tab="lore" tabindex="-1">ⓘ LORE</button>
                    <button type="button" class="profile-faction-tab" data-tab="home" tabindex="-1">GALAXY</button>
                    <button type="button" class="profile-faction-tab" data-tab="style" tabindex="-1">STYLE</button>
                    <button type="button" class="profile-faction-tab" data-tab="weapon" tabindex="-1">WEAPON</button>
                    <button type="button" class="profile-faction-tab" data-tab="allies" tabindex="-1">ALLIES</button>
                </div>
                <div class="profile-faction-tabpanel active" data-panel="lore">
                    <div class="profile-faction-lore-text"></div>
                </div>
                ${[['home', 'HOME GALAXY', false], ['style', 'STYLE', false], ['weapon', 'PREFERRED WEAPON', true], ['allies', 'ALLIES', true]].map(([k, label, note]) => `
                <div class="profile-faction-tabpanel" data-panel="${k}">
                    <div class="profile-faction-fact" data-fact="${k}">
                        <span class="profile-faction-fact-icon"></span>
                        <div class="profile-faction-fact-body">
                            <div class="profile-faction-fact-label">${label}</div>
                            <div class="profile-faction-fact-value"></div>
                            ${note ? '<div class="profile-faction-fact-note"></div>' : ''}
                        </div>
                    </div>
                </div>`).join('')}
            </div>
            <div class="profile-faction-focus" data-faction-focus aria-label="Faction focus"></div>
            </div>` : '';
        const inputHtml = (pickFaction || startStep || partsStep || galaxyStep || missionStep) ? ''
            : '<div class="profile-name-row">' + (pilotStep ? '<span class="profile-name-crest"></span>' : '') + '<input type="text" class="profile-name-input" id="profileNameInput" maxlength="16" placeholder="NAME" autocomplete="off" spellcheck="false"/>'
                + '<div class="profile-selection-actions profile-name-gen-wrap"><button type="button" class="action-button profile-name-gen" id="psGenName" title="Generate a name">GENERATE NAME</button></div></div>';
        const btnIcon = (kind) => ProfileSelectionManager.btnIconHtml(kind);
        const primary = (pickFaction || pilotStep || startStep || partsStep || galaxyStep) ? 'NEXT' : (missionStep ? 'START' : 'SAVE');
        const secondary = create && !pickFaction ? 'BACK' : 'CANCEL';
        const hint = pickFaction ? '← → Faction | ENTER Confirm | ESC Cancel'
            : pilotStep ? '↑ ↓ Row | ← → Change | R Randomize | ENTER Next | ESC Back'
            : startStep ? '↑ ↓ Row | ← → Change | ENTER Next | ESC Back'
            : partsStep ? '↑ ↓ Slot | ← → Part | ENTER Next | ESC Back'
            : galaxyStep ? '← → Galaxy | N New galaxy | ENTER Next | ESC Back'
            : missionStep ? '↑ ↓ ← → Story | ENTER Start | ESC Back'
            : (create ? '↑ ↓ Row | ← → Change | ENTER Save | ESC Back' : 'ENTER Save | ESC Cancel');
        const missionHtml = missionStep ? this.renderMissionStepHtml() : '';
        // Faction step: onboarding homeworld stage (no profile-selection-name-mode —
        // that class caps width at ~420px and collapses the two-column stage).
        const factionHomeHtml = pickFaction ? `
            <div class="profile-selection-content onboarding-homeworld-site is-faction-homeworld" data-faction-box="1">
                <div class="onboarding-homeworld-main onboarding-panel">
                    <h2 class="profile-selection-title">${title}</h2>
                    ${swatchesHtml}
                    <div class="profile-faction-info-row onboarding-faction-preview">
                        <div class="onboarding-faction-dossier onboarding-preview-card" role="note">
                            <div class="profile-faction-lore-text onboarding-dossier-lore"></div>
                            <div class="profile-faction-focus" data-faction-focus aria-label="Faction focus"></div>
                        </div>
                    </div>
                </div>
                <aside class="onboarding-homeworld-stage onboarding-panel" aria-label="Faction homeworld">
                    <div class="onboarding-homeworld-label"></div>
                </aside>
            </div>` : '';
        if (typeof hangarTestArena !== 'undefined' && hangarTestArena._embedHost) hangarTestArena.hide();
        setHtml(`
            ${stepperHtml}
            ${pickFaction ? factionHomeHtml : `
            <div class="profile-selection-content profile-selection-floating profile-selection-name-mode${create && !pickFaction ? ' is-name-step' : ''}${pilotStep ? ' is-pilot-step' : ''}">
                ${startStep || missionStep || partsStep ? '' : `<h2 class="profile-selection-title">${title}</h2>`}
                ${missionStep ? '' : swatchesHtml + inputHtml}
                ${create && !missionStep && !partsStep ? this.renderStartOptionsHtml(pilotStep ? true : (startStep ? 'none' : false)) : ''}
                ${startStep ? `<div class="profile-start-main">${this.renderKitListHtml()}${previewHtml}</div>` : (missionStep ? missionHtml : (partsStep ? this.renderPartsStep() : previewHtml))}
            </div>`}
            <div class="profile-selection-bar${create ? ' onboarding-bar' : ''}"><div class="profile-selection-actions">
                <button class="action-button secondary" id="psCancelMode">${btnIcon(secondary === 'BACK' ? 'back' : 'cancel')}${secondary}</button>
                <button class="action-button" id="psSave">${btnIcon((pickFaction || pilotStep || startStep || partsStep || galaxyStep) ? 'next' : 'save')}${primary}</button>
            </div>
            <div class="profile-selection-instructions"><p>${hint}</p></div></div>
        `);
        // Pilot step: name and generator belong to the portrait, they sit in its column only.
        if (pilotStep) {
            const side = this.overlay.querySelector('.profile-pilot-side');
            const nameRow = this.overlay.querySelector('.profile-name-row');
            if (side && nameRow) side.prepend(nameRow);
        }
        if (!reuse) (this.host || document.body).appendChild(this.overlay);
        // Reuse onboarding stepper/bar chrome for every create-wizard step (homeworld-only CSS below stays inert elsewhere).
        this.overlay.classList.toggle('onboarding-overlay', !!create);
        this.fitWizardBars();
        requestAnimationFrame(() => this.fitWizardBars());
        const opts = this._startOpts;
        if (create && !pickFaction && opts && opts.faction === this.pendingFaction) {
            opts.reached = Math.max(stepIdx, Number(opts.reached) || 0);
            if (this.savePilotState) this.savePilotState();
        }
        this.animateStepChange(reuse ? this._shownStep : null, step);
        this._shownStep = step;
        if (pilotStep) this.ensurePilotPicksFit();
        if (partsStep) this.bindPartsStep();
        const input = this.overlay.querySelector('#profileNameInput');
        if (input && this.mode === 'rename' && profiles[this.selectedIndex]) {
            input.value = profiles[this.selectedIndex].name;
        }
        if (input && create && this._pilotName) input.value = this._pilotName;
        if (create) {
            const factionChanged = this._appliedLookFaction !== this.pendingFaction;
            this.applyPendingFactionLook(false);
            this.warmFactionAssets();
            // Parallax host rebind only when the faction (and thus backdrop art) changes.
            if (factionChanged && typeof VFBgMouseParallax !== 'undefined' && VFBgMouseParallax.refresh) {
                VFBgMouseParallax.refresh();
            }
        }
        // Homeworld stage: faction pick pane, or SETUP centre (planet + orbit ships).
        const homeStage = pickFaction
            ? this.overlay.querySelector('.onboarding-homeworld-stage')
            : (startStep ? this.overlay.querySelector('.profile-setup-stage') : null);
        if (homeStage && typeof HeroPlanetBackdrop !== 'undefined') {
            if (!this._heroPlanetBackdrop) this._heroPlanetBackdrop = new HeroPlanetBackdrop();
            if (this._heroPlanetBackdrop.setLayout) this._heroPlanetBackdrop.setLayout('stage');
            this._heroPlanetBackdrop.setFaction(this.pendingFaction);
            // SETUP: defense demo focuses on the chosen start-profile hull.
            // Clicking a ship on the stage = pressing that hull's button in the SHIP row.
            this._heroPlanetBackdrop.onShipPick = (hid) => {
                if (!this.overlay) return;
                // A hull belongs to a start profile: select that profile (or the SHIP row button if one exists).
                const kit = (this.factionKits ? this.factionKits() : []).find((k) => k.ship === hid);
                const b = (kit && this.overlay.querySelector(`[data-start-opt="kit"][data-value="${kit.id}"]`))
                    || this.overlay.querySelector(`[data-start-opt="ship"][data-value="${hid}"]`);
                if (b) b.click();
            };
            if (this._heroPlanetBackdrop.setFocusShip) {
                this._heroPlanetBackdrop.setFocusShip(startStep ? this.startShipId() : null);
            }
            const mountHome = () => {
                if (!this.overlay || !homeStage.isConnected) return;
                this._heroPlanetBackdrop.mount(homeStage);
                homeStage.classList.add('has-hero-planet');
                if (pickFaction) this.refreshHomeworldLabel(this.pendingFaction);
                if (this._heroPlanetBackdrop.draw) this._heroPlanetBackdrop.draw(false);
            };
            requestAnimationFrame(() => requestAnimationFrame(mountHome));
        } else if (this._heroPlanetBackdrop) {
            if (this._heroPlanetBackdrop.setFocusShip) this._heroPlanetBackdrop.setFocusShip(null);
            if (this._heroPlanetBackdrop.setLayout) this._heroPlanetBackdrop.setLayout('card');
            this._heroPlanetBackdrop.unmount();
        }
        if (input && create) {
            this._pilotName = input.value;
            input.addEventListener('input', () => { this._pilotName = input.value; this.savePilotState(); });
        }
        const genBtn = this.overlay.querySelector('#psGenName');
        if (genBtn && input) {
            genBtn.addEventListener('click', () => {
                input.value = this.generatePilotName(this.pendingFaction);
                this._pilotName = input.value;
                input.focus();
                input.select();
            });
        }
        const configBtn = this.overlay.querySelector('#psConfigShip');
        if (configBtn) configBtn.addEventListener('click', () => { this.createStep = 'parts'; this.createUI(); });
        const testBtn = this.overlay.querySelector('#psTestShip');
        if (testBtn) {
            testBtn.addEventListener('click', () => {
                const stage = this.overlay.querySelector('.profile-setup-stage');
                const open = () => {
                    if (typeof hangarTestArena === 'undefined' || !stage) return;
                    stage.classList.add('is-testing');
                    hangarTestArena.show({
                        shipId: this.startShipId(),
                        ships: this.startShips(),
                        host: stage,
                        modelPatch: () => this.arenaModelPatch(),
                        onClose: () => stage.classList.remove('is-testing')
                    });
                };
                if (typeof hangarTestArena === 'undefined' && typeof ensureVfEditors === 'function') ensureVfEditors(open);
                else open();
            });
        }
        const saveBtn = this.overlay.querySelector('#psSave');
        const cancelBtn = this.overlay.querySelector('#psCancelMode');
        // Start galaxy card: arrows cycle through the galaxies in place.
        const galaxyBox = this.overlay.querySelector('#psStartGalaxy');
        if (galaxyBox && this.fitGalaxyCardText) requestAnimationFrame(() => this.fitGalaxyCardText());
        if (galaxyBox) {
            // Listener on the whole row: the prev/next arrows sit under the card, outside #psStartGalaxy.
            (galaxyBox.closest('[data-start-row="galaxy"]') || galaxyBox).addEventListener('click', (e) => {
                if (e.target.closest('[data-galaxy-new]')) {
                    this.generateStartGalaxy();
                    return;
                }
                if (e.target.closest('[data-galaxy-pick]')) {
                    this.toggleStartGalaxyList(galaxyBox);
                    return;
                }
                const item = e.target.closest('[data-galaxy-id]');
                const nav = e.target.closest('[data-galaxy-step]');
                if (!item && !nav) return;
                if (item) {
                    this._startOpts.galaxy = item.getAttribute('data-galaxy-id');
                } else {
                    const ids = this.getStartGalaxyIds(this.pendingFaction, this._startOpts.galaxy);
                    const i = ids.indexOf(this._startOpts.galaxy);
                    const step = Number(nav.getAttribute('data-galaxy-step')) || 1;
                    this._startOpts.galaxy = ids[(((i < 0 ? 0 : i) + step) % ids.length + ids.length) % ids.length];
                }
                this._startOpts.missionPlanetId = null;   // a different galaxy invalidates a previously chosen mission
                const meta = planetConfigManager.getFactionMeta ? planetConfigManager.getFactionMeta(this.pendingFaction) : null;
                galaxyBox.innerHTML = this.renderStartGalaxyCardHtml(this._startOpts.galaxy, (meta && meta.homeGalaxy) || 'milky_way', GALAXY_MAP_H);
                if (this.fitGalaxyCardText) this.fitGalaxyCardText();
                const on = galaxyBox.querySelector('.profile-start-galaxy-side .selected');
                if (on) on.scrollIntoView({ block: 'nearest' });
            });
        }
        if (missionStep) this.bindMissionEvents();
        // Pilot portrait pickers.
        this.overlay.querySelectorAll('.pp-ctl').forEach((el) => {
            const k = el.getAttribute('data-pp-key');
            el.addEventListener('click', (e) => {
                if (e.target.closest('[data-pp-slider]')) return;
                this._startOpts.lookKey = k; this.refreshPilotRow();
            });
            const sl = el.querySelector('.pp-slider');
            if (sl) sl.addEventListener('change', () => {
                clearTimeout(this._ppTimer);
                this._ppTimer = 0;
                this.refreshPilotRow();
            });
            if (sl) sl.addEventListener('input', () => {
                const o = this._startOpts;
                o.lookKey = k;
                o.look = Object.assign({}, o.look, { [k]: Number(sl.value) });
                this.savePilotState();
                const val = el.querySelector('.pp-val');
                if (val) val.textContent = heroPortrait.valueName(k, o.look[k], o.look);
                // Live canvas update (no remount) so BACKDROP / ANIMATION react immediately.
                if (this.applyPilotLookCanvases) this.applyPilotLookCanvases();
                this.overlay.querySelectorAll('.pp-ctl').forEach((row) => {
                    row.classList.toggle('active', row.getAttribute('data-pp-key') === k);
                });
            });
        });
        this.overlay.querySelectorAll('[data-pp-pick]').forEach((b) => b.addEventListener('click', () => {
            const o = this._startOpts;
            o.lookKey = 'v';
            o.look = Object.assign({}, o.look, { v: Number(b.getAttribute('data-pp-pick')) });
            this.refreshPilotRow();
            this.enableSetupStep();
        }));
        // Hover a head → the big portrait previews that face (with the current backdrop); leaving restores the chosen one.
        const ppMain = () => this.overlay && this.overlay.querySelector('#psPortrait canvas.vx-portrait');
        const ppPreview = (v) => {
            const o = this._startOpts, main = ppMain();
            if (!o || !o.look || !main || typeof voxelPortrait === 'undefined' || !voxelPortrait.setLook) return;
            voxelPortrait.setLook(main, { faction: o.look.faction, v: v == null ? o.look.v : v, bgv: o.look.bgv, bga: o.look.bga });
        };
        this.overlay.querySelectorAll('[data-pp-pick]').forEach((b) => {
            const v = Number(b.getAttribute('data-pp-pick'));
            b.addEventListener('pointerenter', () => ppPreview(v));
            b.addEventListener('pointerleave', () => ppPreview(null));
        });
        // Start options (galaxy / kit): toggle in place so the
        // typed name is kept.
        this.overlay.querySelectorAll('[data-start-opt]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const group = btn.getAttribute('data-start-opt');
                this._startOpts[group] = btn.getAttribute('data-value');
                this.overlay.querySelectorAll(`[data-start-opt="${group}"]`).forEach((b) => {
                    const on = b === btn;
                    b.classList.toggle('selected', on);
                    b.setAttribute('aria-pressed', on ? 'true' : 'false');
                });
                if (group === 'kit') {                                                  // a start profile suggests its own hull; the SHIP row can override it afterwards
                    this._startOpts.ship = this.kitShipId(this._startOpts.kit);
                    this._startOpts.storyPathId = null;                                  // stories belong to the kit
                    this.overlay.querySelectorAll('[data-start-opt="ship"]').forEach((b) => {
                        const on = b.getAttribute('data-value') === this._startOpts.ship;
                        b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
                    });
                }
                const loadout = group === 'kit' && this.overlay.querySelector('.profile-loadout');
                if (loadout) loadout.innerHTML = this.renderLoadoutHtml();
                const kitInfo = group === 'kit' && this.overlay.querySelector('.profile-kit-info');
                if (kitInfo) kitInfo.innerHTML = this.renderKitInfoHtml();
                if (group === 'kit' || group === 'ship') {
                    // Coalesce ship redraw + session save so rapid kit clicks stay snappy.
                    const fid = this.pendingFaction;
                    if (this._heroPlanetBackdrop && this._heroPlanetBackdrop.setFocusShip) {
                        this._heroPlanetBackdrop.setFocusShip(this.startShipId());
                    }
                    if (this._kitShipRaf) cancelAnimationFrame(this._kitShipRaf);
                    this._kitShipRaf = requestAnimationFrame(() => {
                        this._kitShipRaf = 0;
                        this.renderFactionShipPreview(fid);
                        if (typeof hangarTestArena !== 'undefined' && hangarTestArena._embedHost && hangarTestArena.refreshShip) {
                            hangarTestArena.refreshShip(this.startShipId());
                        }
                        if (this.savePilotState) this.savePilotState();
                    });
                }
            });
        });

        const loadoutEl = this.overlay.querySelector('.profile-loadout');
        // Hover outlines: mouseenter/leave on the wrap (not bubbling mouseover on the whole overlay).
        const shipWrap = this.overlay.querySelector('.profile-faction-ship-wrap') || this.overlay.querySelector('.profile-faction-ship');
        if (shipWrap) {
            shipWrap.addEventListener('mouseenter', () => this.highlightPreviewWeapon(true));
            shipWrap.addEventListener('mouseleave', () => this.highlightPreviewWeapon(false));
        }
        if (loadoutEl) {
            loadoutEl.addEventListener('mouseover', (e) => {
                const w = e.target.closest && e.target.closest('.pk-weapon[data-slot]');
                if (w) this.highlightPreviewWeapon(true, Number(w.dataset.slot));
            });
            loadoutEl.addEventListener('mouseout', (e) => {
                const w = e.target.closest && e.target.closest('.pk-weapon[data-slot]');
                if (w && !(e.relatedTarget && w.contains(e.relatedTarget))) this.highlightPreviewWeapon(false);
            });
        }
        if (loadoutEl) loadoutEl.addEventListener('click', (e) => {
            const b = e.target.closest('[data-area]');
            if (!b || b.disabled) return;
            const areas = this._startOpts.areas;
            const id = b.getAttribute('data-area');
            const used = Object.keys(areas).reduce((n, k) => n + areas[k], 0);
            const d = Number(b.getAttribute('data-d'));
            if (d > 0 && used >= this.startAreaBudget()) return;
            const kitBase = Number(((this.currentKit().bonus || {}).areas || {})[id]) || 0;
            areas[id] = Math.max(0, Math.min(2 - kitBase, (areas[id] || 0) + d));
            loadoutEl.innerHTML = this.renderLoadoutHtml();
        });

        const pickIndex = (i) => {
            const ids = this.getFactionIds();
            const n = ids.length;
            const next = ids[((i % n) + n) % n];
            if (next === this.pendingFaction) return;
            this.pendingFaction = next;
            this._appliedLookFaction = null; // force theme + cable path for the new faction
            this.overlay.querySelectorAll('.profile-faction-swatch').forEach((el) => {
                el.classList.toggle('selected', el.dataset.faction === this.pendingFaction);
            });
            // Start step: the kit list belongs to the faction, so rebuild the whole step once (no half-updated frames).
            if (startStep) { this.createUI(); return; }
            // Hero planet swap happens inside applyFactionContent (core-look.js), gated
            // the same way as the emblem/colors/lore so it doesn't jump ahead of them.
            this.applyPendingFactionLook(true);
        };
        const confirm = () => {
            if (partsStep && !this.partsArmed()) return;          // no ship leaves the dock unarmed
            if (pickFaction || pilotStep || startStep || partsStep || galaxyStep) {
                this.createStep = pickFaction ? 'pilot' : (pilotStep ? 'name' : (startStep ? 'parts' : (partsStep ? 'galaxy' : 'mission')));
                this.createUI();
            } else {
                this.saveName();
            }
        };
        const cancel = () => {
            if (create && !pickFaction) {
                this.createStep = missionStep ? 'galaxy' : (galaxyStep ? 'parts' : (partsStep ? 'name' : (pilotStep ? 'faction' : 'pilot')));
            } else if (create && (this._createOnly || !this.getProfiles().length)) {
                // Nothing to go back to: leave (back to the start menu).
                this.close();
                return;
            } else {
                this.mode = 'list';
            }
            this.createUI();
        };
        this.overlay.querySelectorAll('.profile-faction-tab').forEach((tab) => {
            tab.addEventListener('click', () => {
                this.overlay.querySelectorAll('.profile-faction-tab').forEach((t) => t.classList.toggle('active', t === tab));
                this.overlay.querySelectorAll('.profile-faction-tabpanel').forEach((p) =>
                    p.classList.toggle('active', p.dataset.panel === tab.dataset.tab));
                this.fitFactionText();
            });
        });
        this.overlay.querySelectorAll('.profile-faction-swatch').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (create && !pickFaction) {
                    // Changing the faction inside the wizard: same step, new faction look.
                    if (btn.dataset.faction === this.pendingFaction) return;
                    const keepName = input ? input.value : this._pilotName;
                    this.pendingFaction = btn.dataset.faction;
                    this._appliedLookFaction = null;
                    this._pilotName = keepName;
                    this.createUI();
                    return;
                }
                pickIndex(this.getFactionIds().indexOf(btn.dataset.faction));
            });
            btn.addEventListener('dblclick', confirm);
        });
        this.overlay.querySelectorAll('[data-step-go]').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (partsStep && !this.partsArmed()) return;      // same rule as NEXT
                this.createStep = btn.getAttribute('data-step-go');
                this.createUI();
            });
        });
        saveBtn.addEventListener('click', confirm);
        cancelBtn.addEventListener('click', cancel);

        // Focus rows. Faction step: [swatches, buttons]. Name step (create):
        // [name, galaxy, kit, buttons]. Rename: [name, buttons].
        // ←/→: swatches cycle factions, option rows change their value,
        // buttons move between buttons, the name input moves the caret.
        const rows = pickFaction ? ['faction', 'buttons']
            : (pilotStep ? ['name'].concat(this._startOpts && this._startOpts.look ? ['pilot'] : [], ['buttons'])
                : (startStep ? ['kit', 'buttons'] : partsStep ? ['part', 'buttons'] : (galaxyStep ? ['galaxy', 'buttons'] : (missionStep ? ['mission', 'buttons'] : ['name', 'buttons']))));
        let row = 0;
        let btnIdx = 0;
        const buttons = [saveBtn, cancelBtn];
        const rowId = () => rows[row];
        const syncFocus = () => {
            const id = rowId();
            buttons.forEach((b, i) => b.classList.toggle('nav-focused', id === 'buttons' && i === btnIdx));
            const swatchRow = this.overlay.querySelector('.profile-faction-swatches');
            if (swatchRow) swatchRow.classList.toggle('nav-row-active', id === 'faction');
            this.overlay.querySelectorAll('[data-start-row]').forEach((el) => {
                el.classList.toggle('nav-row-active', el.getAttribute('data-start-row') === id);
            });
            if (id === 'buttons') buttons[btnIdx].focus();
            else if (id === 'name' && input) input.focus();
            else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        };
        const stepOption = (group, d) => {
            if (group === 'galaxy') {
                const nav = this.overlay.querySelector(`[data-galaxy-step="${d}"]`);
                if (nav) nav.click();
                return;
            }
            if (group === 'mission') {
                const cards = Array.from(this.overlay.querySelectorAll('.profile-story-card'));
                if (!cards.length) return;
                const cur = cards.findIndex((c) => c.classList.contains('selected'));
                cards[((cur < 0 ? 0 : cur) + d + cards.length) % cards.length].click();
                return;
            }
            const chips = Array.from(this.overlay.querySelectorAll(`[data-start-opt="${group}"]`));
            if (!chips.length) return;
            const cur = chips.findIndex((c) => c.classList.contains('selected'));
            chips[((cur < 0 ? 0 : cur) + d + chips.length) % chips.length].click();
        };
        const stepPart = (d) => {
            const cards = Array.from(this.overlay.querySelectorAll('.ps-card:not(.is-locked)'));
            if (!cards.length) return;
            const cur = cards.findIndex((c) => c.classList.contains('selected'));
            cards[((cur < 0 ? (d > 0 ? -1 : 0) : cur) + d + cards.length) % cards.length].click();
        };
        const stepPartSlot = (d) => {
            const slots = Array.from(this.overlay.querySelectorAll('.ps-slot'));
            const cur = slots.findIndex((c) => c.classList.contains('is-focus'));
            if (slots[cur + d]) { slots[cur + d].click(); return true; }
            return false;
        };
        syncFocus();

        this._keyHandler = (e) => {
            if (!this.isVisible) return;
            const key = e.key;
            const id = rowId();
            if (key === 'ArrowLeft' || key === 'ArrowRight') {
                const d = key === 'ArrowLeft' ? -1 : 1;
                if (id === 'faction') {
                    e.preventDefault();
                    pickIndex(this.getFactionIds().indexOf(this.pendingFaction) + d);
                } else if (id === 'buttons') {
                    e.preventDefault();
                    btnIdx = (btnIdx + d + buttons.length) % buttons.length;
                    syncFocus();
                } else if (id === 'galaxy' || id === 'kit' || id === 'mission') {
                    e.preventDefault();
                    stepOption(id, d);
                } else if (id === 'part') {
                    e.preventDefault();
                    stepPart(d);
                } else if (id === 'pilot') {
                    e.preventDefault();
                    this.stepPilotLook(this._startOpts.lookKey, d);
                }
                return;
            }
            if ((key === 'n' || key === 'N' || key === 'r' || key === 'R') && id === 'pilot' && document.activeElement !== input) {
                e.preventDefault();
                this.randomizePilotLook();
                return;
            }
            if ((key === 'n' || key === 'N') && rowId() === 'galaxy' && document.activeElement !== input) {
                e.preventDefault();
                this.generateStartGalaxy();
                return;
            }
            if (key === 'ArrowUp' || key === 'ArrowDown') {
                e.preventDefault();
                if (id === 'part' && stepPartSlot(key === 'ArrowDown' ? 1 : -1)) return;
                row = Math.max(0, Math.min(rows.length - 1, row + (key === 'ArrowDown' ? 1 : -1)));
                syncFocus();
                return;
            }
            // Space confirms like Enter, except while typing the pilot name.
            if (key === 'Enter' || (key === ' ' && document.activeElement !== input)) {
                e.preventDefault();
                if (id === 'buttons' && btnIdx === 1) cancel();
                else confirm();
            } else if (key === 'Escape') {
                e.preventDefault();
                cancel();
            }
        };
        document.addEventListener('keydown', this._keyHandler);
    },
    shipName(id) {
        if (typeof shipConfigManager !== 'undefined' && shipConfigManager.getDisplayName) {
            return shipConfigManager.getDisplayName(id);
        }
        return String(id || '').replace(/^player_/, '').replace(/_/g, ' ').toUpperCase();
    },
    galaxyName(gid) {
        if (typeof planetConfigManager !== 'undefined' && planetConfigManager.getGalaxy) {
            const g = planetConfigManager.getGalaxy(gid);
            if (g && g.name) return String(g.name).toUpperCase();
        }
        return String(gid || 'UNKNOWN').replace(/_/g, ' ').toUpperCase();
    },
    resourceLabel(id) {
        if (typeof economyConfig !== 'undefined' && economyConfig.getResourceLabel) {
            return economyConfig.getResourceLabel(id);
        }
        return String(id || '').toUpperCase();
    },
    getProfileProgressSummary(profile) {
        if (!profile) return [];
        if (typeof profileManager !== 'undefined') {
            profileManager.ensureEconomyDefaults(profile);
        }
        const galaxies = (profile.progress && profile.progress.galaxies) || {};
        let ids = [];
        if (typeof planetConfigManager !== 'undefined' && planetConfigManager.getGalaxyIds) {
            ids = planetConfigManager.getGalaxyIds().slice();
        }
        if (!ids.length) {
            ids = Object.keys(galaxies);
        }
        if (!ids.length) ids = ['milky_way'];

        return ids.map((gid) => {
            const gp = galaxies[gid] || { clearedPlanetIds: [], unlockedPlanetIds: [] };
            let total = 0;
            if (typeof planetConfigManager !== 'undefined') {
                const g = planetConfigManager.getGalaxy(gid);
                total = (g && g.planetIds) ? g.planetIds.length : 0;
                const map = planetConfigManager.getGalaxyMap && planetConfigManager.getGalaxyMap(gid);
                if (map && map.nodes && map.nodes.length) total = map.nodes.length;
            }
            const clearedIds = (gp.clearedPlanetIds || []).map((x) => String(x).toLowerCase());
            const unlockedIds = (gp.unlockedPlanetIds || []).map((x) => String(x).toLowerCase());
            const cleared = clearedIds.length;
            // Current planet = where THIS pilot stands in the galaxy: the planet being
            // played (stages started, not cleared), else the newest unlocked one not yet
            // cleared (the pilot's own start planet at first), else the last cleared one.
            // Falls back to the galaxy's shared start planet if the pilot never entered it.
            let currentPlanetId = null;
            const open = unlockedIds.filter((id) => clearedIds.indexOf(id) === -1);
            const stages = gp.stages || {};
            const started = (id) => {
                const st = stages[id] || stages[String(id).toUpperCase()] || {};
                return (Number(st.highestStage) || 0) > 0;
            };
            currentPlanetId = open.slice().reverse().find(started)
                || open[open.length - 1]
                || clearedIds[clearedIds.length - 1]
                || null;
            if (!currentPlanetId && typeof planetConfigManager !== 'undefined') {
                const map = planetConfigManager.getGalaxyMap && planetConfigManager.getGalaxyMap(gid);
                const g = planetConfigManager.getGalaxy && planetConfigManager.getGalaxy(gid);
                currentPlanetId = (map && (map.startPlanetId || (map.nodes && map.nodes[0] && map.nodes[0].planetId)))
                    || (g && g.planetIds && g.planetIds[0]) || null;
                if (currentPlanetId) currentPlanetId = String(currentPlanetId).toLowerCase();
            }
            // Visited = this pilot has been there. Unvisited galaxies have no active planet.
            const visited = (typeof profileManager !== 'undefined' && profileManager.hasDiscoveredGalaxy
                ? profileManager.hasDiscoveredGalaxy(gid, profile) : false) || unlockedIds.length > 0 || cleared > 0;
            if (!visited) currentPlanetId = null;
            // One slot per planet of the map, in map order: cleared / open / locked.
            let slots = [];
            const gmap = typeof planetConfigManager !== 'undefined' && planetConfigManager.getGalaxyMap ? planetConfigManager.getGalaxyMap(gid) : null;
            if (visited && gmap && gmap.nodes && gmap.nodes.length) {
                const accentOf = (fid) => {
                    const st = fid && typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle ? factionShipStyles.getFactionStyle(fid) : null;
                    return (st && st.accent) || '';
                };
                const ctl0 = typeof planetConfigManager !== 'undefined' && planetConfigManager.getGalaxyControl ? planetConfigManager.getGalaxyControl(gid) : null;
                slots = gmap.nodes.map((n) => {
                    const pid = String(n.planetId).toLowerCase();
                    const isStart = String(gmap.startPlanetId || '').toLowerCase() === pid;
                    const state = clearedIds.indexOf(pid) !== -1 ? 'cleared' : ((unlockedIds.indexOf(pid) !== -1 || isStart) ? 'open' : 'locked');
                    // The faction that rules this very planet (conquests included), else its native one, else the galaxy's ruler.
                    let owner = null;
                    try {
                        owner = (typeof factionManager !== 'undefined' && factionManager.getPlanetOwner ? factionManager.getPlanetOwner(pid) : null)
                            || ((planetConfigManager.getPlanetFactions ? planetConfigManager.getPlanetFactions(pid) : [])[0])
                            || (ctl0 && ctl0.main) || null;
                    } catch (e) { /* ignore */ }
                    return { state: state, faction: owner, color: accentOf(owner) };
                });
            }
            // Ruling faction's colour for the slots.
            let color = '';
            try {
                const ctl = typeof planetConfigManager !== 'undefined' && planetConfigManager.getGalaxyControl ? planetConfigManager.getGalaxyControl(gid) : null;
                const st = ctl && ctl.main && typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle ? factionShipStyles.getFactionStyle(ctl.main) : null;
                color = (st && st.accent) || '';
            } catch (e) { /* ignore */ }
            return {
                id: gid,
                name: this.galaxyName(gid),
                cleared,
                total,
                currentPlanetId,
                visited,
                slots,
                color,
                label: `${cleared}/${total || '?'}`
            };
        });
    },
});

// Pixel glyphs before the profile dialog button labels (currentColor, 12×12).
ProfileSelectionManager.btnIconHtml = function (kind) {
    const paths = {
        next: 'M1 4h6V2h1v1h1v1h1v1h1v1h-1v1H9v1H8v1H7V7H1z',
        back: 'M11 4H5V2H4v1H3v1H2v1H1v1h1v1h1v1h1v1h1V7h6z',
        cancel: 'M1 1h2v1h1v1h1v1h2V3h1V2h1V1h2v2h-1v1h-1v1H8v2h1v1h1v1h1v2H9v-1H8v-1H7v-1H5v1H4v1H3v1H1V9h1V8h1V7h1V5H3V4H2V3H1z',
        save: 'M1 6h2v1h1v1h1V7h1V6h1V5h1V4h1V3h1V2h2v2h-1v1H9v1H8v1H7v1H6v1H5v1H3V9H2V8H1z',
        create: 'M5 1h2v4h4v2H7v4H5V7H1V5h4z',
        upload: 'M5 1h2v1h1v1h1v1h1v1H8v5H4V6H2V5h1V4h1V3h1z',
        download: 'M5 11h2v-1h1v-1h1v-1h1v-1H8V1H4v4H2v1h1v1h1v1h1z',
        rename: 'M8 1h2v1h1v2h-1v1H9v1H8v1H7v1H6v1H5v1H4v1H1V8h1V7h1V6h1V5h1V4h1V3h1V2h1z',
        delete: 'M4 1h4v1h3v2H1V2h3zM2 5h8v6H2zM4 6v4h1V6zm3 0v4h1V6z',
        dice: 'M1 1h10v10H1zM2 2v8h8V2zM3 3h2v2H3zM7 3h2v2H7zM5 5h2v2H5zM3 7h2v2H3zM7 7h2v2H7z'
    };
    return `<svg class="ps-btn-icon" viewBox="0 0 12 12" width="20" height="20" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${paths[kind] || paths.next}"/></svg>`;
};

// Wizard step glyphs (12×12, currentColor): shield, pilot, gear, planet, beacon.
ProfileSelectionManager.stepIconHtml = function (key) {
    const paths = {
        faction: 'M2 1h8v6H9v1H8v1H7v1H5V9H4V8H3V7H2zM5 3v3h2V3z',
        pilot: 'M4 1h4v1h1v3H8v1H4V5H3V2h1zM2 8h8v1h1v2H1V9h1z',
        name: 'M5 1h2v2h2v1h2v4h-2v1H7v2H5v-2H3V9H1V4h2V3h2zM5 5v2h2V5z',
        galaxy: 'M4 1h4v1h2v1h1v2h1v2h-1v2h-1v1H8v1H4v-1H2v-1H1V8H0V5h1V3h1V2h2zM4 4v4h4V4z',
        parts: 'M3 1h2v3h2V1h2v1h1v3H9v1H8v5H4V6H3V5H2V2h1z',
        mission: 'M5 0h2v2h3v2h2v2h-2V4H8v2H6V4H4v2H2V6H0V4h2V2h3zM5 6h2v2h2v2H8v2H6v-2H4V8h2z'
    };
    return `<svg class="profile-stepper-icon" viewBox="0 0 12 12" width="40" height="40" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${paths[key]}"/></svg>`;
};
