"use strict";

/**
 * Ability Editor — edit shared ability metadata (icon, cluster, type, …).
 * Open: Abilities viewer → EDIT / NEW
 */
class AbilityEditorUI {
    constructor() {
        this.visible = false;
        this.returnTo = null;
        this.selectedId = 'player_control';
        this.draft = null;
        // Settings of the shared card / column system (see the soundtrack editor).
        this.overlayId = 'abilityEditorOverlay';
        this.cardsKey = 'vf-ae-cards-geom';
        this.navKey = 'vf-ae-nav-geom';
        this.optionCards = ['ae-preview', 'ae-ident'];
        this.optLabel = 'FÄHIGKEIT';
        this.mainLabel = 'DETAILS';
    }

    /** Borrowed at first open: the soundtrack editor is loaded after this file. */
    _borrowCardSystem() {
        for (const name of ['cardState', 'saveCardState', '_makeSortable', '_applyCardOrder', '_buildNavCards', '_makeCard',
            '_bindSplitter', '_navTarget', '_makeStrip', '_layoutColumns']) {
            AbilityEditorUI.prototype[name] = SoundtrackEditorUI.prototype[name];
        }
    }

    ensureOverlay() {
        if (document.getElementById('abilityEditorOverlay')) return;

        const overlay = document.createElement('div');
        overlay.id = 'abilityEditorOverlay';
        overlay.className = 'difficulty-editor-overlay ability-editor-overlay hidden';
        overlay.innerHTML = `
            <div class="difficulty-editor-panel">
                <header class="difficulty-editor-header">
                    <h2>ABILITY EDITOR</h2>
                    <span class="ae-dirty" id="aeDirty" hidden>● UNGESPEICHERT</span>
                    <button type="button" class="de-close" id="aeX">×</button>
                </header>
                <div class="difficulty-editor-body">
                    <aside class="difficulty-editor-nav" id="aeList"></aside>
                    <main class="difficulty-editor-controls" id="aeControls"></main>
                </div>
                <footer class="difficulty-editor-footer">
                    <button type="button" class="pe-btn" id="aeClose">CLOSE</button>
                    <button type="button" class="pe-btn" id="aeNew">NEW</button>
                    <button type="button" class="pe-btn" id="aeReset">RESET</button>
                    <button type="button" class="pe-btn pe-primary" id="aeSave">SAVE</button>
                </footer>
            </div>
        `;
        document.body.appendChild(overlay);

        this._borrowCardSystem();
        this._bindSplitter(overlay.querySelector('.difficulty-editor-body'));
        overlay.querySelector('#aeList').addEventListener('click', (e) => {
            const title = e.target.closest('.de-section-title');
            if (!title) return;
            const closed = title.classList.toggle('ste-collapsed');
            const state = this.cardState();
            state.closed['nav:' + title.parentElement.dataset.card] = closed;
            this.saveCardState(state);
            title.nextElementSibling.style.display = closed ? 'none' : '';
        });
        overlay.querySelector('#aeX').addEventListener('click', () => this.hide());
        overlay.querySelector('#aeSave').addEventListener('click', () => this.save());
        overlay.querySelector('#aeReset').addEventListener('click', () => this.reset());
        overlay.querySelector('#aeNew').addEventListener('click', () => this.createNew());
        overlay.querySelector('#aeClose').addEventListener('click', () => this.hide());
        // Click on the ability icon: jump to its graphic in the asset generator.
        overlay.addEventListener('click', (e) => {
            const ico = e.target.closest && e.target.closest('.ae-preview-icon');
            if (!ico) return;
            ico.removeAttribute('title');
            this.jumpToGraphic();
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.visible) {
                e.preventDefault();
                this.hide();
            }
        });
    }

    persistMenuState() {
        if (typeof menuStateManager !== 'undefined' && this.visible) {
            menuStateManager.setScreen('ability-editor', {
                abilityId: this.selectedId,
                returnTo: this.returnTo
            });
        }
    }

    show(abilityId, fromRestore, options) {
        this.ensureOverlay();
        if (abilityId) this.selectedId = String(abilityId);
        if (options && options.returnTo) this.returnTo = options.returnTo;
        else if (!fromRestore) this.returnTo = null;
        this.loadDraft();
        this.visible = true;
        document.getElementById('abilityEditorOverlay').classList.remove('hidden');
        this.renderTypeSelect();
        this.renderControls();
        if (!fromRestore && typeof menuStateManager !== 'undefined') {
            menuStateManager.setScreen('ability-editor', {
                abilityId: this.selectedId,
                returnTo: this.returnTo
            });
        }
    }

    hide() {
        this.visible = false;
        const el = document.getElementById('abilityEditorOverlay');
        if (el) el.classList.add('hidden');
        const backTo = this.returnTo;
        this.returnTo = null;
        if (backTo === 'ability-viewer' && typeof abilityViewerUI !== 'undefined') {
            abilityViewerUI.show({ abilityId: this.selectedId });
            return;
        }
        if (backTo === 'defense-viewer' && typeof defenseViewerUI !== 'undefined') {
            defenseViewerUI.show({ defenseId: this.selectedId });
            return;
        }
        if (typeof menuStateManager !== 'undefined') {
            const container = document.querySelector('.game-container');
            const inGame = container && container.style.display !== 'none';
            menuStateManager.setScreen(inGame ? 'ingame' : 'start');
        }
    }

    loadDraft() {
        if (typeof abilityConfigManager === 'undefined') {
            this.draft = {
                id: this.selectedId,
                name: this.selectedId,
                description: '',
                icon: '◆',
                cluster: 'other',
                type: 'passive',
                tier: 1,
                uiDescription: '',
                custom: false
            };
            return;
        }
        this.draft = JSON.parse(JSON.stringify(abilityConfigManager.getAbility(this.selectedId)));
    }

    createNew() {
        if (typeof abilityConfigManager === 'undefined') return;
        const ability = abilityConfigManager.createAbility({ name: 'New Ability' });
        this.selectedId = ability.id;
        this.loadDraft();
        this.renderTypeSelect();
        this.renderControls();
        this.persistMenuState();
    }

    renderTypeSelect() {
        const root = document.getElementById('aeList');
        if (!root) return;
        const scroll = root.scrollTop;
        root.innerHTML = '';
        const ids = typeof abilityConfigManager !== 'undefined'
            ? abilityConfigManager.getIds()
            : [this.selectedId];
        // Grouped by cluster, each cluster in its own colour (icons tinted with it).
        const COL = { core: '#ffd24a', mobility: '#4fd1ff', offense: '#ff6a5d', defense: '#5dd6a0', combat: '#b987ff', other: '#8fa7bd' };
        const order = (typeof abilityConfigManager !== 'undefined' && abilityConfigManager.clusterOrder) || [{ id: 'other', label: 'OTHER' }];
        const metaOf = (id) => typeof abilityConfigManager !== 'undefined' ? abilityConfigManager.getAbility(id) : { icon: '◆', name: id };
        const known = order.map((c) => c.id);
        order.forEach((cl) => {
            const members = ids.filter((id) => {
                const c = metaOf(id).cluster || 'other';
                return (known.indexOf(c) >= 0 ? c : 'other') === cl.id;
            });
            if (!members.length) return;
            const color = COL[cl.id] || COL.other;
            const head = document.createElement('div');
            head.className = 'de-section-title';
            head.textContent = cl.label + ' · ' + members.length;
            const group = document.createElement('div');
            group.className = 'ae-cluster';
            group.id = 'aeList-' + (COL[cl.id] ? cl.id : 'other');
            group.style.setProperty('--cl', color);
            root.append(head, group);
            members.forEach((id) => {
                const meta = metaOf(id);
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'pe-planet-btn' + (id === this.selectedId ? ' active' : '');
                let iconHtml = typeof iconRenderer !== 'undefined' ? iconRenderer.imgHtml(meta.icon, 14, 'cv-ability-icon-img', color) : '';
                if (!iconHtml) iconHtml = typeof abilityConfigManager !== 'undefined' ? abilityConfigManager.resolveIconHtml(meta.icon, 14, 'cv-ability-icon-img') : meta.icon;
                btn.innerHTML = `${iconHtml} <span>${meta.name}</span>`;
                btn.addEventListener('click', () => {
                    this.selectedId = id;
                    this.loadDraft();
                    this.renderTypeSelect();
                    this.renderControls();
                    this.persistMenuState();
                });
                group.appendChild(btn);
            });
        });
        this._buildNavCards(root);
        root.querySelectorAll('.de-section-title.ste-collapsed').forEach((t) => { t.nextElementSibling.style.display = 'none'; });
        root.scrollTop = scroll;
    }

    /** Compare the draft with a freshly loaded copy of the saved config. */
    hasUnsavedChanges() {
        if (!this.draft) return false;
        const mine = this.draft;
        this.loadDraft();
        const saved = this.draft;
        this.draft = mine;
        return JSON.stringify(mine) !== JSON.stringify(saved);
    }

    jumpToGraphic() {
        const id = this.selectedId;
        const go = () => {
            this.hide();
            if (typeof startScreenManager !== 'undefined' && startScreenManager.openAssetGenerator) {
                startScreenManager.openAssetGenerator({ typeId: 'ability', selectedId: id });
            }
        };
        if (!this.hasUnsavedChanges()) { go(); return; }
        this.askSave(() => { this.save(); go(); }, () => { this.loadDraft(); go(); });
    }

    askSave(onSave, onDiscard) {
        const host = document.getElementById('abilityEditorOverlay');
        if (!host || host.querySelector('.ae-ask')) return;
        const box = document.createElement('div');
        box.className = 'ae-ask';
        box.innerHTML = '<div class="ae-ask-box" role="dialog" aria-label="Unsaved changes"><b>ÄNDERUNGEN SPEICHERN?</b>'
            + '<p>Diese Fähigkeit hat ungespeicherte Änderungen.</p><div class="ae-ask-row">'
            + '<button type="button" class="pe-btn" data-a="cancel">ABBRECHEN</button>'
            + '<button type="button" class="pe-btn" data-a="discard">VERWERFEN</button>'
            + '<button type="button" class="pe-btn pe-primary" data-a="save">SPEICHERN</button></div></div>';
        box.addEventListener('click', (e) => {
            e.stopPropagation();
            const btn = e.target.closest('[data-a]');
            if (!btn && e.target !== box) return;
            const a = btn ? btn.dataset.a : 'cancel';
            box.remove();
            if (a === 'save') onSave();
            else if (a === 'discard') onDiscard();
        });
        host.appendChild(box);
        box.querySelector('[data-a="save"]').focus();
    }

    /** Cards: preview · name and icon · classification · texts. */
    renderControls() {
        const root = document.getElementById('aeControls');
        if (!root || !this.draft) return;
        root.innerHTML = '';
        root.classList.remove('ste-columns');
        const state = this.cardState();
        const el = (tag, cls) => {
            const node = document.createElement(tag);
            if (cls) node.className = cls;
            return node;
        };
        const changed = () => { this.updatePreview(); this.markDirty(); };

        const preview = el('div', 'ae-preview');
        preview.append(el('span', 'ae-preview-icon'), el('span', 'ae-preview-name'));
        this._makeCard(root, state, 'ae-preview', 'VORSCHAU', [preview, el('div', 'ae-badges'), el('p', 'ae-preview-text')]);

        this._makeCard(root, state, 'ae-ident', 'NAME & ICON', [
            this.makeTextInput('Name', this.draft.name || '', (v) => { this.draft.name = v; changed(); }),
            this.makeTextInput('Icon key', this.draft.icon || '', (v) => { this.draft.icon = v || '◆'; changed(); })
        ]);

        const clusters = (typeof abilityConfigManager !== 'undefined'
            ? abilityConfigManager.clusterOrder.map((c) => c.id)
            : ['core', 'mobility', 'offense', 'defense', 'combat', 'other']);
        this._makeCard(root, state, 'ae-class', 'EINORDNUNG', [
            this.makeChoice('Cluster', this.draft.cluster || 'other', clusters, (v) => { this.draft.cluster = v; changed(); }),
            this.makeChoice('Type', this.draft.type || 'passive', ['passive', 'active'], (v) => { this.draft.type = v; changed(); }),
            this.makeSlider('Tier', this.draft.tier || 1, 1, 5, 1, (v) => { this.draft.tier = Math.round(v); changed(); })
        ]);

        this._makeCard(root, state, 'ae-text', 'TEXTE', [
            this.makeTextArea('Description', this.draft.description || '', (v) => { this.draft.description = v; changed(); }),
            this.makeTextArea('UI summary', this.draft.uiDescription || '', (v) => { this.draft.uiDescription = v; changed(); })
        ]);

        this._applyCardOrder(root, 'main');
        this._layoutColumns(root);
        this.updatePreview();
        this.markDirty();
    }

    markDirty() {
        const mark = document.getElementById('aeDirty');
        if (mark) mark.hidden = !this.hasUnsavedChanges();
    }

    updatePreview() {
        const root = document.getElementById('aeControls');
        if (!root || !this.draft) return;
        const d = this.draft;
        const icon = root.querySelector('.ae-preview-icon');
        if (icon) {
            icon.innerHTML = typeof abilityConfigManager !== 'undefined'
                ? abilityConfigManager.resolveIconHtml(d.icon || '◆', 32, 'cv-ability-icon-img')
                : (d.icon || '◆');
        }
        const name = root.querySelector('.ae-preview-name');
        if (name) name.textContent = d.name || d.id;
        const badges = root.querySelector('.ae-badges');
        if (badges) {
            badges.replaceChildren(...[d.cluster || 'other', d.type || 'passive', 'tier ' + (d.tier || 1)].map((text) => {
                const badge = document.createElement('span');
                badge.textContent = text;
                return badge;
            }));
        }
        const summary = root.querySelector('.ae-preview-text');
        if (summary) summary.textContent = d.uiDescription || d.description || '';
        const card = root.querySelector('.ste-card-ae-preview');
        if (card) card.dataset.cluster = d.cluster || 'other';
    }

    makeChoice(labelText, value, options, onChange) {
        const row = document.createElement('div');
        row.className = 'pe-row ae-choice';
        const label = document.createElement('label');
        label.textContent = labelText;
        const box = document.createElement('div');
        options.forEach((opt) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'pe-btn';
            button.dataset.value = opt;
            button.textContent = opt;
            button.setAttribute('aria-pressed', opt === value ? 'true' : 'false');
            button.addEventListener('click', () => {
                box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === button ? 'true' : 'false'));
                onChange(opt);
            });
            box.appendChild(button);
        });
        row.append(label, box);
        return row;
    }

    makeTextArea(labelText, value, onChange) {
        const row = document.createElement('div');
        row.className = 'pe-row ae-area';
        const label = document.createElement('label');
        label.textContent = labelText;
        const area = document.createElement('textarea');
        area.rows = 3;
        area.value = value;
        area.addEventListener('keydown', (e) => e.stopPropagation());
        area.addEventListener('input', () => onChange(area.value));
        row.append(label, area);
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
            onChange(v);
        });
        row.appendChild(label);
        row.appendChild(val);
        row.appendChild(input);
        return row;
    }

    makeTextInput(labelText, value, onChange) {
        const row = document.createElement('div');
        row.className = 'pe-row';
        const label = document.createElement('label');
        label.textContent = labelText;
        const input = document.createElement('input');
        input.type = 'text';
        input.value = value;
        input.className = 'pe-text-input';
        input.addEventListener('input', () => onChange(input.value));
        row.appendChild(label);
        row.appendChild(input);
        return row;
    }

    save() {
        if (typeof abilityConfigManager === 'undefined' || !this.draft) return;
        abilityConfigManager.setAbility(this.selectedId, this.draft);
        this.loadDraft();
        this.renderTypeSelect();
        this.renderControls();
        const header = document.querySelector('#abilityEditorOverlay .difficulty-editor-header h2');
        if (header) {
            const prev = header.textContent;
            header.textContent = 'SAVED';
            setTimeout(() => { header.textContent = prev || 'ABILITY EDITOR'; }, 700);
        }
    }

    reset() {
        if (typeof abilityConfigManager === 'undefined') return;
        abilityConfigManager.resetAbility(this.selectedId);
        this.loadDraft();
        this.renderControls();
    }
}

const abilityEditorUI = new AbilityEditorUI();
