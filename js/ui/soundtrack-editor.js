"use strict";

// Soundtrack Editor (dev mode → Settings → Soundtrack Editor):
// YouTube / local audio / vftrack JSON per screen·stage·enemy, plus planet
// tracker library import/export for LLM-authored chiptune loops.
// Kind `screen` owns start-screen Hauptmelodien (Start hub + Title fanfare).
class SoundtrackEditorUI {
    constructor() {
        this.selectedKind = 'screen';
        this.selectedId = 'start';
        // Where the editor was left; a reload brings it back like that.
        let saved = null;
        try { saved = JSON.parse(localStorage.getItem('vf_soundtrack_editor_v1') || 'null'); } catch (e) { saved = null; }
        if (saved) {
            this.selectedKind = saved.kind || this.selectedKind;
            this.selectedId = saved.id || this.selectedId;
            this.view = saved.view || (saved.tracker ? 'notes' : 'json');
            this.trackerPattern = saved.pattern || 0;
        }
        // Entries that no longer exist (custom screen types, faction themes) fall back to the start screen.
        const gone = (this.selectedKind === 'screen' && ['start', 'title'].indexOf(this.selectedId) < 0)
            || String(this.selectedId).indexOf('faction:') === 0;
        if (gone) { this.selectedKind = 'screen'; this.selectedId = 'start'; }
        this.ensureOverlay();
    }

    saveViewState(open) {
        if (open != null) this._open = open;
        try {
            localStorage.setItem('vf_soundtrack_editor_v1', JSON.stringify({
                open: !!this._open, kind: this.selectedKind, id: this.selectedId,
                view: this.view || 'json', pattern: this.trackerPattern || 0
            }));
        } catch (e) { /* storage unavailable */ }
    }

    getScreenEntries() {
        return [
            { id: 'start', key: 'menu', label: 'START SCREEN' },
            { id: 'title', key: 'title-intro', label: 'TITLE FANFARE' }
        ];
    }

    screenLibraryKey(id) {
        const hit = this.getScreenEntries().find((e) => e.id === id);
        return hit ? hit.key : String(id || 'menu');
    }

    getStageIds() {
        // The level manager belongs to the game instance; there is no global of its own.
        const levels = window.game && window.game.coreLevelManager;
        if (levels && levels.getAllStageIds) {
            try {
                const ids = levels.getAllStageIds();
                if (Array.isArray(ids) && ids.length) return ids;
            } catch (e) { /* fall through */ }
        }
        return [];
    }

    getEnemyTypeIds() {
        const ids = [];
        if (typeof enemyConfigManager !== 'undefined' && enemyConfigManager.getTypeIds) {
            try { ids.push(...enemyConfigManager.getTypeIds()); } catch (e) { /* ignore */ }
        }
        if (!ids.length && typeof planetConfigManager !== 'undefined' && planetConfigManager.availableEnemyTypes) {
            ids.push(...planetConfigManager.availableEnemyTypes);
        }
        ids.push('boss');
        return [...new Set(ids)];
    }

    getPlanetIds() {
        return ['mars', 'jupiter', 'saturn', 'neptune', 'pluto',
            'mars-boss', 'jupiter-boss', 'saturn-boss', 'neptune-boss', 'pluto-boss'];
    }

    getFactionIds() {
        if (typeof VFTrackerFactionCompose !== 'undefined') return VFTrackerFactionCompose.FACTIONS.slice();
        return ['terran', 'kronax', 'voidborn', 'pirate', 'machine'];
    }

    getFactionCombatKeys() {
        const out = [];
        this.getPlanetIds().filter((p) => p.indexOf('boss') === -1).forEach((p) => {
            this.getFactionIds().forEach((f) => {
                out.push(p + ':' + f);
                out.push(p + '-boss:' + f);
            });
        });
        return out;
    }

    getEndingKeys() {
        const out = ['victory', 'lose'];
        this.getFactionIds().forEach((f) => {
            out.push('victory:' + f);
            out.push('lose:' + f);
        });
        return out;
    }

    ensureOverlay() {
        if (document.getElementById('soundtrackEditorOverlay')) return;
        const overlay = document.createElement('div');
        overlay.id = 'soundtrackEditorOverlay';
        overlay.className = 'difficulty-editor-overlay hidden';
        overlay.innerHTML = `
            <div class="difficulty-editor-panel">
                <header class="difficulty-editor-header">
                    <h2>SOUNDTRACK EDITOR</h2>
                    <button type="button" class="pe-btn" id="steCurrentSelection"></button>
                    <button type="button" class="de-close" id="steClose">×</button>
                </header>
                <div class="difficulty-editor-body">
                    <aside class="difficulty-editor-nav">
                        <input type="search" id="steFilter" class="ste-filter" placeholder="Filter…" autocomplete="off">
                        <div class="de-section-title">SCREEN</div>
                        <div id="steScreenList"></div>
                        <div class="de-section-title">MEDIA OVERRIDE</div>
                        <div id="steMenuList"></div>
                        <div class="de-section-title">PLANET TRACKER</div>
                        <div id="stePlanetList"></div>
                        <div class="de-section-title">PLANET × FACTION</div>
                        <div id="steFactionList"></div>
                        <div class="de-section-title">VICTORY / LOSE</div>
                        <div id="steEndingList"></div>
                        <div class="de-section-title">MAP · SHOP · CORRIDOR</div>
                        <div id="steWorldList"></div>
                        <div class="de-section-title">STORY INTRO</div>
                        <div id="steIntroList"></div>
                        <div class="de-section-title">STAGES</div>
                        <div id="steStageList"></div>
                        <div class="de-section-title">ENEMY TYPES</div>
                        <div id="steEnemyList"></div>
                    </aside>
                    <main class="difficulty-editor-controls" id="steControls"></main>
                </div>
                <footer class="difficulty-editor-footer">
                    <button type="button" class="pe-btn" id="steBack">BACK</button>
                </footer>
            </div>`;
        document.body.appendChild(overlay);
        const q = (s) => overlay.querySelector(s);
        this._bindSplitter(overlay.querySelector('.difficulty-editor-body'));
        this._buildNavCards(overlay.querySelector('.difficulty-editor-nav'));
        q('#steFilter').addEventListener('input', () => this.applyFilter());
        q('.difficulty-editor-nav').addEventListener('click', (e) => {
            const t = e.target.closest('.de-section-title');
            if (!t) return;
            const closed = t.classList.toggle('ste-collapsed');
            const state = this.cardState();
            state.closed['nav:' + t.parentElement.dataset.card] = closed;
            this.saveCardState(state);
            this.applyFilter();
        });
        q('#steClose').addEventListener('click', () => this.hide());
        q('#steBack').addEventListener('click', () => this.hide());
        q('#steCurrentSelection').addEventListener('click', () => {
            const host = document.getElementById('steControls');
            if (host) host.scrollIntoView({ block: 'nearest' });
        });
        overlay.addEventListener('keydown', (e) => {
            if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) {
                if (e.key === 'Escape') this.hide();
                return;
            }
            e.stopPropagation();
            if (e.key === 'Escape') this.hide();
        });
    }

    renderNavButton(container, label, kind, id, hasMark, onRemove) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'de-profile-btn';
        b.dataset.key = id;
        b.textContent = (hasMark ? '♪ ' : '') + label + (onRemove ? ' ×' : '');
        if (kind === this.selectedKind && id === this.selectedId) b.classList.add('pe-primary');
        b.addEventListener('click', (e) => {
            if (onRemove && e.offsetX > b.clientWidth - 18) {
                if (window.confirm('Screentyp "' + label + '" entfernen?')) onRemove();
                return;
            }
            this.selectedKind = kind;
            this.selectedId = id;
            this.render();
        });
        container.appendChild(b);
    }

    cardState() {
        let state = null;
        try { state = JSON.parse(localStorage.getItem(this.cardsKey || 'vf-ste-cards-geom') || 'null'); } catch (e) { state = null; }
        return Object.assign({ nav: [], main: [], closed: {} }, state);
    }

    saveCardState(state) {
        try { localStorage.setItem(this.cardsKey || 'vf-ste-cards-geom', JSON.stringify(state)); } catch (e) { /* ignore */ }
    }

    /** Card system like GrafikRen: drag a card by its header; main cards also move between the two columns. */
    _makeSortable(column, card, head, columnKey) {
        head.draggable = true;
        head.addEventListener('dragstart', (e) => {
            this._dragCard = card;
            card.classList.add('ste-dragging');
            if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = 'move';
                try { e.dataTransfer.setData('text/plain', card.dataset.card); } catch (err) { /* ignore */ }
            }
        });
        card.addEventListener('dragover', (e) => {
            const drag = this._dragCard;
            const target = card.parentNode;
            if (!drag || drag === card) return;
            const columns = (node) => node.parentNode && node.parentNode.classList.contains('ste-col');
            if (drag.parentNode !== target && !(columns(drag) && columns(card))) return;
            e.preventDefault();
            const box = card.getBoundingClientRect();
            target.insertBefore(drag, e.clientY < box.top + box.height / 2 ? card : card.nextSibling);
        });
        card.addEventListener('drop', (e) => e.preventDefault());
        head.addEventListener('dragend', () => {
            this._dragCard = null;
            card.classList.remove('ste-dragging');
            const state = this.cardState();
            const main = card.parentNode.classList.contains('ste-col');
            const cards = main
                ? Array.from(card.parentNode.parentNode.querySelectorAll(':scope > .ste-col > .ste-card'))
                : Array.from(card.parentNode.querySelectorAll(':scope > .ste-card'));
            state[columnKey] = cards.map((c) => c.dataset.card);
            if (main) {
                state.where = state.where || {};
                cards.forEach((c) => { state.where[c.dataset.card] = c.parentNode.dataset.col; });
            }
            this.saveCardState(state);
        });
    }

    _applyCardOrder(column, columnKey) {
        const order = this.cardState()[columnKey];
        const cards = Array.from(column.querySelectorAll(':scope > .ste-card'));
        const rank = (card) => { const at = order.indexOf(card.dataset.card); return at < 0 ? order.length + cards.indexOf(card) : at; };
        cards.slice().sort((a, b) => rank(a) - rank(b)).forEach((card) => column.appendChild(card));
    }

    /** Left column: one card per section; the section title is its header (click = fold, as before). */
    _buildNavCards(nav) {
        const closed = this.cardState().closed;
        Array.from(nav.querySelectorAll(':scope > .de-section-title')).forEach((title) => {
            const list = title.nextElementSibling;
            if (!list) return;
            const card = document.createElement('section');
            card.className = 'ste-card';
            card.dataset.card = list.id;
            nav.insertBefore(card, title);
            card.append(title, list);
            title.classList.toggle('ste-collapsed', !!closed['nav:' + list.id]);
            this._makeSortable(nav, card, title, 'nav');
        });
        this._applyCardOrder(nav, 'nav');
        // Filter bar: ALL plus one icon button per list card (icon and colour of its header). Click again for all.
        // (Inside this method on purpose: the other editors borrow the card methods by name.)
        const old = nav.querySelector(':scope > .ste-filterbar');
        if (old) old.remove();
        const cards = Array.from(nav.querySelectorAll(':scope > .ste-card'));
        if (cards.length < 2 || nav.closest('#ceCols')) return;   // component editor: its TYPE card already is the filter
        const bar = document.createElement('div');
        bar.className = 'ste-filterbar';
        bar.setAttribute('role', 'group');
        bar.setAttribute('aria-label', 'Filter lists');
        const apply = () => {
            const only = this.cardState().navFilter;
            const known = cards.some((c) => c.dataset.card === only);
            cards.forEach((c) => c.classList.toggle('ste-filtered-out', known && c.dataset.card !== only));
            bar.querySelectorAll('button').forEach((b) => {
                const on = known ? b.dataset.card === only : !b.dataset.card;
                b.classList.toggle('is-on', on);
                b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
        };
        const add = (card) => {
            const title = card && card.querySelector('.de-section-title');
            const label = title ? title.textContent.trim() : 'ALL';
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.card = card ? card.dataset.card : '';
            b.title = label;
            b.setAttribute('aria-label', label);
            b.textContent = card ? label.slice(0, 3) : 'ALL';
            b.addEventListener('click', () => {
                const now = this.cardState();
                const pick = card && now.navFilter !== card.dataset.card ? card.dataset.card : null;
                now.navFilter = pick;
                if (pick) {   // a picked card opens
                    now.closed['nav:' + pick] = false;
                    title.classList.remove('ste-collapsed');
                    if (title.nextElementSibling) title.nextElementSibling.style.display = '';
                }
                this.saveCardState(now);
                apply();
            });
            bar.appendChild(b);
            // A card that gets merged into another one (possibly after this point) loses its button.
            if (title) {
                const prune = () => { if (title.classList.contains('ste-merged')) b.remove(); };
                new MutationObserver(prune).observe(title, { attributes: true, attributeFilter: ['class'] });
                prune();
            }
            if (title) requestAnimationFrame(() => {
                const style = getComputedStyle(title);
                const icon = style.getPropertyValue('--ico').trim();
                const color = style.getPropertyValue('--s').trim() || style.getPropertyValue('--agc').trim();
                if (color) b.style.setProperty('--s', color);
                if (icon) {
                    b.style.setProperty('--ico', icon);
                    b.classList.add('has-ico');
                    b.textContent = '';
                }
            });
        };
        add(null);
        cards.forEach(add);
        nav.insertBefore(bar, cards[0]);
        apply();
    }

    /** Right column: INFO, SOURCE (media overrides), ACTIONS and EDITOR cards around what was just rendered. */
    _buildMainCards(host) {
        const nodes = Array.from(host.children);
        const editors = nodes.filter((n) => n.matches('textarea, .ste-score'));
        const tracker = nodes.find((n) => n.matches('.ste-tracker'));
        if (!editors.length) return;
        const toolbar = nodes.find((n) => n.matches('.ste-toolbar'));
        const status = nodes.find((n) => n.id === 'steTrackerStatus');
        const rest = nodes.filter((n) => editors.indexOf(n) < 0 && n !== toolbar && n !== status && n !== tracker && n.type !== 'file');
        const firstControl = rest.findIndex((n) => n.matches('.de-slider-row'));
        const info = firstControl < 0 ? rest : rest.slice(0, firstControl);
        // Media overrides: the YouTube / file rows, without the tracker heading that follows them.
        const source = firstControl < 0 ? [] : rest.slice(firstControl);
        const tail = [];
        while (source.length && source[source.length - 1].matches('.de-section-title, .ss-code-hint')) tail.unshift(source.pop());
        const state = this.cardState();
        const make = (key, label, children) => this._makeCard(host, state, key, label, children);
        make('info', 'INFO', info.concat(tail));
        make('source', 'SOURCE · YOUTUBE / AUDIO', source);
        make('actions', 'ACTIONS', [toolbar, status].filter(Boolean));
        make('editor', 'EDITOR', editors);
        make('tracker', 'TRACKER', [tracker].filter(Boolean));
        make('styles', 'STYLE BANKS · MUSIC EDITOR', [this._styleBankHost()]);
        this._applyCardOrder(host, 'main');
        this._layoutColumns(host);
    }

    _makeCard(host, state, key, label, children) {
            if (!children.length) return;
            const card = document.createElement('section');
            card.className = 'ste-card ste-card-' + key + (state.closed[key] ? ' is-collapsed' : '');
            card.dataset.card = key;
            const head = document.createElement('button');
            head.type = 'button';
            head.className = 'ste-card-head';
            head.textContent = label;
            head.setAttribute('aria-expanded', state.closed[key] ? 'false' : 'true');
            head.addEventListener('click', () => {
                const closed = card.classList.toggle('is-collapsed');
                head.setAttribute('aria-expanded', closed ? 'false' : 'true');
                const now = this.cardState();
                now.closed[key] = closed;
                this.saveCardState(now);
            });
            const body = document.createElement('div');
            body.className = 'ste-card-body';
            body.append(...children);
            // ⇕ fills the free height of the column; the grip under the card sets a fixed height.
            const fill = document.createElement('span');
            fill.className = 'ste-card-fill';
            fill.setAttribute('role', 'button');
            fill.title = 'Fill the free height';
            head.appendChild(fill);
            const grip = document.createElement('div');
            grip.className = 'ste-card-grip';
            grip.title = 'Drag: card height (double-click: default)';
            const size = () => {
                const now = this.cardState();
                const full = !!(now.fill || {})[key];
                const h = (now.height || {})[key];
                card.classList.toggle('is-fill', full);
                card.classList.toggle('is-sized', !full && !!h);
                card.style.height = !full && h ? h + 'px' : '';
                fill.setAttribute('aria-pressed', full ? 'true' : 'false');
            };
            const keep = (name, value) => {
                const now = this.cardState();
                now[name] = Object.assign({}, now[name], { [key]: value });
                this.saveCardState(now);
            };
            fill.addEventListener('click', (e) => {
                e.stopPropagation();
                keep('fill', !(this.cardState().fill || {})[key]);
                if (card.classList.contains('is-collapsed')) head.click();
                size();
            });
            grip.addEventListener('pointerdown', (e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                grip.setPointerCapture(e.pointerId);
                const y0 = e.clientY, h0 = card.offsetHeight;
                const scale = card.getBoundingClientRect().height / h0 || 1;
                const move = (m) => {
                    keep('fill', false);
                    keep('height', Math.round(Math.max(70, h0 + (m.clientY - y0) / scale)));
                    size();
                };
                const up = () => {
                    grip.removeEventListener('pointermove', move);
                    grip.removeEventListener('lostpointercapture', up);
                };
                grip.addEventListener('pointermove', move);
                grip.addEventListener('lostpointercapture', up);
            });
            grip.addEventListener('dblclick', () => { keep('height', 0); size(); });
            card.append(head, body, grip);
            size();
            host.appendChild(card);
            this._makeSortable(host, card, head, 'main');
    }

    /** Startup sound: presets and actions on top, then the controls of the startup sound editor as cards. */
    _renderStartup(host) {
        if (typeof startupSoundEditorUI === 'undefined') return;
        const ui = startupSoundEditorUI;
        const button = (label, onClick, primary) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'pe-btn' + (primary ? ' pe-primary' : '');
            b.textContent = label;
            b.addEventListener('click', onClick);
            return b;
        };
        const row = (children) => {
            const d = document.createElement('div');
            d.className = 'de-slider-row ste-btn-row';
            d.append(...children);
            return d;
        };
        const use = (params) => {
            ui.params = params;
            ui.render();
            startupSound.play(ui.params, true);
        };
        const body = document.createElement('div');
        ui.mount(body, () => {
            const groups = { code: [], voice: [], notes: [] };
            let key = 'code';
            Array.from(body.children).forEach((node) => {
                const name = node.matches('.de-section-title') ? node.textContent : '';
                if (name === 'CODE' || name === 'VOICE' || name === 'NOTES') { key = name.toLowerCase(); return; }
                groups[key].push(node);
            });
            host.innerHTML = '';
            const state = this.cardState();
            const presets = Object.keys(startupSound.presets)
                .map((n) => button(n, () => use(startupSound.clone(startupSound.presets[n]))));
            this._makeCard(host, state, 'ss-actions', 'ACTIONS', [
                row(presets.concat(button('RANDOMIZE', () => use(startupSound.randomize())))),
                row([
                    button('▶ PLAY', () => startupSound.play(ui.params, true)),
                    button('APPLY CODE', () => ui.syncParamsFromCode(true)),
                    button('SAVE', () => { if (ui.syncParamsFromCode(false)) startupSound.save(ui.params); }, true)
                ])
            ]);
            this._makeCard(host, state, 'ss-code', 'CODE', groups.code);
            this._makeCard(host, state, 'ss-voice', 'VOICE', groups.voice);
            this._makeCard(host, state, 'ss-notes', 'NOTES', groups.notes);
            this._applyCardOrder(host, 'main');
            this._layoutColumns(host);
        });
    }

    /** Column strips like GrafikRen: click = hide / show, drag = resize the column left of the strip. */
    _bindSplitter(body) {
        const nav = body.querySelector('.difficulty-editor-nav');
        let saved = 0;
        try { saved = Number(localStorage.getItem(this.navKey || 'vf-ste-nav-geom')) || 0; } catch (e) { saved = 0; }
        if (saved) body.style.setProperty('--ste-nav', saved + 'px');
        body.insertBefore(this._makeStrip('list', 'LIST', nav, () => null), nav);
    }

    _navTarget() {
        const body = document.querySelector('#' + (this.overlayId || 'soundtrackEditorOverlay') + ' .difficulty-editor-body');
        const nav = body && body.querySelector('.difficulty-editor-nav');
        if (!nav || !nav.offsetWidth) return null;
        return {
            el: nav,
            set: (w) => body.style.setProperty('--ste-nav', Math.max(150, w) + 'px'),
            store: () => { try { localStorage.setItem(this.navKey || 'vf-ste-nav-geom', String(nav.offsetWidth)); } catch (e) { /* ignore */ } },
            reset: () => { body.style.removeProperty('--ste-nav'); try { localStorage.removeItem(this.navKey || 'vf-ste-nav-geom'); } catch (e) { /* ignore */ } }
        };
    }

    _makeStrip(key, label, column, target) {
        const bar = document.createElement('div');
        bar.className = 'ste-colbar';
        bar.dataset.col = key;
        bar.tabIndex = 0;
        bar.setAttribute('role', 'button');
        const closed = () => !!(this.cardState().cols || {})[key];
        const save = (name, value) => {
            const state = this.cardState();
            state.cols = Object.assign({}, state.cols, { [name]: value });
            this.saveCardState(state);
        };
        const apply = () => {
            const off = closed();
            column.classList.toggle('ste-col-collapsed', off);
            bar.classList.toggle('on', off);
            bar.setAttribute('aria-expanded', off ? 'false' : 'true');
            bar.title = (off ? 'Show ' : 'Hide ') + label + (key === 'list' ? '' : ' · drag to resize');
            bar.innerHTML = '<span>' + (off ? '▸' : '◂') + '</span><span class="ste-colbar-t">' + label + '</span>';
            if (!off) return;
            // Collapsed: the icons of the cards inside; a click on one opens the column with that card.
            column.querySelectorAll('.ste-card').forEach((card) => {
                const head = card.querySelector(':scope > .ste-card-head, :scope > .de-section-title');
                if (!head) return;
                const style = getComputedStyle(head);
                const icon = document.createElement('i');
                icon.dataset.label = head.textContent.trim();
                icon.style.setProperty('--ico', style.getPropertyValue('--ico'));
                icon.style.background = style.color;
                icon.addEventListener('click', () => {
                    if (card.classList.contains('is-collapsed') || head.classList.contains('ste-collapsed')) head.click();
                });
                bar.appendChild(icon);
            });
        };
        let dragged = false;
        bar.addEventListener('click', () => {
            if (dragged) { dragged = false; return; }
            save(key, !closed());
            apply();
        });
        bar.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            e.stopPropagation();
            bar.click();
        });
        bar.addEventListener('pointerdown', (e) => {
            const left = target();
            dragged = false;
            if (e.button !== 0 || !left || e.target.tagName === 'I') return;
            const x0 = e.clientX, w0 = left.el.offsetWidth;
            // The stage may be scaled: pointer pixels per layout pixel.
            const scale = left.el.getBoundingClientRect().width / w0 || 1;
            const move = (ev) => {
                if (!dragged && Math.abs(ev.clientX - x0) < 4) return;
                dragged = true;
                left.set(Math.round(w0 + (ev.clientX - x0) / scale));
            };
            const up = () => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
                if (dragged) left.store();
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up);
        });
        // Collapsed: hovering the icons widens them into labelled rows; a click opens the column at that card.
        let fly = null, watch = null;
        const closeFly = () => {
            if (watch) document.removeEventListener('pointermove', watch, true);
            watch = null;
            if (fly) fly.remove();
            fly = null;
        };
        bar.addEventListener('mouseover', (e) => {
            if (fly || e.target.tagName !== 'I' || !closed()) return;
            const icons = Array.from(bar.querySelectorAll('i'));
            const box = bar.getBoundingClientRect();
            const WIDTH = 230;
            const right = box.left + WIDTH > window.innerWidth;
            const left = right ? box.right - WIDTH : box.left;
            fly = document.createElement('div');
            fly.className = 'ste-fly' + (right ? ' is-right' : '');
            icons.forEach((icon, i) => {
                const r = icon.getBoundingClientRect();
                const next = icons[i + 1];
                const row = document.createElement('div');
                row.setAttribute('role', 'menuitem');
                row.style.cssText = 'left:' + left + 'px;top:' + (r.top - 6) + 'px;width:' + WIDTH + 'px;height:' + (next ? next.getBoundingClientRect().top - r.top : r.height + 12) + 'px';
                row.style.setProperty('--c', icon.style.background || '#7cc4ff');
                const face = document.createElement('i');
                face.style.setProperty('--ico', icon.style.getPropertyValue('--ico'));
                row.append(face, document.createTextNode(icon.dataset.label || icon.title));
                row.addEventListener('click', (ev) => { ev.stopPropagation(); closeFly(); bar.click(); icon.click(); });
                fly.appendChild(row);
            });
            document.documentElement.appendChild(fly);
            const top = icons[0].getBoundingClientRect().top, bottom = icons[icons.length - 1].getBoundingClientRect().bottom;
            // By pointer position only: enter / leave events would make the rows flicker.
            watch = (m) => {
                if (!bar.isConnected || m.clientX < left - 8 || m.clientX > left + WIDTH + 8 || m.clientY < top - 10 || m.clientY > bottom + 10) closeFly();
            };
            document.addEventListener('pointermove', watch, true);
        });
        bar.addEventListener('click', closeFly);

        // Icons need computed styles, so wait until the column is in the document.
        apply();
        requestAnimationFrame(apply);
        return bar;
    }

    /** Spread the main cards over two columns (OPTIONS, EDITOR), each behind its own strip. */
    _layoutColumns(host) {
        const cards = Array.from(host.querySelectorAll(':scope > .ste-card'));
        if (!cards.length) return;
        const state = this.cardState();
        const where = state.where || {};
        const options = this.optionCards || ['info', 'source', 'actions', 'ss-actions', 'ss-voice'];
        const make = (key) => {
            const col = document.createElement('div');
            col.className = 'ste-col';
            col.dataset.col = key;
            // Dropping on the free space moves the card to the end of this column.
            col.addEventListener('dragover', (e) => {
                const drag = this._dragCard;
                if (!drag || e.target !== col || !drag.parentNode.classList.contains('ste-col')) return;
                e.preventDefault();
                col.appendChild(drag);
            });
            return col;
        };
        const opt = make('opt');
        const ed = make('ed');
        cards.forEach((card) => {
            const key = card.dataset.card;
            ((where[key] || (options.indexOf(key) >= 0 ? 'opt' : 'ed')) === 'opt' ? opt : ed).appendChild(card);
        });
        const setOpt = (w) => { opt.style.flex = w ? '0 0 ' + Math.max(220, w) + 'px' : ''; };
        const storeOpt = (w) => {
            const now = this.cardState();
            now.cols = Object.assign({}, now.cols, { optW: w });
            this.saveCardState(now);
        };
        setOpt((state.cols || {}).optW);
        const optTarget = () => (opt.offsetWidth
            ? { el: opt, set: setOpt, store: () => storeOpt(opt.offsetWidth) }
            : this._navTarget());
        host.classList.add('ste-columns');
        host.append(
            this._makeStrip('opt', this.optLabel || 'OPTIONS', opt, () => this._navTarget()), opt,
            this._makeStrip('ed', this.mainLabel || 'EDITOR', ed, optTarget), ed
        );
        if (!host._vfColumnPanBound) {
            host._vfColumnPanBound = true;
            let pan = null;
            host.addEventListener('contextmenu', (e) => {
                if (e.target.closest('img, canvas, picture, video, [style*="background-image"]')) return;
                if (typeof startScreenManager !== 'undefined' && startScreenManager.devMode) e.preventDefault();
            });
            host.addEventListener('pointerdown', (e) => {
                if (typeof startScreenManager === 'undefined' || !startScreenManager.devMode || e.button !== 2) return;
                if (e.target.closest('img, canvas, picture, video, [style*="background-image"]')) return;
                const column = e.target.closest('.ste-col');
                if (!column || !host.contains(column)) return;
                e.preventDefault();
                pan = { column: column, pointerId: e.pointerId };
                try { host.setPointerCapture(e.pointerId); } catch (err) { /* pointer may already be released */ }
                if (host.requestPointerLock) host.requestPointerLock();
                column.classList.add('vf-dev-column-panning');
            });
            host.addEventListener('pointermove', (e) => {
                if (!pan) return;
                const dy = e.movementY || 0;
                pan.column.scrollTop -= dy;
                const dir = dy > 0 ? 'up' : dy < 0 ? 'down' : '';
                if (dir) { pan.column.dataset.panDirection = dir; pan.column.style.setProperty('--vf-pan-shift', Math.min(20, Math.abs(dy)) + 'px'); }
            });
            const endPan = () => {
                if (!pan) return;
                pan.column.classList.remove('vf-dev-column-panning');
                delete pan.column.dataset.panDirection;
                pan.column.style.removeProperty('--vf-pan-shift');
                try { if (host.hasPointerCapture(pan.pointerId)) host.releasePointerCapture(pan.pointerId); } catch (err) { /* already released */ }
                if (document.pointerLockElement === host && document.exitPointerLock) document.exitPointerLock();
                pan = null;
            };
            host.addEventListener('pointerup', endPan);
            host.addEventListener('pointercancel', endPan);
        }
    }

    /** Map, shop, corridor and story intro pieces, grouped like the other sections. */
    _renderWorldNav() {
        const planets = this.getPlanetIds().filter((p) => !/-boss$/.test(p));
        const fill = (listId, groups) => {
            const list = document.getElementById(listId);
            if (!list) return;
            list.replaceChildren(...groups.map(([head, color, entries]) => {
                const box = document.createElement('div');
                box.className = 'ste-group';
                const title = document.createElement('b');
                title.textContent = head;
                title.style.setProperty('--c', color);
                box.appendChild(title);
                entries.forEach(([label, key]) => {
                    const own = typeof vfTrackerManager !== 'undefined' && vfTrackerManager.library[key];
                    this.renderNavButton(box, label, 'planet', key, !!own);
                    box.lastChild.title = key;
                    box.lastChild.style.setProperty('--c', color);
                });
                return box;
            }));
        };
        const perPlanet = (prefix) => planets.map((p) => [p, prefix + ':' + p]);
        fill('steWorldList', [
            ['MAP', '#5aa8ff', perPlanet('map').concat([['deep space', 'map-void']])],
            ['SHOP', '#f2c14e', perPlanet('shop')],
            ['CORRIDOR', '#ff8ad0', perPlanet('corridor')]
        ]);
        fill('steIntroList', [
            ['GENERAL', '#c8d4e6', [['standard', 'intro']]],
            ['PLANET', '#ffb347', perPlanet('intro')],
            ['FACTION', '#b784ff', this.getFactionIds().map((f) => [f, 'intro:' + f])]
        ]);
    }

    /** Group the long lists (by planet / outcome) and colour them: normal and boss side by side. */
    _clusterNav(planetList, factionList, endingList) {
        const planetColor = { mars: '#ff7a4a', jupiter: '#e0b070', saturn: '#e8d86a', neptune: '#5aa8ff', pluto: '#b49cff' };
        const factionColor = (id) => {
            const fallback = { terran: '#4fb3ff', kronax: '#ff6a5a', voidborn: '#b784ff', pirate: '#ffa04a', machine: '#6fe0c0' }[id];
            const set = typeof planetConfigManager !== 'undefined' && planetConfigManager.getFactionMainColor
                && planetConfigManager.getFactionMainColor(id);
            return set || fallback || '#8aa0c0';
        };
        // One place per situation: menus, combat (all of a planet together), result, overrides.
        const buttonsOf = (list) => (list ? Array.from(list.querySelectorAll('.de-profile-btn')) : []);
        const retitle = (list, text) => {
            const title = list && list.previousElementSibling;
            if (title) title.textContent = text;
        };
        const merged = (list) => {
            if (!list) return;
            list.classList.add('ste-merged');
            if (list.previousElementSibling) list.previousElementSibling.classList.add('ste-merged');
        };
        // Short caption in the button; the full key stays for the filter, the tooltip and the header.
        const caption = (b, label, color) => {
            b.title = b.dataset.key;
            b.textContent = (b.textContent.indexOf('♪') === 0 ? '♪ ' : '') + label;
            b.style.setProperty('--c', color);
            return b;
        };
        const group = (head, color, buttons, wide) => {
            const box = document.createElement('div');
            box.className = 'ste-group';
            const title = document.createElement('b');
            title.textContent = head;
            title.style.setProperty('--c', color);
            box.appendChild(title);
            buttons.forEach((b) => { b.classList.toggle('ste-wide', !!wide); box.appendChild(b); });
            return box;
        };

        const screenList = document.getElementById('steScreenList');
        const menuList = document.getElementById('steMenuList');
        if (screenList) {
            buttonsOf(menuList).forEach((b) => screenList.appendChild(b));
        }
        retitle(screenList, 'MENUS');
        merged(menuList);

        if (factionList) {
            const combat = new Map(buttonsOf(planetList).concat(buttonsOf(factionList)).map((b) => [b.dataset.key, b]));
            const factions = this.getFactionIds();
            // One planet at a time (the others would repeat the same twelve entries): chips pick it.
            const planets = this.getPlanetIds().filter((p) => !/-boss$/.test(p));
            const chosen = this.selectedKind === 'planet' ? String(this.selectedId).split(':')[0].replace(/-boss$/, '') : '';
            if (planets.indexOf(chosen) >= 0) this.navPlanet = chosen;
            if (planets.indexOf(this.navPlanet) < 0) this.navPlanet = planets[0];
            const chips = document.createElement('div');
            chips.className = 'ste-chips';
            // One line per situation: name, then its normal and boss piece side by side.
            const line = (name, color, normal, boss) => {
                const row = document.createElement('div');
                row.className = 'ste-row';
                row.style.setProperty('--c', color);
                const text = document.createElement('span');
                text.textContent = name;
                row.appendChild(text);
                [[normal, 'fight'], [boss, 'boss']].forEach(([b, label], i) => {
                    if (!b) return;
                    caption(b, label, color);
                    b.style.gridColumn = String(i + 2);
                    row.appendChild(b);
                });
                return row;
            };
            const blocks = planets.map((planet) => {
                const color = planetColor[planet] || '#8aa0c0';
                const block = document.createElement('div');
                block.className = 'ste-group ste-planet' + (planet === this.navPlanet ? ' on' : '');
                const head = document.createElement('b');
                head.textContent = planet.toUpperCase();
                head.style.setProperty('--c', color);
                block.appendChild(head);
                [''].concat(factions).forEach((faction) => {
                    const tail = faction ? ':' + faction : '';
                    block.appendChild(line(faction || 'standard', faction ? factionColor(faction) : color,
                        combat.get(planet + tail), combat.get(planet + '-boss' + tail)));
                });
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.textContent = planet;
                chip.style.setProperty('--c', color);
                chip.className = planet === this.navPlanet ? 'on' : '';
                // A note marks planets that have an own piece somewhere.
                if (Array.from(block.querySelectorAll('.de-profile-btn')).some((x) => x.textContent.indexOf('♪') === 0)) chip.textContent = '♪ ' + planet;
                chip.addEventListener('click', () => {
                    this.navPlanet = planet;
                    chips.querySelectorAll('button').forEach((c) => c.classList.toggle('on', c === chip));
                    blocks.forEach((x) => x.classList.toggle('on', x === block));
                });
                chips.appendChild(chip);
                return block;
            });
            factionList.replaceChildren(chips, ...blocks);
            retitle(factionList, 'COMBAT');
            merged(planetList);
        }

        if (endingList) {
            const endings = new Map(buttonsOf(endingList).map((b) => [b.dataset.key, b]));
            const row = [];
            [''].concat(this.getFactionIds()).forEach((faction) => {
                ['victory', 'lose'].forEach((outcome) => {
                    const b = endings.get(outcome + (faction ? ':' + faction : ''));
                    const color = faction ? factionColor(faction) : (outcome === 'victory' ? '#5dff8a' : '#ff6a5a');
                    if (b) row.push(caption(b, faction || 'standard', color));
                });
            });
            endingList.replaceChildren(group('VICTORY  |  LOSE', '#5dff8a', row));
            retitle(endingList, 'RESULT');
        }
        retitle(document.getElementById('steStageList'), 'STAGE OVERRIDES');
        retitle(document.getElementById('steEnemyList'), 'ENEMY OVERRIDES');
    }

    show() {
        this.ensureOverlay();
        this._returnToSettings = !!(typeof startScreenManager !== 'undefined' && startScreenManager
            && (startScreenManager.showSettings || startScreenManager.overlayMode || startScreenManager.embeddedMode));
        if (typeof startScreenManager !== 'undefined' && startScreenManager) {
            if (startScreenManager.overlayMode) startScreenManager.hideOverlay();
            if (startScreenManager.embeddedMode) startScreenManager.hideEmbedded();
        }
        if (typeof settingsManager !== 'undefined' && settingsManager.hideSettings) settingsManager.hideSettings();
        const overlay = document.getElementById('soundtrackEditorOverlay');
        if (overlay.parentNode !== document.body) document.body.appendChild(overlay);
        overlay.classList.remove('hidden');
        this.saveViewState(true);
        this.render();
    }

    hide() {
        const overlay = document.getElementById('soundtrackEditorOverlay');
        if (overlay) overlay.classList.add('hidden');
        this.saveViewState(false);
        if (typeof localAudioManager !== 'undefined') localAudioManager.stop();
        if (typeof vfTrackerManager !== 'undefined') vfTrackerManager.stop();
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
        this.saveViewState();
        const screenList = document.getElementById('steScreenList');
        const menuList = document.getElementById('steMenuList');
        const planetList = document.getElementById('stePlanetList');
        const factionList = document.getElementById('steFactionList');
        const endingList = document.getElementById('steEndingList');
        const stageList = document.getElementById('steStageList');
        const enemyList = document.getElementById('steEnemyList');
        if (screenList) screenList.innerHTML = '';
        menuList.innerHTML = '';
        planetList.innerHTML = '';
        if (factionList) factionList.innerHTML = '';
        if (endingList) endingList.innerHTML = '';
        stageList.innerHTML = '';
        enemyList.innerHTML = '';

        this.getScreenEntries().forEach((entry) => {
            const custom = typeof vfTrackerManager !== 'undefined' && vfTrackerManager.library[entry.key];
            if (screenList) {
                this.renderNavButton(screenList, entry.label, 'screen', entry.id, !!custom);
            }
        });
        const menuHas = typeof soundtrackConfigManager !== 'undefined'
            && soundtrackConfigManager.hasTrack(soundtrackConfigManager.getMenuTrack());
        this.renderNavButton(menuList, 'Start Media', 'menu', 'menu', menuHas);
        this.renderNavButton(menuList, 'Startup Sound', 'startup', 'startup', false);

        this.getPlanetIds().forEach((id) => {
            const custom = typeof vfTrackerManager !== 'undefined' && vfTrackerManager.library[id];
            this.renderNavButton(planetList, id, 'planet', id, !!custom);
        });
        if (factionList) {
            this.getFactionCombatKeys().forEach((id) => {
                const custom = typeof vfTrackerManager !== 'undefined' && vfTrackerManager.library[id];
                this.renderNavButton(factionList, id, 'planet', id, !!custom);
            });
        }
        if (endingList) {
            this.getEndingKeys().forEach((id) => {
                const custom = typeof vfTrackerManager !== 'undefined' && vfTrackerManager.library[id];
                this.renderNavButton(endingList, id, 'planet', id, !!custom);
            });
        }

        this.getStageIds().forEach((id) => {
            const has = typeof soundtrackConfigManager !== 'undefined'
                && soundtrackConfigManager.hasTrack(soundtrackConfigManager.getStageTrack(id));
            this.renderNavButton(stageList, id, 'stage', id, has);
        });
        this.getEnemyTypeIds().forEach((id) => {
            const has = typeof soundtrackConfigManager !== 'undefined'
                && soundtrackConfigManager.hasTrack(soundtrackConfigManager.getEnemyTrack(id));
            this.renderNavButton(enemyList, id, 'enemy', id, has);
        });

        this._clusterNav(planetList, factionList, endingList);
        this._renderWorldNav();
        this._updateCurrentSelectionLabel();
        this.applyFilter();

        const host = document.getElementById('steControls');
        host.innerHTML = '';
        host.classList.remove('ste-columns');
        if (!this.selectedId) {
            const hint = document.createElement('p');
            hint.className = 'ss-code-hint';
            hint.textContent = 'SCREEN = start-screen Hauptmelodie. Planet×faction combat, then stage/enemy overrides.';
            host.appendChild(hint);
            return;
        }
        if (this.selectedKind === 'startup') { this._renderStartup(host); return; }
        if (this.selectedKind === 'screen') this.renderScreenTracker(host, this.selectedId);
        else if (this.selectedKind === 'planet') this.renderPlanetTracker(host, this.selectedId);
        else this.renderOverrideEditor(host, this.selectedKind, this.selectedId);
        this._buildMainCards(host);
    }

    /** Filters nav buttons by text; hides empty sections; honours collapsed state. */
    applyFilter() {
        const nav = document.querySelector('#soundtrackEditorOverlay .difficulty-editor-nav');
        const input = document.getElementById('steFilter');
        if (!nav || !input) return;
        const needle = input.value.trim().toLowerCase();
        // While searching, every planet is searched.
        nav.classList.toggle('ste-filtering', !!needle);
        nav.querySelectorAll('.de-section-title').forEach((title) => {
            const list = title.nextElementSibling;
            if (!list) return;
            let visible = 0;
            list.querySelectorAll('.de-profile-btn').forEach((b) => {
                const match = !needle || (b.textContent + ' ' + (b.dataset.key || '')).toLowerCase().indexOf(needle) !== -1;
                b.style.display = match ? '' : 'none';
                if (match) visible++;
            });
            list.querySelectorAll('.ste-group').forEach((group) => {
                group.hidden = !Array.from(group.querySelectorAll('.de-profile-btn')).some((b) => b.style.display !== 'none');
            });
            list.querySelectorAll('.ste-row').forEach((row) => {
                row.hidden = !Array.from(row.querySelectorAll('.de-profile-btn')).some((b) => b.style.display !== 'none');
            });
            title.style.display = needle && !visible ? 'none' : '';
            list.style.display = (!needle && title.classList.contains('ste-collapsed')) || (needle && !visible) ? 'none' : '';
        });
    }

    /** Header button that always shows the currently selected nav entry. */
    _updateCurrentSelectionLabel() {
        const btn = document.getElementById('steCurrentSelection');
        if (!btn) return;
        if (!this.selectedId) {
            btn.textContent = 'KEINE AUSWAHL';
            return;
        }
        let label = this.selectedId;
        if (this.selectedKind === 'screen') {
            const entry = this.getScreenEntries().find((e) => e.id === this.selectedId);
            if (entry) label = entry.label;
        } else if (this.selectedKind === 'menu') {
            label = 'START MEDIA';
        } else if (this.selectedKind === 'startup') {
            label = 'STARTUP SOUND';
        } else if (this.selectedKind === 'stage') {
            label = 'STAGE: ' + this.selectedId;
        } else if (this.selectedKind === 'enemy') {
            label = 'ENEMY: ' + this.selectedId;
        } else if (this.selectedKind === 'planet') {
            label = this.selectedId;
        }
        btn.textContent = 'AUSGEWÄHLT: ' + label;
    }

    _stopPreview() {
        if (typeof localAudioManager !== 'undefined') localAudioManager.stop();
        if (typeof youtubeSoundtrackManager !== 'undefined') youtubeSoundtrackManager.stop();
        if (typeof vfTrackerManager !== 'undefined') vfTrackerManager.stop();
    }

    _addTrackerTools(host, opts) {
        const { getJson, setJson, libraryKey, title } = opts;

        const section = document.createElement('div');
        section.className = 'de-section-title';
        section.textContent = title || 'VF TRACKER (.vftrack.json)';
        host.appendChild(section);

        const hint = document.createElement('p');
        hint.className = 'ss-code-hint';
        hint.textContent = 'Code / LLM authored chiptune. Import JSON from Gemini etc., or export + edit with assets/soundtracks/LLM_PROMPT.md';
        host.appendChild(hint);

        const ta = document.createElement('textarea');
        ta.rows = 14;
        ta.spellcheck = false;
        ta.style.width = '100%';
        ta.style.fontFamily = 'monospace';
        ta.style.fontSize = '11px';
        ta.value = getJson() || '';
        ta.addEventListener('keydown', (e) => e.stopPropagation());
        host.appendChild(ta);

        const status = document.createElement('p');
        status.className = 'ss-code-hint';
        status.id = 'steTrackerStatus';
        host.appendChild(status);

        const btnRow = document.createElement('div');
        btnRow.className = 'de-slider-row ste-btn-row';

        const applyBtn = document.createElement('button');
        applyBtn.type = 'button';
        applyBtn.className = 'pe-btn pe-primary';
        applyBtn.textContent = 'APPLY JSON';
        applyBtn.addEventListener('click', () => {
            try {
                setJson(ta.value);
                status.textContent = 'Applied.';
                this.render();
            } catch (e) {
                status.textContent = 'Error: ' + (e && e.message ? e.message : e);
            }
        });

        const previewBtn = document.createElement('button');
        previewBtn.type = 'button';
        previewBtn.className = 'pe-btn';
        previewBtn.textContent = 'PREVIEW';
        previewBtn.addEventListener('click', () => {
            try {
                const data = JSON.parse(ta.value);
                this._stopPreview();
                if (typeof soundManager !== 'undefined' && soundManager.ensureContext) soundManager.ensureContext();
                if (typeof vfTrackerManager !== 'undefined') {
                    const bus = (typeof soundManager !== 'undefined' && soundManager.musicBusVolume)
                        ? soundManager.musicBusVolume()
                        : ((typeof VFVolume !== 'undefined') ? VFVolume.busDefault() : 0.065);
                    vfTrackerManager.setVolume(bus);
                    vfTrackerManager.play('preview:' + (libraryKey || 'edit'), data);
                    status.textContent = 'Playing preview…';
                }
            } catch (e) {
                status.textContent = 'Error: ' + (e && e.message ? e.message : e);
            }
        });

        const stopBtn = document.createElement('button');
        stopBtn.type = 'button';
        stopBtn.className = 'pe-btn';
        stopBtn.textContent = 'STOP';
        stopBtn.addEventListener('click', () => {
            this._stopPreview();
            status.textContent = 'Stopped.';
        });

        const exportBtn = document.createElement('button');
        exportBtn.type = 'button';
        exportBtn.className = 'pe-btn';
        exportBtn.textContent = 'EXPORT';
        exportBtn.addEventListener('click', () => {
            try {
                const compact = VFTrackerParse.toCompact(JSON.parse(ta.value));
                const json = JSON.stringify(compact, null, 2);
                const blob = new Blob([json], { type: 'application/json' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = (libraryKey || 'track') + '.vftrack.json';
                document.body.appendChild(a);
                a.click();
                setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
                status.textContent = 'Exported.';
            } catch (e) {
                status.textContent = 'Export error: ' + (e && e.message ? e.message : e);
            }
        });

        const importBtn = document.createElement('button');
        importBtn.type = 'button';
        importBtn.className = 'pe-btn';
        importBtn.textContent = 'IMPORT FILE';
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = '.json,application/json,.vftrack.json';
        fileInput.style.display = 'none';
        fileInput.addEventListener('change', () => {
            const file = fileInput.files && fileInput.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
                ta.value = String(reader.result || '');
                status.textContent = 'Loaded ' + file.name + ' — press APPLY.';
            };
            reader.readAsText(file);
        });
        importBtn.addEventListener('click', () => fileInput.click());

        const promptBtn = document.createElement('button');
        promptBtn.type = 'button';
        promptBtn.className = 'pe-btn';
        promptBtn.textContent = 'COPY LLM PROMPT';
        promptBtn.addEventListener('click', async () => {
            const planet = libraryKey || this.selectedId || 'mars';
            const prompt = this.buildLlmPrompt(planet);
            try {
                await navigator.clipboard.writeText(prompt);
                status.textContent = 'LLM prompt copied.';
            } catch (e) {
                ta.value = prompt;
                status.textContent = 'Clipboard blocked — prompt pasted into the editor.';
            }
        });

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'pe-btn';
        resetBtn.textContent = 'RESET DEFAULT';
        resetBtn.addEventListener('click', () => {
            setJson(null);
            status.textContent = 'Reverted to built-in default.';
            this.render();
        });

        const trackerHost = document.createElement('div');
        trackerHost.className = 'ste-tracker';
        const jsonBtn = document.createElement('button');
        jsonBtn.type = 'button';
        jsonBtn.className = 'pe-btn';
        jsonBtn.textContent = 'JSON';
        const scoreBtn = document.createElement('button');
        scoreBtn.type = 'button';
        scoreBtn.className = 'pe-btn';
        scoreBtn.textContent = 'SCORE';
        const scoreHost = document.createElement('div');
        scoreHost.className = 'ste-score';
        const showTracker = () => {
            // SCORE and JSON are two views of the same piece; the note grid has its own card.
            const view = this.view === 'score' ? 'score' : 'json';
            scoreHost.hidden = view !== 'score';
            ta.hidden = view !== 'json';
            [[scoreBtn, 'score'], [jsonBtn, 'json']].forEach(([btn, name]) => btn.setAttribute('aria-pressed', view === name ? 'true' : 'false'));
            this._renderTrackerGrid(trackerHost, ta, status);
            trackerHost._src = ta.value;
            if (view === 'score') { this._renderScore(scoreHost, ta, status); scoreHost._src = ta.value; }
        };
        // Tracker and score edit the same JSON: redraw the one being entered if the other changed it.
        const keepFresh = (box, draw) => {
            box.addEventListener('pointerleave', () => { box._src = ta.value; });
            box.addEventListener('pointerenter', () => {
                if (box.hidden || box._src === ta.value) return;
                box._src = ta.value;
                draw(box, ta, status);
            });
        };
        keepFresh(trackerHost, (...args) => this._renderTrackerGrid(...args));
        keepFresh(scoreHost, (...args) => this._renderScore(...args));
        const pick = (view) => { this.view = view; this.saveViewState(); showTracker(); };
        scoreBtn.addEventListener('click', () => pick('score'));
        jsonBtn.addEventListener('click', () => pick('json'));
        // Hand-edited or imported JSON shows up in the grid too.
        ta.addEventListener('change', showTracker);

        // Toolbar: view · playback · files ……… reset, apply (confirming action far right).
        const set = (cls, ...nodes) => {
            const box = document.createElement('div');
            box.className = 'ste-set ' + cls;
            box.append(...nodes);
            return box;
        };
        previewBtn.textContent = '▶ PLAY';
        stopBtn.textContent = '■ STOP';
        exportBtn.textContent = 'EXPORT';
        importBtn.textContent = 'IMPORT';
        promptBtn.textContent = 'LLM PROMPT';
        resetBtn.textContent = 'RESET';
        applyBtn.textContent = 'APPLY';
        btnRow.classList.add('ste-toolbar');
        btnRow.append(set('view', scoreBtn, jsonBtn), set('play', previewBtn, stopBtn), set('files', importBtn, exportBtn, promptBtn),
            set('commit', resetBtn, applyBtn), fileInput);
        host.appendChild(btnRow);
        host.appendChild(trackerHost);
        host.appendChild(scoreHost);
        showTracker();
    }

    /** Run `ready` once the music editor script is there (dev-only file, in no bundle). */
    _withMusicEditor(host, ready) {
        if (typeof MusicEditorUI !== 'undefined') { ready(); return; }
        host.textContent = 'Loading the music editor …';
        let script = document.getElementById('vfMusicEditorScript');
        if (!script) {
            script = document.createElement('script');
            script.id = 'vfMusicEditorScript';
            script.src = 'js/ui/dev/music-editor.js?v=dev-3';
            document.head.appendChild(script);
        }
        script.addEventListener('load', () => { host.textContent = ''; ready(); });
        script.addEventListener('error', () => { script.remove(); host.textContent = 'Music editor not available (dev builds only).'; });
    }

    /** The style banks of the Music Editor, kept alive across re-renders. */
    _styleBankHost() {
        if (!this._styleHost) {
            const host = document.createElement('div');
            host.className = 'ste-styles';
            host.addEventListener('keydown', (e) => e.stopPropagation());
            this._styleHost = host;
        }
        // After the host is in the page: mounting looks it up there.
        setTimeout(() => this._withMusicEditor(this._styleHost, () => {
            if (!this._styleEditor) this._styleEditor = new MusicEditorUI();
            this._styleEditor.mount(this._styleHost, { compact: true });
            this._styleEditor._startPlayhead();
        }), 0);
        return this._styleHost;
    }

    /** The Music Editor (score + curve) working on this piece instead of a style bank. */
    _renderScore(host, ta, status) {
        host.replaceChildren();
        if (typeof MusicEditorUI === 'undefined') {
            this._withMusicEditor(host, () => this._renderScore(host, ta, status));
            return;
        }
        let track;
        try {
            track = VFTrackerParse.toCompact(ta.value.trim() ? JSON.parse(ta.value) : this._blankTrack());
        } catch (e) {
            host.textContent = 'JSON not readable: ' + (e && e.message ? e.message : e);
            return;
        }
        if (track.rowsPerPattern !== 16 || track.channels !== 4) {
            host.textContent = 'SCORE needs 4 channels with 16 steps. Use NOTES for this piece.';
            return;
        }
        const CHANNELS = ['bass', 'lead', 'arp', 'drums'];
        const editor = new MusicEditorUI();
        editor.packCount = track.patterns.length;
        editor._packLabels = track.patterns.map((p) => 'PATTERN ' + p.id);
        editor.styleId = 'piece';
        const bank = track.patterns.map((p) => {
            const pack = {};
            CHANNELS.forEach((name, i) => { pack[name] = p.channels[i] || ''; });
            return pack;
        });
        editor._activeBank = () => bank;
        const write = () => {
            track.patterns.forEach((p, i) => { p.channels = CHANNELS.map((name) => editor._padChannel(bank[i][name])); });
            const json = JSON.stringify(track, null, 2);
            if (json !== ta.value) ta.value = json;
            return true;
        };
        editor._persistBank = write;
        editor.apply = () => { write(); };
        editor._buildStylePreviewTrack = () => track;
        editor._previewBpm = () => track.bpm;
        editor._previewInstruments = () => track.instruments;
        editor.preview = () => {
            write();
            if (typeof soundManager !== 'undefined' && soundManager.ensureContext) soundManager.ensureContext();
            if (typeof vfTrackerManager === 'undefined') return;
            vfTrackerManager.setVolume((typeof soundManager !== 'undefined' && soundManager.musicBusVolume)
                ? Math.max(0.25, soundManager.musicBusVolume()) : 0.35);
            vfTrackerManager.play('preview:style:piece', track, { force: true, forceHard: true });
            editor._previewOn = true;
            editor._syncPreviewBtn();
        };
        host.innerHTML = editor._editorInnerHtml();
        editor._bindRoot(host);
        editor.loadCurrent();
        const meStatus = host.querySelector('#meStatus');
        if (meStatus) meStatus.textContent = '';
        // Whatever was changed in the score goes straight into the JSON, like in the note grid.
        const sync = () => setTimeout(write, 0);
        ['pointerup', 'change', 'click', 'keyup'].forEach((type) => host.addEventListener(type, sync));
        this._scoreEditor = editor;
    }

    /** An empty 4-channel loop for pieces that have no tracker data yet. */
    _blankTrack() {
        const rows = new Array(16).fill('.').join(' ');
        const inst = (id, name, wave, volume) => ({ id: id, name: name, wave: wave, volume: volume, attack: 0.001, decay: 0.05, sustain: 0.4, release: 0.06 });
        return {
            format: 'vftrack', version: 1, meta: { title: 'New track' }, bpm: 120, rowsPerBeat: 4, rowsPerPattern: 16, channels: 4,
            instruments: [inst(1, 'wave', 'triangle', 0.6), inst(2, 'pulse1', 'square', 0.45), inst(3, 'pulse2', 'square', 0.28), inst(4, 'noise', 'noise', 0.22)],
            patterns: [{ id: 0, channels: [rows, rows, rows, rows] }], order: [0], loop: true
        };
    }

    /** Step grid over the JSON in the text field: every change is written back there, APPLY / PREVIEW use it. */
    _renderTrackerGrid(host, ta, status) {
        host.replaceChildren();
        let track;
        try {
            track = VFTrackerParse.toCompact(ta.value.trim() ? JSON.parse(ta.value) : this._blankTrack());
        } catch (e) {
            host.textContent = 'JSON not readable: ' + (e && e.message ? e.message : e);
            return;
        }
        const write = () => { ta.value = JSON.stringify(track, null, 2); };
        const rowsPer = track.rowsPerPattern;
        const at = Math.min(this.trackerPattern || 0, track.patterns.length - 1);
        const pattern = track.patterns[at];
        const cells = pattern.channels.map((str) => String(str).split(/\s+/));
        const redraw = () => this._renderTrackerGrid(host, ta, status);
        const el = (tag, text, cls) => {
            const node = document.createElement(tag);
            if (text != null) node.textContent = text;
            if (cls) node.className = cls;
            return node;
        };
        const field = (value, title, onChange) => {
            const input = el('input');
            input.type = 'text';
            input.value = value;
            input.spellcheck = false;
            input.setAttribute('aria-label', title);
            input.addEventListener('keydown', (e) => e.stopPropagation());
            input.addEventListener('change', () => onChange(input));
            return input;
        };

        const bar = el('div', null, 'ste-tracker-bar');
        track.patterns.forEach((p, i) => {
            const tab = el('button', 'PATTERN ' + p.id, i === at ? 'pe-btn on' : 'pe-btn');
            tab.type = 'button';
            tab.addEventListener('click', () => { this.trackerPattern = i; this.saveViewState(); redraw(); });
            bar.appendChild(tab);
        });
        const add = el('button', '+ COPY', 'pe-btn');
        add.type = 'button';
        add.title = 'Copy this pattern and append it to the order';
        add.addEventListener('click', () => {
            const id = Math.max(...track.patterns.map((p) => Number(p.id) || 0)) + 1;
            track.patterns.push({ id: id, channels: pattern.channels.slice() });
            track.order = track.order.concat(id);
            this.trackerPattern = track.patterns.length - 1;
            write();
            redraw();
        });
        bar.append(add, el('span', 'BPM'), field(track.bpm, 'BPM', (input) => {
            const bpm = Number(input.value);
            if (bpm >= 30 && bpm <= 300) { track.bpm = bpm; write(); } else input.value = track.bpm;
        }), el('span', 'ORDER', 'order'), field(track.order.join(' '), 'Pattern order', (input) => {
            const ids = track.patterns.map((p) => String(p.id));
            const order = input.value.trim().split(/[\s,]+/);
            if (order.every((id) => ids.indexOf(id) >= 0)) { track.order = order.map(Number); write(); }
            else input.value = track.order.join(' ');
        }));
        host.appendChild(bar);
        host.appendChild(el('p', 'Cell: C-4:2 (note:instrument) or C-4:2:40 (with volume 0-64) · . = nothing · OFF = stop · Instruments: '
            + track.instruments.map((i) => i.id + ' ' + i.name).join(', '), 'ss-code-hint'));

        const grid = el('div', null, 'ste-tracker-grid');
        grid.style.setProperty('--ch', track.channels);
        grid.appendChild(el('b', '#'));
        for (let c = 0; c < track.channels; c++) grid.appendChild(el('b', 'CH ' + (c + 1)));
        for (let r = 0; r < rowsPer; r++) {
            grid.appendChild(el('i', String(r).padStart(2, '0'), r % 4 ? '' : 'beat'));
            for (let c = 0; c < track.channels; c++) {
                const input = field((cells[c] && cells[c][r]) || '.', 'Step ' + r + ' channel ' + (c + 1), (node) => {
                    const value = node.value.trim() || '.';
                    if (!/^(\.|OFF|[A-G][#b-]?-?\d(:\d+(:\d+)?)?)$/i.test(value)) {
                        status.textContent = 'Not a note: ' + value;
                        node.value = cells[c][r] || '.';
                        return;
                    }
                    cells[c][r] = value;
                    for (let k = 0; k < rowsPer; k++) cells[c][k] = cells[c][k] || '.';
                    pattern.channels[c] = cells[c].join(' ');
                    node.value = value;
                    node.classList.toggle('empty', value === '.');
                    write();
                    status.textContent = 'Changed — APPLY to keep it.';
                });
                if (input.value === '.') input.classList.add('empty');
                grid.appendChild(input);
            }
        }
        host.appendChild(grid);
    }

    buildLlmPrompt(planet) {
        const p = String(planet || 'mars');
        return [
            'You write chiptune tracker songs for GLXEE / VolleyFire.',
            'Output ONLY valid JSON, format "vftrack" version 1. No markdown.',
            '',
            'Schema: format, version, meta{title,author,planet,notes}, bpm, rowsPerBeat:1,',
            'rowsPerPattern:16, channels:4, instruments[{id,name,wave,volume,attack,decay,sustain,release,filter}],',
            'patterns[{id, channels:["tok tok ..."]}], order:[0], loop:true.',
            '',
            'Each channels[i] has exactly 16 space-separated tokens.',
            'Tokens: "." | "OFF" | "C-2:1" | "C-2:1:64" | "C#4:2:40" | "Eb3:3:32"',
            'waves: sine|square|sawtooth|triangle|noise. Volume on notes 0-64.',
            'ch0 bass, ch1 lead, ch2 arp, ch3 kick+hat. Sci-fi minor mood.',
            '',
            'Write a vftrack for planet "' + p + '". BPM 84-118. Title something thematic.',
            'Return only the JSON object.'
        ].join('\n');
    }

    renderPlanetTracker(host, planetId) {
        const title = document.createElement('div');
        title.className = 'de-section-title';
        title.textContent = 'PLANET TRACKER: ' + planetId;
        host.appendChild(title);

        this._addTrackerTools(host, {
            libraryKey: planetId,
            title: 'VF TRACKER JSON',
            getJson: () => {
                if (typeof vfTrackerManager === 'undefined') return '';
                return vfTrackerManager.exportJson(planetId) || '';
            },
            setJson: (text) => {
                if (typeof vfTrackerManager === 'undefined') throw new Error('tracker manager missing');
                if (text == null || String(text).trim() === '') {
                    vfTrackerManager.setTrack(planetId, null);
                    return;
                }
                vfTrackerManager.importJson(planetId, text);
            }
        });
    }

    /** Type `screen`: Start hub + Title fanfare Hauptmelodien (library keys menu / title-intro). */
    renderScreenTracker(host, screenId) {
        const entry = this.getScreenEntries().find((e) => e.id === screenId) || this.getScreenEntries()[0];
        const key = entry.key;
        const title = document.createElement('div');
        title.className = 'de-section-title';
        title.textContent = 'SCREEN · ' + entry.label + ' (' + key + ')';
        host.appendChild(title);

        const hint = document.createElement('p');
        hint.className = 'ss-code-hint';
        hint.textContent = screenId === 'title'
            ? 'One-shot title fanfare before the Start Screen loop. Set loop:false in the JSON.'
            : 'Start Screen / Planet Select Hauptmelodie. Media override (YouTube / local) lives under MEDIA OVERRIDE.';
        host.appendChild(hint);

        this._addTrackerTools(host, {
            libraryKey: key,
            title: 'VF TRACKER JSON · TYPE SCREEN',
            getJson: () => {
                if (typeof vfTrackerManager === 'undefined') return '';
                return vfTrackerManager.exportJson(key) || '';
            },
            setJson: (text) => {
                if (typeof vfTrackerManager === 'undefined') throw new Error('tracker manager missing');
                if (text == null || String(text).trim() === '') {
                    vfTrackerManager.setTrack(key, null);
                } else {
                    vfTrackerManager.importJson(key, text);
                }
                if (typeof soundManager !== 'undefined' && soundManager.startMenuMusic) {
                    // Force title fanfare / hub to pick up the new screen track.
                    if (screenId === 'title') soundManager._titleIntroDone = false;
                    soundManager.startMenuMusic();
                }
            }
        });
    }

    renderOverrideEditor(host, kind, id) {
        const title = document.createElement('div');
        title.className = 'de-section-title';
        title.textContent = (kind === 'menu' ? 'START MEDIA OVERRIDE' : kind === 'stage' ? 'STAGE: ' + id : 'ENEMY TYPE: ' + id);
        host.appendChild(title);

        const getTrack = () => {
            const t = kind === 'menu' ? soundtrackConfigManager.getMenuTrack()
                : kind === 'stage' ? soundtrackConfigManager.getStageTrack(id)
                : soundtrackConfigManager.getEnemyTrack(id);
            return t || { youtubeUrl: '', localAudioData: '', localAudioName: '', trackerData: null };
        };
        const setTrack = (data) => {
            if (kind === 'menu') soundtrackConfigManager.setMenuTrack(data);
            else if (kind === 'stage') soundtrackConfigManager.setStageTrack(id, data);
            else soundtrackConfigManager.setEnemyTrack(id, data);
            if (kind === 'menu' && typeof soundManager !== 'undefined' && soundManager.startMenuMusic) {
                soundManager.startMenuMusic();
            }
            this.render();
        };

        const track = getTrack();

        const urlRow = document.createElement('div');
        urlRow.className = 'de-slider-row';
        const urlLabel = document.createElement('label');
        urlLabel.textContent = 'YOUTUBE URL';
        const urlInput = document.createElement('input');
        urlInput.type = 'text';
        urlInput.placeholder = 'https://youtu.be/...';
        urlInput.value = track.youtubeUrl || '';
        urlInput.spellcheck = false;
        urlInput.addEventListener('keydown', (e) => e.stopPropagation());
        urlInput.addEventListener('change', () => {
            setTrack({
                youtubeUrl: urlInput.value.trim(),
                localAudioData: '',
                localAudioName: '',
                trackerData: null
            });
        });
        urlRow.append(urlLabel, urlInput);
        host.appendChild(urlRow);

        const fileRow = document.createElement('div');
        fileRow.className = 'de-slider-row';
        const fileLabel = document.createElement('label');
        fileLabel.textContent = 'LOCAL AUDIO';
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'audio/*';
        fileInput.addEventListener('change', () => {
            const file = fileInput.files && fileInput.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
                setTrack({
                    youtubeUrl: '',
                    localAudioData: reader.result,
                    localAudioName: file.name,
                    trackerData: null
                });
            };
            reader.readAsDataURL(file);
        });
        fileRow.append(fileLabel, fileInput);
        host.appendChild(fileRow);

        if (track.localAudioName) {
            const fileNote = document.createElement('p');
            fileNote.className = 'ss-code-hint';
            fileNote.textContent = 'Current file: ' + track.localAudioName;
            host.appendChild(fileNote);
        }

        const btnRow = document.createElement('div');
        btnRow.className = 'de-slider-row ste-btn-row';
        const previewBtn = document.createElement('button');
        previewBtn.type = 'button';
        previewBtn.className = 'pe-btn';
        previewBtn.textContent = 'PREVIEW MEDIA';
        previewBtn.addEventListener('click', () => {
            const t = getTrack();
            this._stopPreview();
            if (t.localAudioData && typeof localAudioManager !== 'undefined') {
                localAudioManager.setVolume(0.3);
                localAudioManager.play('preview:' + kind + ':' + id, t.localAudioData);
            } else if (t.trackerData && typeof vfTrackerManager !== 'undefined') {
                if (typeof soundManager !== 'undefined' && soundManager.ensureContext) soundManager.ensureContext();
                vfTrackerManager.setVolume(0.35);
                vfTrackerManager.play('preview:' + kind + ':' + id, t.trackerData);
            } else if (t.youtubeUrl && typeof youtubeSoundtrackManager !== 'undefined') {
                youtubeSoundtrackManager.setEnabled(true);
                youtubeSoundtrackManager.setVolume(0.3);
                youtubeSoundtrackManager.playUrl('preview:' + kind + ':' + id, t.youtubeUrl);
            }
        });
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'pe-btn';
        clearBtn.textContent = 'CLEAR';
        clearBtn.addEventListener('click', () => {
            this._stopPreview();
            setTrack(null);
        });
        btnRow.append(previewBtn, clearBtn);
        host.appendChild(btnRow);

        this._addTrackerTools(host, {
            libraryKey: kind + '-' + id,
            title: 'OR ASSIGN VF TRACKER JSON',
            getJson: () => {
                const t = getTrack();
                if (!t.trackerData) return '';
                try {
                    return JSON.stringify(VFTrackerParse.toCompact(t.trackerData), null, 2);
                } catch (e) {
                    return JSON.stringify(t.trackerData, null, 2);
                }
            },
            setJson: (text) => {
                if (text == null || String(text).trim() === '') {
                    const cur = getTrack();
                    if (cur.youtubeUrl || cur.localAudioData) {
                        setTrack({
                            youtubeUrl: cur.youtubeUrl || '',
                            localAudioData: cur.localAudioData || '',
                            localAudioName: cur.localAudioName || '',
                            trackerData: null
                        });
                    } else {
                        setTrack(null);
                    }
                    return;
                }
                const data = VFTrackerParse.toCompact(JSON.parse(text));
                setTrack({
                    youtubeUrl: '',
                    localAudioData: '',
                    localAudioName: '',
                    trackerData: data
                });
            }
        });
    }
}

const soundtrackEditorUI = new SoundtrackEditorUI();
