"use strict";

// Transmission Editor (dev mode → Settings → Transmission Editor):
// Edits the launch-cutscene "TRANSMISSION · n/4" dialogue beats (VFStoryDialogue.lines)
// plus each story path's title/blurb (story-paths.js). Overrides live in localStorage
// and are picked up immediately by VFStoryDialogue.forStory / plainBlurb and by
// story-paths.js' storyPathDefs() — no reload needed. Use EXPORT to copy the finished
// text back into story-dialogue.js / story-paths.js for a permanent change.
class TransmissionEditorUI {
    constructor() {
        this.overridesKey = 'vf_transmission_overrides_v1';
        this.selectedStoryId = null;
        // Settings of the shared card / column system (see the soundtrack editor).
        this.overlayId = 'transmissionEditorOverlay';
        this.cardsKey = 'vf-te-cards-geom';
        this.navKey = 'vf-te-nav-geom';
        this.optionCards = ['te-story', 'te-actions'];
        this.mainLabel = 'DIALOG';
        this.ensureOverlay();
    }

    loadOverrides() {
        try {
            const raw = localStorage.getItem(this.overridesKey);
            const parsed = raw ? JSON.parse(raw) : {};
            return (parsed && typeof parsed === 'object') ? parsed : {};
        } catch (e) { return {}; }
    }

    saveOverrides(all) {
        try {
            localStorage.setItem(this.overridesKey, JSON.stringify(all));
        } catch (e) { /* storage unavailable or quota exceeded */ }
        if (typeof VFStoryDialogue !== 'undefined' && VFStoryDialogue.invalidateOverrides) {
            VFStoryDialogue.invalidateOverrides();
        }
    }

    /** Drops an override entry once it no longer carries any real change. */
    _prune(entry) {
        if (!entry) return null;
        const hasTitle = typeof entry.title === 'string' && entry.title.trim();
        const hasBlurb = typeof entry.blurb === 'string' && entry.blurb.trim();
        const hasLines = Array.isArray(entry.lines) && entry.lines.length
            && entry.lines.some((l) => l && String(l.text || '').trim());
        return (hasTitle || hasBlurb || hasLines) ? entry : null;
    }

    patchOverride(storyId, patch) {
        const all = this.loadOverrides();
        const next = this._prune(Object.assign({}, all[storyId] || {}, patch));
        if (next) all[storyId] = next; else delete all[storyId];
        this.saveOverrides(all);
    }

    resetStory(storyId) {
        const all = this.loadOverrides();
        delete all[storyId];
        this.saveOverrides(all);
        this.render();
    }

    /** All story paths grouped by start kit, as defined in story-paths.js. */
    getStoryPathDefs() {
        if (typeof profileSelectionManager !== 'undefined' && profileSelectionManager.storyPathDefs) {
            try { return profileSelectionManager.storyPathDefs() || {}; } catch (e) { /* ignore */ }
        }
        return {};
    }

    findPath(storyId) {
        const defs = this.getStoryPathDefs();
        for (const kitId in defs) {
            const hit = (defs[kitId] || []).find((p) => p.id === storyId);
            if (hit) return { kitId, path: hit };
        }
        return null;
    }

    getBuiltinLines(storyId) {
        if (typeof VFStoryDialogue === 'undefined' || !VFStoryDialogue._build) return [];
        const map = VFStoryDialogue._build();
        return (map[storyId] || []).map((l) => ({ who: l.who, text: l.text }));
    }

    getBuiltinBlurb(storyId, fallback) {
        if (typeof VFStoryDialogue !== 'undefined' && VFStoryDialogue.synopsis[storyId]) {
            return VFStoryDialogue.synopsis[storyId];
        }
        return fallback || '';
    }

    /** Effective (override-aware) title/blurb/lines for a story path, plain-id lookup. */
    getEffective(storyId, builtinTitle, builtinBlurb) {
        const ov = this.loadOverrides()[storyId] || {};
        const builtinLines = this.getBuiltinLines(storyId);
        return {
            title: (typeof ov.title === 'string' && ov.title.trim()) ? ov.title : builtinTitle,
            blurb: (typeof ov.blurb === 'string' && ov.blurb.trim()) ? ov.blurb : this.getBuiltinBlurb(storyId, builtinBlurb),
            lines: (Array.isArray(ov.lines) && ov.lines.length) ? ov.lines.map((l) => ({ who: l.who || '', text: l.text || '' })) : builtinLines,
            overridden: !!this._prune(ov)
        };
    }

    ensureOverlay() {
        if (document.getElementById('transmissionEditorOverlay')) return;
        const overlay = document.createElement('div');
        overlay.id = 'transmissionEditorOverlay';
        overlay.className = 'difficulty-editor-overlay hidden';
        overlay.innerHTML = `
            <div class="difficulty-editor-panel">
                <header class="difficulty-editor-header">
                    <h2>TRANSMISSION EDITOR</h2>
                    <button type="button" class="pe-btn" id="teExportAll">EXPORT ALL</button>
                    <button type="button" class="de-close" id="teClose">×</button>
                </header>
                <div class="difficulty-editor-body">
                    <aside class="difficulty-editor-nav" id="teNav"></aside>
                    <main class="difficulty-editor-controls" id="teControls"></main>
                </div>
                <footer class="difficulty-editor-footer">
                    <button type="button" class="pe-btn" id="teBack">BACK</button>
                </footer>
            </div>`;
        document.body.appendChild(overlay);
        const q = (s) => overlay.querySelector(s);
        this._bindSplitter(q('.difficulty-editor-body'));
        q('#teNav').addEventListener('click', (e) => {
            const title = e.target.closest('.de-section-title');
            if (!title) return;
            const closed = title.classList.toggle('ste-collapsed');
            const state = this.cardState();
            state.closed['nav:' + title.parentElement.dataset.card] = closed;
            this.saveCardState(state);
            title.nextElementSibling.style.display = closed ? 'none' : '';
        });
        q('#teClose').addEventListener('click', () => this.hide());
        q('#teBack').addEventListener('click', () => this.hide());
        q('#teExportAll').addEventListener('click', () => this.exportAll());
        overlay.addEventListener('keydown', (e) => {
            if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) {
                if (e.key === 'Escape') this.hide();
                return;
            }
            e.stopPropagation();
            if (e.key === 'Escape') this.hide();
        });
    }

    show() {
        this.ensureOverlay();
        // VFStoryDialogue / ProfileSelectionManager live in the lazy-loaded profiles
        // bundle; pull it in if something opened this editor before that happened.
        if (typeof profileSelectionManager === 'undefined' && typeof window.ensureVfProfiles === 'function') {
            window.ensureVfProfiles(() => this.show());
            return;
        }
        this._returnToSettings = !!(typeof startScreenManager !== 'undefined' && startScreenManager
            && (startScreenManager.showSettings || startScreenManager.overlayMode || startScreenManager.embeddedMode));
        if (typeof startScreenManager !== 'undefined' && startScreenManager) {
            if (startScreenManager.overlayMode) startScreenManager.hideOverlay();
            if (startScreenManager.embeddedMode) startScreenManager.hideEmbedded();
        }
        if (typeof settingsManager !== 'undefined' && settingsManager.hideSettings) settingsManager.hideSettings();
        const overlay = document.getElementById('transmissionEditorOverlay');
        if (overlay.parentNode !== document.body) document.body.appendChild(overlay);
        overlay.classList.remove('hidden');
        if (!this.selectedStoryId) {
            const defs = this.getStoryPathDefs();
            const firstKit = Object.keys(defs)[0];
            const firstPath = firstKit && defs[firstKit][0];
            if (firstPath) this.selectedStoryId = firstPath.id;
        }
        this.render();
    }

    hide() {
        const overlay = document.getElementById('transmissionEditorOverlay');
        if (overlay) overlay.classList.add('hidden');
        if (this._returnToSettings && typeof startScreenManager !== 'undefined' && startScreenManager) {
            this._returnToSettings = false;
            startScreenManager.showSettings = true;
            startScreenManager.showCredits = false;
            if (startScreenManager.hasActiveProfile && startScreenManager.hasActiveProfile()
                && typeof homeStationUI !== 'undefined') {
                if (!homeStationUI.isVisible) homeStationUI.show({ skipPersist: true });
                startScreenManager.show({ asOverlay: true, showSettings: true });
            } else {
                startScreenManager.show({ forceMenu: true });
            }
        }
    }

    render() {
        this.renderNav();
        const host = document.getElementById('teControls');
        host.innerHTML = '';
        host.classList.remove('ste-columns');
        const found = this.selectedStoryId ? this.findPath(this.selectedStoryId) : null;
        if (!found) {
            const hint = document.createElement('p');
            hint.className = 'ss-code-hint';
            hint.textContent = 'Wähle links eine Transmission aus.';
            host.appendChild(hint);
            return;
        }
        this.renderStoryEditor(host, found.kitId, found.path);
    }

    /** List: one card per faction, inside it one group per start kit. */
    renderNav() {
        const nav = document.getElementById('teNav');
        if (!nav) return;
        const scroll = nav.scrollTop;
        nav.innerHTML = '';
        const defs = this.getStoryPathDefs();
        const overrides = this.loadOverrides();
        const el = (...a) => this._el(...a);
        const lists = {};
        Object.keys(defs).forEach((kitId) => {
            const faction = this._factionOfKit(kitId);
            if (!lists[faction]) {
                const title = document.createElement('div');
                title.className = 'de-section-title';
                title.textContent = faction.toUpperCase();
                lists[faction] = document.createElement('div');
                lists[faction].id = 'teList-' + faction;
                nav.append(title, lists[faction]);
            }
            const group = document.createElement('div');
            group.className = 'ste-group';
            const head = document.createElement('b');
            head.textContent = kitId.replace(/_/g, ' ').toUpperCase();
            group.appendChild(head);
            (defs[kitId] || []).forEach((path) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'de-profile-btn ste-wide';
                const own = this._prune(overrides[path.id]);
                // The story's own icon, as in the story selection.
                const icon = el('span', 'te-story-icon');
                if (typeof profileSelectionManager !== 'undefined' && profileSelectionManager.storyIconHtml) {
                    icon.innerHTML = profileSelectionManager.storyIconHtml(path.icon, 24);
                }
                b.append(icon, el('span', '', (own ? '✎ ' : '') + ((own && own.title) || path.title)));
                if (path.id === this.selectedStoryId) b.classList.add('pe-primary');
                b.addEventListener('click', () => {
                    this.selectedStoryId = path.id;
                    this.render();
                });
                group.appendChild(b);
            });
            lists[faction].appendChild(group);
        });
        this._buildNavCards(nav);
        nav.querySelectorAll('.de-section-title.ste-collapsed').forEach((title) => { title.nextElementSibling.style.display = 'none'; });
        nav.scrollTop = scroll;
    }

    /** The start kits per faction (as in profile-selection/core-kits.js); the rest are machine kits. */
    _factionOfKit(kitId) {
        const table = {
            terran: ['standard_issue', 'fleet_charter', 'engineer_corps', 'test_pilot'],
            kronax: ['clan_blood', 'warlord_tithe', 'raider_pack', 'duelist'],
            voidborn: ['void_drifter', 'rift_seeker', 'echo_deep', 'ascendant'],
            pirate: ['scavenger', 'smuggler', 'brigand', 'hauler_thief']
        };
        return Object.keys(table).find((f) => table[f].indexOf(kitId) >= 0) || 'machine';
    }

    _speakerColor(who) {
        const name = String(who || '').trim().toUpperCase();
        return { YOU: '#5dff8a', COMMAND: '#f2c14e', OPS: '#4fd1b8' }[name] || '#b784ff';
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

    _field(tag, value, label, onChange) {
        const input = document.createElement(tag);
        if (tag === 'input') input.type = 'text';
        input.value = value;
        input.spellcheck = false;
        input.setAttribute('aria-label', label);
        input.addEventListener('keydown', (e) => e.stopPropagation());
        input.addEventListener('change', () => onChange(input));
        return input;
    }

    /** Cards: STORY (title, card text) · ACTIONS · DIALOG lines · PREVIEW as the player reads it. */
    renderStoryEditor(host, kitId, path) {
        const eff = this.getEffective(path.id, path.title, path.blurb);
        const state = this.cardState();
        const el = (...a) => this._el(...a);

        // STORY
        const meta = el('p', 'ss-code-hint', kitId.replace(/_/g, ' ').toUpperCase() + ' · ' + path.id
            + (eff.overridden ? ' · ✎ geändert' : ' · Original'));
        const titleInput = this._field('input', eff.title, 'Titel', (input) => {
            this.patchOverride(path.id, { title: input.value.trim() || null });
            this.renderNav();
        });
        const blurb = this._field('textarea', eff.blurb, 'Kartentext', (input) => {
            this.patchOverride(path.id, { blurb: input.value.trim() || null });
            this.renderNav();
        });
        blurb.rows = 4;
        this._makeCard(host, state, 'te-story', 'STORY', [meta,
            el('label', 'te-label', 'TITEL'), titleInput,
            el('label', 'te-label', 'KARTENTEXT · Titelkarte und Logbuch'), blurb]);

        // ACTIONS: destructive left, confirming right.
        const buttons = el('div', 'de-slider-row ste-btn-row');
        buttons.append(
            this._button('RESET', () => {
                if (window.confirm('Änderungen für "' + path.id + '" verwerfen?')) this.resetStory(path.id);
            }),
            this._button('EXPORT STORY', () => this.exportStory(path)),
            this._button('▶ PREVIEW', () => this.previewStory(path), 'pe-primary'));
        const status = el('p', 'ss-code-hint');
        status.id = 'teStatus';
        this._makeCard(host, state, 'te-actions', 'ACTIONS', [
            el('p', 'ss-code-hint', 'Änderungen werden beim Verlassen eines Feldes gespeichert.'), buttons, status]);

        // DIALOG
        const lines = eff.lines.slice();
        const linesHost = el('div');
        const chat = el('div', 'te-chat');
        const commit = () => { this.patchOverride(path.id, { lines: lines.slice() }); this.renderNav(); renderChat(); };
        // Preview bubbles: click opens speaker and text for editing, drag the head to reorder.
        let openAt = -1;
        let dragFrom = -1;
        const saveFromChat = () => {
            this.patchOverride(path.id, { lines: lines.slice() });
            this.renderNav();
            renderLines();
        };
        const bubbleEditor = (i, paintHead) => {
            const box = el('div', 'te-bubble-edit');
            const chips = el('div', 'te-chips');
            const who = this._field('input', lines[i].who || '', 'Wer spricht, Zeile ' + (i + 1), (input) => setWho(input.value));
            who.placeholder = 'WER SPRICHT';
            const paint = () => {
                const name = String(lines[i].who || '').toUpperCase();
                chips.querySelectorAll('button').forEach((c) => c.setAttribute('aria-pressed', c.textContent === name ? 'true' : 'false'));
                paintHead();
            };
            const setWho = (value) => {
                lines[i] = Object.assign({}, lines[i], { who: value });
                who.value = value;
                paint();
                saveFromChat();
            };
            ['COMMAND', 'OPS', 'YOU'].forEach((name) => {
                const chip = this._button(name, () => setWho(name));
                chip.style.setProperty('--c', this._speakerColor(name));
                chips.appendChild(chip);
            });
            const text = this._field('textarea', lines[i].text || '', 'Was gesagt wird, Zeile ' + (i + 1), () => saveFromChat());
            text.rows = 2;
            text.placeholder = 'Was wird gesagt?';
            text.addEventListener('input', () => {
                lines[i] = Object.assign({}, lines[i], { text: text.value });
                paintHead();
                grow(text);
            });
            const row = el('div', 'te-line-head');
            row.append(chips, who, this._button('× LÖSCHEN', () => {
                lines.splice(i, 1);
                openAt = -1;
                saveFromChat();
                renderChat();
            }, 'te-delete'));
            box.append(el('label', 'te-label', 'WER'), row, el('label', 'te-label', 'WAS'), text);
            paint();
            return box;
        };
        const renderChat = () => {
            chat.replaceChildren(...lines.map((line, i) => {
                const bubble = el('div', 'te-bubble');
                const head = el('button', 'te-bubble-head');
                head.type = 'button';
                head.draggable = true;
                head.title = 'Klicken: bearbeiten · Ziehen: verschieben';
                head.setAttribute('aria-expanded', i === openAt ? 'true' : 'false');
                const name = el('b');
                const said = el('span');
                head.append(name, said);
                const paintHead = () => {
                    const who = String(lines[i].who || 'VOICE').toUpperCase();
                    bubble.classList.toggle('you', who === 'YOU');
                    bubble.style.setProperty('--c', this._speakerColor(who));
                    name.textContent = who + ' · ' + (i + 1) + '/' + lines.length;
                    said.textContent = lines[i].text || '…';
                };
                paintHead();
                bubble.appendChild(head);
                if (i === openAt) {
                    bubble.classList.add('open');
                    bubble.appendChild(bubbleEditor(i, paintHead));
                }
                head.addEventListener('click', () => {
                    openAt = openAt === i ? -1 : i;
                    renderChat();
                    const area = chat.querySelector('.te-bubble.open textarea');
                    if (area) { grow(area); area.focus(); }
                });
                head.addEventListener('dragstart', (e) => {
                    dragFrom = i;
                    if (e.dataTransfer) {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(i));
                    }
                });
                head.addEventListener('dragend', () => {
                    dragFrom = -1;
                    chat.querySelectorAll('.drop-before, .drop-after').forEach((n) => n.classList.remove('drop-before', 'drop-after'));
                });
                const after = (e) => {
                    const r = bubble.getBoundingClientRect();
                    return e.clientY > r.top + r.height / 2;
                };
                bubble.addEventListener('dragover', (e) => {
                    if (dragFrom < 0) return;
                    e.preventDefault();
                    bubble.classList.toggle('drop-after', after(e));
                    bubble.classList.toggle('drop-before', !after(e));
                });
                bubble.addEventListener('dragleave', () => bubble.classList.remove('drop-before', 'drop-after'));
                bubble.addEventListener('drop', (e) => {
                    if (dragFrom < 0) return;
                    e.preventDefault();
                    let to = i + (after(e) ? 1 : 0);
                    if (dragFrom < to) to--;
                    if (to !== dragFrom) {
                        const open = openAt >= 0 ? lines[openAt] : null;
                        lines.splice(to, 0, lines.splice(dragFrom, 1)[0]);
                        openAt = open ? lines.indexOf(open) : -1;
                        saveFromChat();
                    }
                    dragFrom = -1;
                    renderChat();
                });
                return bubble;
            }));
        };
        const focusLine = (i) => {
            const box = linesHost.children[i];
            if (!box) return;
            const card = box.closest('.ste-card');
            if (card && card.classList.contains('is-collapsed')) card.querySelector('.ste-card-head').click();
            const text = box.querySelector('textarea');
            grow(text);
            text.focus();
            box.scrollIntoView({ block: 'nearest' });
        };
        const grow = (area) => {
            area.style.height = 'auto';
            if (area.scrollHeight) area.style.height = (area.scrollHeight + 2) + 'px';
        };
        // A new line answers the previous one: after YOU comes COMMAND, otherwise YOU.
        const insert = (at) => {
            const before = String((lines[at - 1] || {}).who || '').toUpperCase();
            lines.splice(at, 0, { who: before === 'YOU' || !before ? 'COMMAND' : 'YOU', text: '' });
            commit();
            renderLines();
            focusLine(at);
        };
        const renderLines = () => {
            linesHost.replaceChildren(...lines.map((line, i) => {
                const box = el('div', 'te-line');
                const chips = el('div', 'te-chips');
                const paint = () => {
                    const name = String(lines[i].who || '').toUpperCase();
                    box.style.setProperty('--c', this._speakerColor(name));
                    chips.querySelectorAll('button').forEach((c) => c.setAttribute('aria-pressed', c.textContent === name ? 'true' : 'false'));
                };
                const setWho = (value) => {
                    lines[i] = Object.assign({}, lines[i], { who: value });
                    paint();
                    commit();
                };
                // Own senders go into the field; the three usual ones are one click.
                const who = this._field('input', line.who || '', 'Absender Zeile ' + (i + 1), (input) => setWho(input.value));
                who.placeholder = 'ABSENDER';
                ['COMMAND', 'OPS', 'YOU'].forEach((name) => {
                    const chip = this._button(name, () => { who.value = name; setWho(name); });
                    chip.style.setProperty('--c', this._speakerColor(name));
                    chips.appendChild(chip);
                });
                const move = (step) => {
                    const to = i + step;
                    if (to < 0 || to >= lines.length) return;
                    lines.splice(to, 0, lines.splice(i, 1)[0]);
                    commit();
                    renderLines();
                    focusLine(to);
                };
                const head = el('div', 'te-line-head');
                const up = this._button('↑', () => move(-1));
                const down = this._button('↓', () => move(1));
                const add = this._button('+', () => insert(i + 1));
                const remove = this._button('×', () => { lines.splice(i, 1); commit(); renderLines(); });
                up.title = 'Nach oben'; down.title = 'Nach unten'; add.title = 'Neue Zeile darunter'; remove.title = 'Zeile löschen';
                up.disabled = i === 0;
                down.disabled = i === lines.length - 1;
                head.append(el('i', '', String(i + 1)), chips, who, up, down, add, remove);
                const count = el('small', 'te-count');
                const text = this._field('textarea', line.text || '', 'Text Zeile ' + (i + 1), () => commit());
                text.rows = 1;
                text.placeholder = 'Zeile …';
                // Preview and length follow the typing; saving happens when the field is left.
                const typed = () => {
                    lines[i] = Object.assign({}, lines[i], { text: text.value });
                    count.textContent = text.value.length + ' Zeichen';
                    grow(text);
                    renderChat();
                };
                text.addEventListener('input', typed);
                text.addEventListener('keydown', (e) => {
                    if (e.key !== 'Enter' || e.shiftKey) return;
                    e.preventDefault();
                    insert(i + 1);
                });
                count.textContent = text.value.length + ' Zeichen';
                box.append(head, text, count);
                paint();
                return box;
            }));
            requestAnimationFrame(() => linesHost.querySelectorAll('textarea').forEach(grow));
        };
        renderLines();
        renderChat();
        this._makeCard(host, state, 'te-lines', 'DIALOG ZEILEN', [
            el('p', 'ss-code-hint', 'Enter = neue Zeile darunter · Shift+Enter = Umbruch · "YOU" wird im Spiel zum Pilotennamen.'), linesHost,
            this._button('+ ZEILE', () => insert(lines.length))]);
        this._makeCard(host, state, 'te-preview', 'SO LIEST ES DER SPIELER', [chat]);

        this._applyCardOrder(host, 'main');
        this._layoutColumns(host);
    }

    /** Launches the real launch-cutscene with the current (unsaved-to-code) edits. */
    previewStory(path) {
        if (typeof launchCutsceneManager === 'undefined') return;
        const eff = this.getEffective(path.id, path.title, path.blurb);
        const activeProfile = (typeof profileManager !== 'undefined' && profileManager.getActiveProfile)
            ? profileManager.getActiveProfile() : null;
        const faction = (activeProfile && activeProfile.faction) || 'pirate';
        const shipId = (activeProfile && activeProfile.activeShipId) || null;
        this.hide();
        launchCutsceneManager.play({
            faction,
            shipId,
            profile: activeProfile,
            story: {
                id: path.id,
                title: eff.title,
                blurb: eff.blurb,
                cut: path.cut,
                missions: path.missions,
                dialogue: eff.lines
            },
            onDone: () => this.show()
        });
    }

    _code(storyId, eff) {
        const linesCode = eff.lines
            .filter((l) => String(l.text || '').trim())
            .map((l) => '    D(' + JSON.stringify(l.who || 'VOICE') + ', ' + JSON.stringify(l.text) + '),')
            .join('\n');
        return [
            '// ——— ' + storyId + ' (' + eff.title + ') ———',
            '// → js/ui/profile-selection/story-dialogue.js : lines.' + storyId,
            storyId + ': [',
            linesCode,
            '],',
            '',
            '// → js/ui/profile-selection/story-dialogue.js : synopsis.' + storyId,
            storyId + ': ' + JSON.stringify(eff.blurb) + ',',
            '',
            '// → js/ui/profile-selection/story-paths.js : P(\'' + storyId + '\', title, ...)',
            'title: ' + JSON.stringify(eff.title)
        ].join('\n');
    }

    async _copyOrShow(text, status) {
        try {
            await navigator.clipboard.writeText(text);
            if (status) status.textContent = 'In die Zwischenablage kopiert — in story-dialogue.js / story-paths.js einfügen.';
        } catch (e) {
            this._showExportFallback(text);
            if (status) status.textContent = 'Zwischenablage blockiert — Text zum Kopieren eingeblendet.';
        }
    }

    _showExportFallback(text) {
        const host = document.querySelector('#teControls .ste-card-te-actions .ste-card-body')
            || document.getElementById('teControls');
        if (!host) return;
        const ta = document.createElement('textarea');
        ta.rows = 14;
        ta.style.width = '100%';
        ta.style.fontFamily = 'monospace';
        ta.style.fontSize = '11px';
        ta.value = text;
        ta.addEventListener('keydown', (e) => e.stopPropagation());
        host.appendChild(ta);
        ta.focus();
        ta.select();
    }

    exportStory(path) {
        const eff = this.getEffective(path.id, path.title, path.blurb);
        const status = document.getElementById('teStatus');
        this._copyOrShow(this._code(path.id, eff), status);
    }

    exportAll() {
        const overrides = this.loadOverrides();
        const ids = Object.keys(overrides).filter((id) => this._prune(overrides[id]));
        if (!ids.length) {
            window.alert('Keine Änderungen vorhanden.');
            return;
        }
        const defs = this.getStoryPathDefs();
        const blocks = ids.map((id) => {
            const found = this.findPath(id) || { path: { title: id, blurb: '' } };
            const eff = this.getEffective(id, found.path.title, found.path.blurb);
            return this._code(id, eff);
        });
        this._copyOrShow(blocks.join('\n\n'), null);
        window.alert(ids.length + ' geänderte Transmission(en) in die Zwischenablage kopiert.');
    }
}
// Same card and column system as the soundtrack editor (loaded just before this file).
// (A named list: a statement starting with "[" would attach to the class, which the bundle leaves without ";".)
const TE_SHARED_METHODS = ['cardState', 'saveCardState', '_makeSortable', '_applyCardOrder', '_buildNavCards', '_makeCard',
    '_bindSplitter', '_navTarget', '_makeStrip', '_layoutColumns'];
for (const name of TE_SHARED_METHODS) TransmissionEditorUI.prototype[name] = SoundtrackEditorUI.prototype[name];
const transmissionEditorUI = new TransmissionEditorUI();
