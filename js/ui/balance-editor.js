(function () {
    'use strict';

    const STORAGE_KEY = 'vf_balance_workbench_draft_v1';
    const NUMERIC_STAT = /(damage|health|armor|shield|speed|cooldown|energy|ammo|count|evasion|prediction|spawn|attack|rate|cost|regen|duration|range|mult|chance|experience|reward|xp|power|weight|interval|strength|pierce|potency|drop|hit|turn|level|tier|charge|capacity|radius|value|scrap|ore|crystal|voltex)/i;
    const CATEGORIES = [
        ['weapons', 'WEAPONS', '#ff765e'],
        ['ships', 'SHIPS', '#ffb347'],
        ['enemies', 'ENEMIES & BOSSES', '#ff765e'],
        ['abilities', 'ABILITIES', '#c887ff'],
        ['progression', 'MODULES & ECONOMY', '#61d8b5'],
        ['difficulty', 'DIFFICULTY', '#7dbbff']
    ];

    const clone = (value) => {
        try { return JSON.parse(JSON.stringify(value)); } catch (e) { return {}; }
    };

    class BalanceEditorUI {
        constructor() {
            this.category = 'weapons';
            this.selected = '';
            this.difficulty = 'normal';
            this.overlayId = 'balanceEditorOverlay';
            this.draft = this.loadDraft();
        }

        loadDraft() {
            try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}; } catch (e) { return {}; }
        }

        saveDraft() {
            try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.draft)); } catch (e) { this.toast('LOCAL STORAGE FULL'); }
        }

        escape(value) {
            return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        }

        ensureOverlay() {
            if (document.getElementById(this.overlayId)) return;
            const root = document.createElement('section');
            root.id = this.overlayId;
            root.className = 'balance-editor hidden';
            root.innerHTML = `
                <header class="be-head">
                    <div class="be-title"><small>DEV TOOLS / TOOLS</small><h2>BALANCE WORKBENCH</h2></div>
                    <div class="be-actions"><label class="be-diff-pick">PREVIEW <select id="beDifficultyPick" aria-label="Preview difficulty"><option value="easy">EASY</option><option value="normal" selected>NORMAL</option><option value="hard">HARD</option></select></label><span class="be-draft-state" id="beDraftState">LOCAL DRAFT</span>
                        <button type="button" data-be="reset">RESET DRAFT</button>
                        <button type="button" data-be="export" class="is-primary">EXPORT CHANGES</button>
                        <button type="button" data-be="close" aria-label="Close">×</button>
                    </div>
                </header>
                <div class="be-layout">
                    <aside class="be-sidebar"><nav id="beCategories" aria-label="Balance categories"></nav><div class="be-items-title">ITEMS</div><div id="beItems" class="be-items"></div></aside>
                    <main class="be-main" id="beMain"></main>
                </div>`;
            document.body.appendChild(root);
            root.addEventListener('click', (event) => {
                const action = event.target.closest('[data-be]');
                if (action) {
                    const key = action.dataset.be;
                    if (key === 'close') this.hide();
                    else if (key === 'reset') this.resetDraft();
                    else if (key === 'export') this.exportDraft();
                    return;
                }
                const cat = event.target.closest('[data-be-category]');
                if (cat) { this.category = cat.dataset.beCategory; this.selected = ''; this.render(); return; }
                const item = event.target.closest('[data-be-item]');
                if (item) { this.selected = item.dataset.beItem; this.render(); }
            });
            root.addEventListener('input', (event) => {
                const input = event.target.closest('[data-be-field]');
                if (!input) return;
                if (input.value.trim() === '') return;
                const value = Number(input.value);
                if (!Number.isFinite(value) || value < 0) return;
                const record = this.getRecords().find((r) => r.key === this.selected);
                if (!record) return;
                const path = input.dataset.beField;
                const changes = Object.assign({}, this.draft[this.selected] || {});
                changes[path] = value;
                this.draft[this.selected] = changes;
                this._exported = false;
                this.saveDraft();
                this.updateMetrics();
                document.getElementById('beDraftState').textContent = 'UNEXPORTED CHANGES';
            });
            root.querySelector('#beDifficultyPick').addEventListener('change', (event) => {
                this.difficulty = event.target.value;
                this.updateMetrics();
            });
            root.addEventListener('keydown', (event) => { if (event.key === 'Escape') this.hide(); });
        }

        show() {
            this.ensureOverlay();
            const root = document.getElementById(this.overlayId);
            root.classList.remove('hidden');
            root.style.display = 'flex';
            if (typeof startScreenManager !== 'undefined') {
                if (startScreenManager.overlayMode) startScreenManager.hideOverlay();
                if (startScreenManager.embeddedMode) startScreenManager.hideEmbedded();
            }
            if (typeof settingsManager !== 'undefined' && settingsManager.hideSettings) settingsManager.hideSettings();
            this.render();
            const dock = document.getElementById('vf-edit-dock');
            if (dock) { dock.dataset.currentEditor = 'balanceEditor'; const tile = dock.querySelector('[data-tools-action="balanceEditor"]'); if (tile) tile.classList.add('is-active'); }
        }

        hide() {
            const root = document.getElementById(this.overlayId);
            if (root) { root.classList.add('hidden'); root.style.display = 'none'; }
            const dock = document.getElementById('vf-edit-dock');
            if (dock) {
                const tile = dock.querySelector('[data-tools-action="balanceEditor"]');
                if (tile) tile.classList.remove('is-active');
                if (dock.dataset.currentEditor === 'balanceEditor') delete dock.dataset.currentEditor;
            }
        }

        sourceRecords(category) {
            const out = [];
            const add = (id, label, value, group, meta) => {
                if (value && typeof value === 'object') out.push({ key: group + ':' + id, id: String(id), label: String(label || id), group, base: clone(value), meta: meta || {} });
            };
            if (category === 'weapons' && typeof weaponConfigManager !== 'undefined') {
                weaponConfigManager.getIds().forEach((id) => add(id, weaponConfigManager.getWeapon(id).name, weaponConfigManager.getWeapon(id), 'weapons'));
            } else if (category === 'ships' && typeof shipConfigManager !== 'undefined') {
                shipConfigManager.getTypeIds().forEach((id) => add(id, shipConfigManager.getConfig(id).name, shipConfigManager.getConfig(id), 'ships'));
            } else if (category === 'enemies' && typeof enemyConfigManager !== 'undefined') {
                enemyConfigManager.getTypeIds().filter((id) => !/^player/.test(id)).forEach((id) => add(id, enemyConfigManager.getDisplayName(id), enemyConfigManager.getConfig(id), 'enemies'));
            } else if (category === 'abilities' && typeof abilityConfigManager !== 'undefined') {
                abilityConfigManager.getIds().forEach((id) => add(id, abilityConfigManager.getAbility(id).name, abilityConfigManager.getAbility(id), 'abilities'));
            } else if (category === 'difficulty' && typeof difficultyConfigManager !== 'undefined') {
                Object.keys(difficultyConfigManager.profiles).forEach((id) => add(id, id.toUpperCase(), difficultyConfigManager.getProfile(id), 'difficulty'));
            } else if (category === 'progression' && typeof balanceConfigManager !== 'undefined') {
                const b = balanceConfigManager;
                [['stage-health', 'Stage health curve', b.STAGE_HEALTH], ['stage-speed', 'Stage speed curve', b.STAGE_SPEED],
                    ['ttk-side', 'TTK · Side enemy', b.TTK.side], ['ttk-champion', 'TTK · Champion', b.TTK.champion], ['ttk-boss', 'TTK · Boss', b.TTK.boss],
                    ['weapon-role-power', 'Weapon role budgets', b.ROLE_POWER], ['weapon-hit-rate', 'Role hit rates', b.ROLE_HIT_RATE],
                    ['shop-power-tiers', 'Shop power tiers', b.SHOP_POWER_BUCKETS], ['shop-roll-ranges', 'Shop roll ranges', b.SHOP_ITEM_CLASSES]]
                    .forEach(([id, label, value]) => add(id, label, value, 'progression'));
                const eco = typeof economyConfig !== 'undefined' ? economyConfig : null;
                if (eco && eco.itemUpgradeTrackDefs) Object.keys(eco.itemUpgradeTrackDefs).forEach((bucket) => {
                    Object.keys(eco.itemUpgradeTrackDefs[bucket] || {}).forEach((track) => add(bucket + '-' + track, bucket.toUpperCase() + ' · ' + track.toUpperCase(), eco.itemUpgradeTrackDefs[bucket][track], 'progression'));
                });
                if (eco && eco.itemFireModes) Object.keys(eco.itemFireModes).forEach((id) => add('fire-mode-' + id, 'Fire mode · ' + id, eco.itemFireModes[id], 'progression'));
                if (eco && eco.moduleUpgradeDefs) Object.keys(eco.moduleUpgradeDefs).forEach((bucket) => {
                    Object.keys(eco.moduleUpgradeDefs[bucket] || {}).forEach((track) => add('module-' + bucket + '-' + track, 'MODULE · ' + bucket.toUpperCase() + ' · ' + track.toUpperCase(), eco.moduleUpgradeDefs[bucket][track], 'progression'));
                });
                if (eco && eco.stationUpgradeNodes) Object.keys(eco.stationUpgradeNodes).forEach((id) => add('station-' + id, 'STATION · ' + id.toUpperCase(), eco.stationUpgradeNodes[id], 'progression'));
                if (eco && eco.itemTuneUnlock) add('item-tune-unlock', 'Item tune · unlock costs', eco.itemTuneUnlock, 'progression');
                if (eco && eco.enemyDropScale) add('loot-drop-scale', 'Loot · enemy drop scale', eco.enemyDropScale, 'progression');
            }
            return out;
        }

        getRecords() { return this.sourceRecords(this.category); }

        recordDraft(record) {
            const value = clone(record.base);
            const patch = this.draft[record.key];
            if (patch && typeof patch === 'object') Object.keys(patch).forEach((path) => this.setPath(value, path, patch[path]));
            return value;
        }

        setPath(object, path, value) {
            const parts = path.split('.');
            let ref = object;
            for (let i = 0; i < parts.length - 1; i++) {
                const key = Array.isArray(ref) ? Number(parts[i]) : parts[i];
                if (ref[key] == null) return;
                ref = ref[key];
            }
            const last = parts[parts.length - 1];
            ref[Array.isArray(ref) ? Number(last) : last] = value;
        }

        numericFields(obj, path, out) {
            Object.keys(obj || {}).forEach((key) => {
                if (key[0] === '_') return;
                const value = obj[key];
                const p = path ? path + '.' + key : key;
                if (typeof value === 'number' && Number.isFinite(value) && NUMERIC_STAT.test(key)) out.push({ path: p, value });
                else if (value && typeof value === 'object' && !Array.isArray(value)) this.numericFields(value, p, out);
                else if (Array.isArray(value)) value.forEach((v, i) => {
                    if (typeof v === 'number' && NUMERIC_STAT.test(key)) out.push({ path: p + '.' + i, value: v });
                    else if (v && typeof v === 'object') this.numericFields(v, p + '.' + i, out);
                });
            });
            return out;
        }

        render() {
            const root = document.getElementById(this.overlayId);
            if (!root) return;
            const catHost = root.querySelector('#beCategories');
            catHost.innerHTML = CATEGORIES.map(([id, label, color]) => `<button type="button" data-be-category="${id}" class="be-cat${id === this.category ? ' is-active' : ''}" style="--be-accent:${color}">${label}</button>`).join('');
            const records = this.getRecords();
            if (!records.some((r) => r.key === this.selected)) this.selected = records[0] ? records[0].key : '';
            root.querySelector('#beItems').innerHTML = records.map((r) => `<button type="button" data-be-item="${this.escape(r.key)}" class="be-item${this.selected === r.key ? ' is-active' : ''}"><span>${this.escape(r.label)}</span><small>${this.escape(r.id)}</small>${this.draft[r.key] ? '<i>EDIT</i>' : ''}</button>`).join('') || '<p class="be-empty">No data available</p>';
            this.renderMain(records.find((r) => r.key === this.selected));
            const dirty = Object.keys(this.draft).length > 0;
            root.querySelector('#beDraftState').textContent = dirty ? (this._exported ? 'EXPORTED LOCAL DRAFT' : 'UNEXPORTED CHANGES') : 'LOCAL DRAFT';
        }

        renderMain(record) {
            const host = document.getElementById('beMain');
            if (!host) return;
            host.innerHTML = this.systemOverview() + (record ? this.itemPanel(record) : '<div class="be-empty">Select a balance item.</div>');
            this.updateMetrics();
        }

        systemOverview() {
            return `<section class="be-system"><header><small>BALANCE MAP</small><h3>FROM BASE STATS TO GAME FEEL</h3></header>
                <div class="be-flow"><div><b>BASE VALUES</b><span>weapon · ship · enemy · item</span></div><i>→</i><div><b>BUILD & ROLLS</b><span>slots · upgrades · shop</span></div><i>→</i><div><b>COMBAT OUTCOME</b><span>DPS · TTK · survival</span></div><i>→</i><div><b>DIFFICULTY</b><span>Easy · Normal · Hard</span></div></div></section>`;
        }

        itemPanel(record) {
            const value = this.recordDraft(record);
            const fields = this.numericFields(value, '', []);
            const table = fields.map((f) => {
                const base = this.getPath(record.base, f.path);
                return `<label class="be-field"><span>${this.escape(f.path.replaceAll('.', ' / '))}</span><small>${this.format(base)}</small><input type="number" min="0" step="any" data-be-field="${this.escape(f.path)}" value="${this.escape(f.value)}"></label>`;
            }).join('');
            const role = record.group === 'weapons' && typeof balanceConfigManager !== 'undefined' ? balanceConfigManager.getWeaponRole(record.id) : '';
            return `<section class="be-detail" data-be-group="${record.group}"><div class="be-detail-head"><div><small>${this.escape(record.group.toUpperCase())} / ${this.escape(record.id)}</small><h3>${this.escape(record.label)}</h3></div>${role ? `<span class="be-role">ROLE · ${this.escape(role.toUpperCase())}</span>` : ''}</div>
                ${record.group === 'weapons' ? '<section class="be-chart-card"><h4>WEAPON POWER · NORMALIZED TO LASER = 1.0</h4><div id="beWeaponChart" class="be-bars"></div><p class="be-chart-note" id="beWeaponNote"></p></section>' : ''}
                ${record.group === 'difficulty' ? '<section class="be-chart-card"><h4>PRESSURE PROFILE · RELATIVE TO NORMAL</h4><div id="beDifficultyChart" class="be-diff-chart"></div></section>' : ''}
                ${record.group === 'enemies' || record.group === 'ships' ? '<section class="be-chart-card"><h4>STAT PROFILE</h4><div id="beStatChart" class="be-stat-summary"></div></section>' : ''}
                ${record.group === 'progression' ? '<section class="be-chart-card"><h4>VALUE PREVIEW</h4><div id="beProgressionChart" class="be-stat-summary"></div></section>' : ''}
                ${record.group === 'abilities' ? '<section class="be-chart-card"><h4>ABILITY PROFILE</h4><div id="beAbilityChart" class="be-stat-summary"></div></section>' : ''}
                <section class="be-fields"><header><h4>EDITABLE STATS</h4><span>Changes stay in this local draft until exported.</span></header>${table || '<p class="be-empty">No numeric balance fields found.</p>'}</section></section>`;
        }

        updateMetrics() {
            const detail = document.querySelector('#balanceEditorOverlay .be-detail');
            if (!detail) return;
            const records = this.getRecords();
            if (this.category === 'weapons') this.renderWeaponChart(detail);
            else if (this.category === 'difficulty') this.renderDifficultyChart(detail);
            else if (this.category === 'ships' || this.category === 'enemies') this.renderStatSummary(detail, this.selected);
            else if (this.category === 'progression') this.renderProgression(detail, this.selected);
            else this.renderAbility(detail, this.selected);
        }

        renderWeaponChart(detail) {
            const host = detail.querySelector('#beWeaponChart');
            if (!host || typeof balanceConfigManager === 'undefined') return;
            const records = this.sourceRecords('weapons').map((r) => ({ ...r, value: this.recordDraft(r) }));
            const progression = Object.fromEntries(this.sourceRecords('progression').map((r) => [r.id, this.recordDraft(r)]));
            const overrides = {
                ROLE_POWER: progression['weapon-role-power'] || balanceConfigManager.ROLE_POWER,
                ROLE_HIT_RATE: progression['weapon-hit-rate'] || balanceConfigManager.ROLE_HIT_RATE,
                TTK: {
                    side: progression['ttk-side'] || balanceConfigManager.TTK.side,
                    champion: progression['ttk-champion'] || balanceConfigManager.TTK.champion,
                    boss: progression['ttk-boss'] || balanceConfigManager.TTK.boss
                }
            };
            const reports = balanceConfigManager.analyzeWeaponRegistry(Object.fromEntries(records.map((r) => [r.id, r.value])), overrides);
            const rows = reports.map((report) => ({ ...report, label: records.find((r) => r.id === report.id)?.label || report.id }))
                .sort((a, b) => b.power - a.power);
            host.innerHTML = rows.map((r) => `<div class="be-bar-row${r.withinBudget ? '' : ' is-warning'}" title="${this.escape(r.role)} · target ${r.target.toFixed(2)} · tolerance ±${r.slack.toFixed(2)}"><b>${this.escape(r.label)}</b><div class="be-bar-track"><i style="width:${Math.min(100, r.power / 1.6 * 100)}%"></i><em style="left:${Math.min(100, r.target / 1.6 * 100)}%"></em></div><strong>${r.power.toFixed(2)}${r.withinBudget ? '' : ' !'}</strong></div>`).join('');
            const selected = rows.find((r) => r.id === this.selected.replace('weapons:', ''));
            const note = detail.querySelector('#beWeaponNote');
            if (selected && note) {
                const profile = this.difficultyProfile();
                const healthMul = Math.max(.01, Number(profile.enemyHealthMul) || 1);
                const playerDamage = Math.max(.01, Number(profile.playerDamageMul) || 1);
                const ttk = ['side', 'champion', 'boss'].map((role) => (selected.ttk[role] * healthMul / playerDamage).toFixed(1) + 's');
                note.textContent = `${this.difficulty.toUpperCase()} · ${selected.power.toFixed(2)} POWER · ROLE TARGET ${selected.target.toFixed(2)} · ${selected.withinBudget ? 'WITHIN ROLE BUDGET' : 'OUTSIDE ROLE BUDGET'} · SIDE / CHAMPION / BOSS TTK ${ttk.join(' / ')}`;
            }
        }

        renderDifficultyChart(detail) {
            const host = detail.querySelector('#beDifficultyChart');
            if (!host || typeof difficultyConfigManager === 'undefined') return;
            const rows = Object.keys(difficultyConfigManager.profiles).map((id) => {
                const p = id === this.selected.replace('difficulty:', '') ? this.recordDraft(this.getRecords().find((r) => r.key === this.selected)) : difficultyConfigManager.getProfile(id);
                const pressure = (Number(p.enemyDamageMul) || 1) * Math.sqrt(Number(p.enemyHealthMul) || 1)
                    * Math.sqrt(Number(p.enemyCountMul) || 1) * Math.sqrt(Number(p.enemySpeedMul) || 1);
                return { id, p, pressure };
            });
            host.innerHTML = rows.map((r) => `<div class="be-diff-row"><b>${r.id.toUpperCase()}</b><div class="be-bar-track"><i style="width:${Math.min(100, r.pressure / 2 * 100)}%"></i></div><strong>${r.pressure.toFixed(2)}×</strong><small>HP ${Number(r.p.enemyHealthMul).toFixed(2)} · DMG ${Number(r.p.enemyDamageMul).toFixed(2)} · COUNT ${Number(r.p.enemyCountMul).toFixed(2)} · AI ${Number(r.evasionMul).toFixed(2)}</small></div>`).join('');
        }

        renderStatSummary(detail, key) {
            const host = detail.querySelector('#beStatChart');
            const r = this.getRecords().find((item) => item.key === key);
            if (!host || !r) return;
            const v = this.recordDraft(r);
            const fields = this.numericFields(v, '', []).slice(0, 12);
            let extra = '';
            if (r.group === 'enemies') {
                const profile = this.difficultyProfile();
                const laserDps = (typeof balanceConfigManager !== 'undefined' ? balanceConfigManager.REF_EDPS : 40) * (Number(profile.playerDamageMul) || 1);
                const hp = (Number(v.maxHealth) || 0) * (Number(profile.enemyHealthMul) || 1);
                extra = `<div><span>EST. TTK · ${this.difficulty.toUpperCase()} · LASER REF</span><b>${(hp / Math.max(1, laserDps)).toFixed(1)}s</b></div><div><span>INCOMING HIT · ${this.difficulty.toUpperCase()}</span><b>${((Number(v.damage) || Number(v.weaponDamage) || 0) * (Number(profile.enemyDamageMul) || 1)).toFixed(1)}</b></div>`;
            } else if (r.group === 'ships') {
                const health = (Number(v.maxHealth) || 0) + (Number(v.armor) || 0) + (Number(v.shieldMax) || 0);
                extra = `<div><span>COMBINED SURVIVABILITY</span><b>${this.format(health)}</b></div>`;
            }
            host.innerHTML = extra + fields.map((f) => `<div><span>${this.escape(f.path.replaceAll('.', ' / ').toUpperCase())}</span><b>${this.format(f.value)}</b></div>`).join('');
        }

        renderProgression(detail, key) {
            const host = detail.querySelector('#beProgressionChart');
            const r = this.getRecords().find((item) => item.key === key);
            if (!host || !r) return;
            host.innerHTML = this.numericFields(this.recordDraft(r), '', []).map((f) => `<div><span>${this.escape(f.path.replaceAll('.', ' / ').toUpperCase())}</span><b>${this.format(f.value)}</b></div>`).join('');
        }

        renderAbility(detail, key) {
            const host = detail.querySelector('#beAbilityChart');
            const r = this.getRecords().find((item) => item.key === key);
            if (!host || !r) return;
            const v = this.recordDraft(r);
            const fields = this.numericFields(v, '', []);
            host.innerHTML = `<p>${this.escape(v.description || v.uiDescription || v.type || 'Ability tuning')}</p>` + fields.map((f) => `<div><span>${this.escape(f.path.replaceAll('.', ' / ').toUpperCase())}</span><b>${this.format(f.value)}</b></div>`).join('');
        }

        difficultyProfile() {
            if (typeof difficultyConfigManager === 'undefined') return { enemyHealthMul: 1, enemyDamageMul: 1, playerDamageMul: 1 };
            const profile = difficultyConfigManager.getProfile(this.difficulty);
            Object.keys(this.draft['difficulty:' + this.difficulty] || {}).forEach((path) => this.setPath(profile, path, this.draft['difficulty:' + this.difficulty][path]));
            return profile;
        }

        getPath(object, path) { return path.split('.').reduce((value, key) => value == null ? undefined : value[Array.isArray(value) ? Number(key) : key], object); }
        format(value) { return Number.isFinite(Number(value)) ? Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 }) : String(value == null ? '—' : value); }

        resetDraft() {
            this.draft = {};
            this._exported = false;
            this.saveDraft();
            this.render();
            this.toast('DRAFT RESET');
        }

        exportDraft() {
            const changes = [];
            Object.keys(this.draft).forEach((key) => {
                const colon = key.indexOf(':');
                const group = key.slice(0, colon), id = key.slice(colon + 1);
                const record = this.sourceRecords(group).find((r) => r.id === id);
                Object.keys(this.draft[key] || {}).forEach((path) => changes.push({ group, id, path, from: record ? this.getPath(record.base, path) : null, to: this.draft[key][path] }));
            });
            const payload = { format: 'vf-balance-change-set-v1', createdAt: new Date().toISOString(), changes };
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url; link.download = 'vf-balance-changes.json';
            document.body.appendChild(link); link.click(); link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            this._exported = true;
            this.toast(changes.length + ' CHANGES EXPORTED');
        }

        toast(message) {
            const el = document.getElementById('beDraftState');
            if (!el) return;
            el.textContent = message;
            clearTimeout(this._toastTimer);
            this._toastTimer = setTimeout(() => { if (el.isConnected) el.textContent = Object.keys(this.draft).length ? (this._exported ? 'EXPORTED LOCAL DRAFT' : 'UNEXPORTED CHANGES') : 'LOCAL DRAFT'; }, 1400);
        }
    }

    window.balanceEditorUI = new BalanceEditorUI();
})();
