"use strict";

class DifficultyEditorUI {
    constructor() {
        this.visible = false;
        this.profileId = (typeof difficultyConfigManager !== 'undefined')
            ? difficultyConfigManager.current : 'normal';
        this.faction = null;
        this.tier = '1';
        // Settings of the shared card / column system (see the soundtrack editor).
        this.overlayId = 'difficultyEditorOverlay';
        this.cardsKey = 'vf-de-cards-geom';
        this.navKey = 'vf-de-nav-geom';
        this.optionCards = ['de-global', 'de-ai'];
        this.optLabel = 'ALLGEMEIN';
        this.mainLabel = 'GEGNERTYPEN';
    }

    /** Borrowed at first open: the soundtrack editor is loaded after this file. */
    _borrowCardSystem() {
        for (const name of ['cardState', 'saveCardState', '_makeSortable', '_applyCardOrder', '_buildNavCards', '_makeCard',
            '_bindSplitter', '_navTarget', '_makeStrip', '_layoutColumns']) {
            DifficultyEditorUI.prototype[name] = SoundtrackEditorUI.prototype[name];
        }
    }

    ensureOverlay() {
        if (document.getElementById('difficultyEditorOverlay')) return;
        const overlay = document.createElement('div');
        overlay.id = 'difficultyEditorOverlay';
        overlay.className = 'difficulty-editor-overlay hidden';
        overlay.innerHTML = `
            <div class="difficulty-editor-panel">
                <header class="difficulty-editor-header">
                    <h2>COMBAT DIFFICULTY</h2>
                    <button type="button" class="de-close" id="deClose">×</button>
                </header>
                <div class="difficulty-editor-body">
                    <aside class="difficulty-editor-nav">
                        <div class="de-section-title">PRESET</div>
                        <div id="deProfiles"></div>
                        <div class="de-section-title">ENEMY AI</div>
                        <div id="deAiPick"></div>
                    </aside>
                    <main class="difficulty-editor-controls" id="deControls"></main>
                </div>
                <footer class="difficulty-editor-footer">
                    <button type="button" class="pe-btn" id="deBack">BACK</button>
                    <button type="button" class="pe-btn" id="deReset">RESET PRESET</button>
                    <button type="button" class="pe-btn pe-primary" id="deSave">SAVE</button>
                </footer>
            </div>`;
        document.body.appendChild(overlay);
        this._borrowCardSystem();
        const nav = overlay.querySelector('.difficulty-editor-nav');
        this._bindSplitter(overlay.querySelector('.difficulty-editor-body'));
        this._buildNavCards(nav);
        nav.addEventListener('click', (e) => {
            const title = e.target.closest('.de-section-title');
            if (!title) return;
            const closed = title.classList.toggle('ste-collapsed');
            const state = this.cardState();
            state.closed['nav:' + title.parentElement.dataset.card] = closed;
            this.saveCardState(state);
        });
        overlay.querySelector('#deClose').addEventListener('click', () => this.hide());
        overlay.querySelector('#deBack').addEventListener('click', () => this.hide());
        overlay.querySelector('#deSave').addEventListener('click', () => this.save());
        overlay.querySelector('#deReset').addEventListener('click', () => this.reset());
    }

    show() {
        this.ensureOverlay();
        this.visible = true;
        this._returnToSettings = !!(typeof startScreenManager !== 'undefined'
            && startScreenManager
            && (startScreenManager.showSettings
                || startScreenManager.overlayMode
                || startScreenManager.embeddedMode));
        if (typeof startScreenManager !== 'undefined' && startScreenManager) {
            if (startScreenManager.overlayMode) startScreenManager.hideOverlay();
            if (startScreenManager.embeddedMode) startScreenManager.hideEmbedded();
        }
        if (typeof settingsManager !== 'undefined' && settingsManager.hideSettings) {
            settingsManager.hideSettings();
        }
        const overlay = document.getElementById('difficultyEditorOverlay');
        if (overlay.parentNode !== document.body) document.body.appendChild(overlay);
        overlay.classList.remove('hidden');
        this.render();
    }

    hide() {
        this.visible = false;
        const overlay = document.getElementById('difficultyEditorOverlay');
        if (overlay) overlay.classList.add('hidden');
        if (this._returnToSettings && typeof startScreenManager !== 'undefined' && startScreenManager) {
            this._returnToSettings = false;
            startScreenManager.showSettings = true;
            startScreenManager.showCredits = false;
            if (startScreenManager.hasActiveProfile && startScreenManager.hasActiveProfile()
                && typeof homeStationUI !== 'undefined') {
                if (!homeStationUI.isVisible) {
                    homeStationUI.show({ skipPersist: true });
                }
                startScreenManager.show({ asOverlay: true, showSettings: true });
            } else {
                startScreenManager.show({ forceMenu: true });
            }
        }
    }

    makeSlider(label, key, min, max, step, value, onInput) {
        const row = document.createElement('div');
        row.className = 'de-slider-row';
        const title = document.createElement('label');
        title.textContent = label;
        const output = document.createElement('output');
        output.textContent = Number(value).toFixed(step < 1 ? 2 : 0);
        const input = document.createElement('input');
        input.type = 'range';
        input.min = min;
        input.max = max;
        input.step = step;
        input.value = value;
        input.dataset.key = key;
        input.addEventListener('input', () => {
            output.textContent = Number(input.value).toFixed(step < 1 ? 2 : 0);
            onInput(Number(input.value));
        });
        // Multipliers that differ from the neutral 1.00 stand out.
        const mark = () => row.classList.toggle('is-changed', step < 1 && Math.abs(Number(input.value) - 1) > 0.001);
        input.addEventListener('input', mark);
        mark();
        row.append(title, input, output);
        return row;
    }

    appendSection(root, state, key, title, fields, profile) {
        const rows = fields.map(([label, field, min, max, step]) => {
            const val = profile[field] != null ? profile[field] : 1;
            return this.makeSlider(label, field, min, max, step, val, (value) => {
                profile[field] = value;
            });
        });
        this._makeCard(root, state, key, title, rows);
    }

    _choices(box, values, current, onPick) {
        box.replaceChildren(...values.map(([id, label]) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'de-profile-btn' + (id === current ? ' active' : '');
            button.dataset.id = id;
            button.setAttribute('aria-pressed', id === current ? 'true' : 'false');
            button.textContent = label;
            button.addEventListener('click', () => onPick(id));
            return button;
        }));
    }

    render() {
        const manager = window.difficultyConfigManager;
        if (!manager) return;
        const factions = Object.keys(manager.factionProfiles);
        if (factions.indexOf(this.faction) < 0) this.faction = factions[0];
        this._choices(document.getElementById('deProfiles'),
            Object.keys(manager.profiles).map((id) => [id, id.toUpperCase()]), this.profileId,
            (id) => { this.profileId = id; this.render(); });
        this.renderAiPick();
        this.renderProfile();
    }

    /** Faction and ship tier of the AI card; picking one leaves the unsaved preset values alone. */
    renderAiPick() {
        const manager = window.difficultyConfigManager;
        const host = document.getElementById('deAiPick');
        const group = (title, values, current, onPick) => {
            const box = document.createElement('div');
            box.className = 'de-pick';
            const head = document.createElement('b');
            head.textContent = title;
            const list = document.createElement('div');
            this._choices(list, values, current, (id) => { onPick(id); this.renderAiPick(); this.renderAI(); });
            box.append(head, list);
            return box;
        };
        host.replaceChildren(
            group('FRAKTION', Object.keys(manager.factionProfiles).map((id) => [id, id.toUpperCase()]), this.faction, (id) => { this.faction = id; }),
            group('SCHIFFS-TIER', ['1', '2', '3', '4'].map((id) => [id, 'TIER ' + id]), this.tier, (id) => { this.tier = id; }));
    }

    renderProfile() {
        const root = document.getElementById('deControls');
        const profile = window.difficultyConfigManager.getProfile(this.profileId);
        const scroll = Array.from(root.querySelectorAll('.ste-col')).map((c) => c.scrollTop);
        root.innerHTML = '';
        root.classList.remove('ste-columns');
        const state = this.cardState();
        this.appendSection(root, state, 'de-global', 'GLOBAL · ' + this.profileId.toUpperCase(), [
            ['Enemy damage', 'enemyDamageMul', 0, 3, 0.05],
            ['Player damage', 'playerDamageMul', 0, 3, 0.05],
            ['Enemy health', 'enemyHealthMul', 0.25, 4, 0.05],
            ['Enemy speed', 'enemySpeedMul', 0.25, 3, 0.05],
            ['Number of enemies', 'enemyCountMul', 0.25, 3, 0.05],
            ['Max active enemies', 'enemyMaxActive', 1, 10, 1],
            ['Obstacle frequency', 'obstacleSpawnMul', 0.25, 3, 0.05]
        ], profile);
        const ai = document.createElement('div');
        ai.id = 'deAiBody';
        this._makeCard(root, state, 'de-ai', 'ENEMY AI', [ai]);
        this.appendSection(root, state, 'de-champion', 'CHAMPION', [
            ['Damage', 'championDamageMul', 0.25, 3, 0.05],
            ['Health', 'championHealthMul', 0.25, 4, 0.05],
            ['Speed', 'championSpeedMul', 0.25, 3, 0.05],
            ['Evasion', 'championEvasionMul', 0.25, 3, 0.05]
        ], profile);
        this.appendSection(root, state, 'de-side', 'SIDE ENEMIES', [
            ['Damage', 'sideDamageMul', 0.25, 3, 0.05],
            ['Health', 'sideHealthMul', 0.25, 4, 0.05],
            ['Speed', 'sideSpeedMul', 0.25, 3, 0.05],
            ['Count', 'sideCountMul', 0.25, 3, 0.05]
        ], profile);
        this.appendSection(root, state, 'de-boss', 'BOSS', [
            ['Damage', 'bossDamageMul', 0.25, 3, 0.05],
            ['Health', 'bossHealthMul', 0.25, 4, 0.05],
            ['Speed', 'bossSpeedMul', 0.25, 3, 0.05],
            ['Attack rate', 'bossAttackRateMul', 0.25, 3, 0.05]
        ], profile);
        this._applyCardOrder(root, 'main');
        this._layoutColumns(root);
        root.querySelectorAll('.ste-col').forEach((c, i) => { c.scrollTop = scroll[i] || 0; });
        root.dataset.profile = this.profileId;
        root._profileDraft = profile;
        this.renderAI();
    }

    renderAI() {
        const manager = window.difficultyConfigManager;
        const faction = this.faction;
        const tier = this.tier;
        const cfg = manager.factionProfiles[faction];
        const tierCfg = manager.tierProfiles[tier];
        const aiRoot = document.getElementById('deAiBody');
        if (!aiRoot || !cfg || !tierCfg) return;
        aiRoot.replaceChildren();
        const card = aiRoot.closest('.ste-card');
        card.dataset.faction = faction;
        card.querySelector('.ste-card-head').textContent = `ENEMY AI · ${faction.toUpperCase()} · TIER ${tier}`;
        [['Evasion', 'evasion'], ['Prediction', 'prediction'], ['Damage', 'damage']]
            .forEach(([label, key]) => {
                aiRoot.appendChild(this.makeSlider(label, key, 0, 3, 0.05, (cfg[key] || 1) * (tierCfg[key] || 1), (value) => {
                    cfg[key] = value / (tierCfg[key] || 1);
                }));
            });
        // Show this faction's boss kit so designers see the weapon + doctrine split.
        const kit = manager.getBossWeaponKit ? manager.getBossWeaponKit(faction) : null;
        const beh = manager.getBossBehaviorKit ? manager.getBossBehaviorKit(faction) : null;
        if (kit) {
            const note = document.createElement('dl');
            note.className = 'de-kit';
            const seq = beh && beh.patterns ? beh.patterns.join(' → ') : 'fan → aimed → sweep';
            [['BOSS-STIL', beh && beh.style ? beh.style : '?'], ['FAN', kit.fan], ['AIMED', kit.aimed],
                ['SWEEP', kit.sweep], ['ABFOLGE', seq]].forEach(([name, value]) => {
                const term = document.createElement('dt');
                term.textContent = name;
                const text = document.createElement('dd');
                text.textContent = value;
                note.append(term, text);
            });
            aiRoot.appendChild(note);
        }
    }

    save() {
        const root = document.getElementById('deControls');
        const draft = root._profileDraft;
        if (draft) window.difficultyConfigManager.setProfile(this.profileId, draft);
        window.difficultyConfigManager.setDifficulty(this.profileId);
        if (typeof settingsManager !== 'undefined') {
            settingsManager.settings.difficulty = this.profileId;
            settingsManager.applyDifficultySettings();
            settingsManager.updateSettingsDisplay();
        }
        if (typeof startScreenManager !== 'undefined' && startScreenManager.settingsItems) {
            const difficultyItem = startScreenManager.settingsItems.find((item) => item.name === 'Difficulty');
            if (difficultyItem) {
                difficultyItem.value = String(this.profileId || 'normal').toUpperCase();
            }
        }
        this.hide();
    }

    reset() {
        window.difficultyConfigManager.resetProfile(this.profileId);
        this.render();
    }
}

const difficultyEditorUI = new DifficultyEditorUI();
window.difficultyEditorUI = difficultyEditorUI;
