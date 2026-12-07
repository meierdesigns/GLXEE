"use strict";

// Story Purpose Editor (dev mode): defines story purposes (what a story is *for*) and
// assigns one to every story path, browsable by faction → profile (start kit) → story.
// Data lives in localStorage (vf_story_purposes_v1); VFStoryPurposes.get(storyId) reads it.
const VFStoryPurposes = {
    key: 'vf_story_purposes_v1',
    /** Default purposes; ids match mission types so unassigned stories fall back to their first mission. */
    defaults() {
        return [
            { id: 'patrol', color: '#4aa8ff', name: 'Grenzpatrouille', desc: 'Lanes sichern, Sektoren abfliegen, Kontakte abfangen.' },
            { id: 'escort', color: '#3fe0c0', name: 'Geleitschutz', desc: 'Konvois und Frachter durch gefährliche Lanes bringen.' },
            { id: 'hunt', color: '#ff5a46', name: 'Jagd', desc: 'Ein bestimmtes Ziel aufspüren und ausschalten.' },
            { id: 'clear', color: '#e8b83a', name: 'Säuberung', desc: 'Ein Gebiet von Feinden räumen und halten.' },
            { id: 'raid', color: '#ff8a2a', name: 'Überfall', desc: 'Schneller Schlag auf Beute, Nachschub oder Rivalen.' },
            { id: 'salvage', color: '#9bd05a', name: 'Bergung', desc: 'Wracks, Erz und Technik einsammeln.' },
            { id: 'defend', color: '#b07cff', name: 'Verteidigung', desc: 'Station, Mine oder Flotte gegen Angriffe halten.' }
        ];
    },
    load() {
        let d = null;
        try { d = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch (e) { d = null; }
        if (!d || !Array.isArray(d.purposes) || !d.purposes.length) d = { purposes: this.defaults(), assign: {} };
        if (!d.assign || typeof d.assign !== 'object') d.assign = {};
        if (!d.disabled || typeof d.disabled !== 'object') d.disabled = {};
        d.purposes.forEach((p) => { if (!p.color) p.color = '#8fb0c8'; });
        return d;
    },
    save(d) { try { localStorage.setItem(this.key, JSON.stringify(d)); } catch (e) { /* quota */ } },
    /** Purpose object for a story id (explicit assignment, else by first mission type). */
    get(storyId, path) {
        const d = this.load();
        const id = d.assign[storyId] || (path && path.cut) || null;
        return d.purposes.find((p) => p.id === id) || null;
    }
};

const SPE_FACTIONS = {
    terran: { name: 'TERRAN', color: '#4aa8ff' },
    kronax: { name: 'KRONAX', color: '#e0603a' },
    voidborn: { name: 'VOIDBORN', color: '#b07cff' },
    pirate: { name: 'PIRATEN', color: '#e8b83a' },
    machine: { name: 'MACHINE', color: '#3fe0c0' }
};

class StoryPurposeEditorUI {
    constructor() {
        this.faction = 'all';
        this.kit = 'all';
        this.purposeFilter = 'all';
        try {
            const st = JSON.parse(localStorage.getItem('vf_story_purpose_ui_v1') || 'null');
            if (st) { this.faction = st.faction || 'all'; this.kit = st.kit || 'all'; this.purposeFilter = st.purposeFilter || 'all'; }
        } catch (e) { /* ignore */ }
        this.ensureOverlay();
    }

    ensureOverlay() {
        if (document.getElementById('storyPurposeOverlay')) return;
        const o = document.createElement('div');
        o.id = 'storyPurposeOverlay';
        o.className = 'spe hidden';
        o.innerHTML = `
            <header class="spe-head">
                <h2>STORY PURPOSES</h2>
                <span class="spe-sub" id="speCount"></span>
                <span class="spe-grow"></span>
                <button type="button" class="spe-btn" id="spExport">EXPORT</button>
                <button type="button" class="spe-btn" id="spClose">SCHLIESSEN ×</button>
            </header>
            <div class="spe-body">
                <aside class="spe-nav" id="spNav"></aside>
                <main class="spe-main" id="spMain"></main>
            </div>`;
        document.body.appendChild(o);
        const q = (s) => o.querySelector(s);
        q('#spClose').addEventListener('click', () => this.hide());
        q('#spExport').addEventListener('click', () => {
            const txt = JSON.stringify(VFStoryPurposes.load(), null, 2);
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).catch(() => window.prompt('Story purposes', txt));
            else window.prompt('Story purposes', txt);
        });
        o.addEventListener('keydown', (e) => {
            if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) {
                if (e.key === 'Escape') this.escape();
                return;
            }
            e.stopPropagation();
            if (e.key === 'Escape') this.escape();
        });
    }

    show() {
        // Dev tool: never available outside DevMode (also blocks a stale restore after reload).
        if (typeof startScreenManager === 'undefined' || !startScreenManager || !startScreenManager.devMode) {
            const stale = document.getElementById('storyPurposeOverlay');
            if (stale) stale.classList.add('hidden');
            try { localStorage.removeItem('vf_story_purpose_ui_v1'); } catch (e) {}
            return;
        }
        if (typeof profileSelectionManager === 'undefined' && typeof window.ensureVfProfiles === 'function') {
            window.ensureVfProfiles(() => this.show());
            return;
        }
        this.ensureOverlay();
        if (typeof startScreenManager !== 'undefined' && startScreenManager) {
            if (startScreenManager.overlayMode) startScreenManager.hideOverlay();
            if (startScreenManager.embeddedMode) startScreenManager.hideEmbedded();
        }
        if (typeof settingsManager !== 'undefined' && settingsManager.hideSettings) settingsManager.hideSettings();
        const o = document.getElementById('storyPurposeOverlay');
        if (o.parentNode !== document.body) document.body.appendChild(o);
        o.classList.remove('hidden');
        this.render();
        this.saveState(true);
    }

    hide() {
        const o = document.getElementById('storyPurposeOverlay');
        if (o) o.classList.add('hidden');
        this.saveState(false);
    }

    saveState(open) {
        try {
            localStorage.setItem('vf_story_purpose_ui_v1', JSON.stringify({
                open: !!open, faction: this.faction, kit: this.kit, purposeFilter: this.purposeFilter
            }));
        } catch (e) { /* ignore */ }
    }

    /** [{faction, kits:[{id,label,icon,stories}]}] from the live game data. */
    tree() {
        const kitsByFaction = profileSelectionManager.kitDefs();
        const stories = profileSelectionManager.storyPathDefs();
        return Object.keys(kitsByFaction).map((f) => ({
            faction: f,
            kits: kitsByFaction[f].map((k) => ({ id: k.id, label: k.label, icon: k.icon, stories: stories[k.id] || [] }))
        }));
    }

    el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    icon(key, px) {
        const w = this.el('span', 'spe-ico');
        w.innerHTML = profileSelectionManager.storyIconHtml(key, px);
        return w;
    }

    /** Faction emblem (tinted in the faction accent) where the game has one. */
    facEmblem(f, px) {
        const w = this.el('span', 'spe-emb');
        try {
            if (typeof iconRenderer !== 'undefined' && typeof factionShipStyles !== 'undefined') {
                const id = factionShipStyles.normalizeFaction(f);
                const key = factionShipStyles.emblemCamelKey(id) + (px >= 48 ? '@4x' : (px >= 24 ? '@2x' : ''));
                const st = factionShipStyles.getFactionStyle(id);
                w.innerHTML = iconRenderer.imgHtml(key, px, 'spe-emb-img', st && st.accent, this.facName(f)) || '';
            }
        } catch (e) { /* no emblem available */ }
        return w;
    }

    /** Small line icon per purpose type (matched on name / id), drawn in the purpose colour. */
    purposeIcon(p, px) {
        const t = ((p && (p.name + ' ' + p.id)) || '').toLowerCase();
        const P = [
            [/grenz|patrol|border|streife/, '<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="2.5"/><path d="M8 8l4-4"/>'],
            [/geleit|escort|konvoi|convoy/, '<path d="M8 1.5l5.5 2v4c0 3.2-2.4 5.6-5.5 7-3.1-1.4-5.5-3.8-5.5-7v-4z"/><path d="M5.5 8l2 2 3.5-4"/>'],
            [/jagd|hunt|target|ziel/, '<circle cx="8" cy="8" r="5.5"/><path d="M8 1v4M8 11v4M1 8h4M11 8h4"/>'],
            [/säuber|sauber|clear|purge|raeum|räum/, '<path d="M8 1v4M8 11v4M1 8h4M11 8h4M3.5 3.5l2.5 2.5M10 10l2.5 2.5M12.5 3.5L10 6M6 10l-2.5 2.5"/>'],
            [/überfall|uberfall|raid|ambush|strike/, '<path d="M9.5 1L3.5 9h4l-1 6 6-8.5h-4z"/>'],
            [/berg|salvage|wreck|loot/, '<path d="M2 6h12v8H2z"/><path d="M2 6l2-3h8l2 3M6 9h4"/>'],
            [/verteid|defen|hold|schutz|guard/, '<path d="M2 14V6l2 1V4l2 1V3l2 1 2-1v2l2-1v3l2-1v8z"/><path d="M7 14v-3h2v3"/>']
        ];
        let d = '<path d="M3 14V2M3 3h9l-2 3 2 3H3"/>';
        for (let i = 0; i < P.length; i++) if (P[i][0].test(t)) { d = P[i][1]; break; }
        const w = this.el('span', 'spe-pico');
        w.style.setProperty('--c', (p && p.color) || '#8fb0c8');
        w.style.width = w.style.height = (px || 18) + 'px';
        w.innerHTML = '<svg viewBox="0 0 16 16" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
        return w;
    }

    escape() {
        if (this.purposeModalOpen) { this.purposeModalOpen = false; this.render(); } else this.hide();
    }

    ensureModal() {
        let m = document.getElementById('spPurposeModal');
        if (!m) {
            m = this.el('div', 'spe-modal hidden');
            m.id = 'spPurposeModal';
            m.innerHTML = '<div class="spe-modal-box" role="dialog" aria-label="Purposes bearbeiten"><header class="spe-modal-head"><b>PURPOSES BEARBEITEN</b><button type="button" class="spe-btn" id="spPmClose">SCHLIESSEN ×</button></header><div class="spe-modal-body" id="spPmBody"></div></div>';
            m.addEventListener('click', (e) => { if (e.target === m) { this.purposeModalOpen = false; m.classList.add('hidden'); } });
            m.querySelector('#spPmClose').addEventListener('click', () => { this.purposeModalOpen = false; m.classList.add('hidden'); });
            document.getElementById('storyPurposeOverlay').appendChild(m);
        }
        return m.querySelector('#spPmBody');
    }

    isCollapsed(key) {
        if (!this._col) { try { this._col = JSON.parse(localStorage.getItem('vf_spe_collapsed_v1') || '{}') || {}; } catch (e) { this._col = {}; } }
        return !!this._col[key];
    }

    setCollapsed(key, on) {
        this.isCollapsed(key);
        if (on) this._col[key] = 1; else delete this._col[key];
        try { localStorage.setItem('vf_spe_collapsed_v1', JSON.stringify(this._col)); } catch (e) {}
    }

    /** Make a header toggle its section (chevron + persisted state). */
    makeFold(head, key, block) {
        const on = this.isCollapsed(key);
        block.classList.toggle('is-folded', on);
        head.classList.add('spe-fold');
        head.prepend(this.el('span', 'spe-chev', on ? '▸' : '▾'));
        head.addEventListener('click', (e) => {
            if (e.target.closest('input,select,button,label')) return;
            this.setCollapsed(key, !this.isCollapsed(key));
            this.render();
        });
    }

    facColor(f) { return (SPE_FACTIONS[f] && SPE_FACTIONS[f].color) || '#8fb0c8'; }
    facName(f) { return (SPE_FACTIONS[f] && SPE_FACTIONS[f].name) || String(f).toUpperCase(); }

    render() {
        const ov = document.getElementById('storyPurposeOverlay');
        this.saveState(ov && !ov.classList.contains('hidden'));
        const data = VFStoryPurposes.load();
        const tree = this.tree();
        this.renderNav(data, tree);
        this.renderMain(data, tree);
    }

    renderNav(data, tree) {
        const nav = document.getElementById('spNav');
        nav.innerHTML = '';
        const item = (cls, active, color, onClick) => {
            const b = this.el('button', 'spe-nav-item ' + cls + (active ? ' is-on' : ''));
            b.type = 'button';
            b.style.setProperty('--c', color);
            b.addEventListener('click', () => { onClick(); this.render(); });
            nav.appendChild(b);
            return b;
        };
        nav.appendChild(this.el('div', 'spe-label', 'FRAKTION › PROFIL'));
        const all = item('', this.faction === 'all', '#8fb0c8', () => { this.faction = 'all'; this.kit = 'all'; });
        all.append(this.el('span', 'spe-nav-name', 'ALLE FRAKTIONEN'));
        tree.forEach((f) => {
            const n = f.kits.reduce((a, k) => a + k.stories.length, 0);
            const b = item('spe-fac', this.faction === f.faction && this.kit === 'all', this.facColor(f.faction), () => { this.faction = f.faction; this.kit = 'all'; });
            const emb = this.facEmblem(f.faction, 24);
            b.append(emb.firstChild ? emb : this.el('span', 'spe-dot'), this.el('span', 'spe-nav-name', this.facName(f.faction)), this.el('span', 'spe-n', String(n)));
            if (this.faction === f.faction) {
                f.kits.forEach((k) => {
                    const kb = item('spe-kit', this.kit === k.id, this.facColor(f.faction), () => { this.kit = k.id; });
                    kb.append(this.icon(k.icon, 28), this.el('span', 'spe-nav-name', k.label), this.el('span', 'spe-n', String(k.stories.length)));
                });
            }
        });
        nav.appendChild(this.el('div', 'spe-label', 'PURPOSE-FILTER'));
        const ed = this.el('button', 'spe-btn spe-editpur', '✎ EDIT PURPOSES');
        ed.type = 'button';
        ed.addEventListener('click', () => { this.purposeModalOpen = true; this.render(); });
        nav.appendChild(ed);
        const pa = item('', this.purposeFilter === 'all', '#8fb0c8', () => { this.purposeFilter = 'all'; });
        pa.append(this.el('span', 'spe-nav-name', 'ALLE PURPOSES'));
        data.purposes.forEach((p) => {
            const b = item('spe-pur', this.purposeFilter === p.id, p.color, () => { this.purposeFilter = p.id; });
            b.append(this.purposeIcon(p, 16), this.el('span', 'spe-nav-name', p.name));
        });
    }

    renderMain(data, tree) {
        const host = document.getElementById('spMain');
        const keep = host.scrollTop;
        host.innerHTML = '';
        const byId = {};
        data.purposes.forEach((p) => { byId[p.id] = p; });
        const purposeOf = (s) => data.assign[s.id] || s.cut;

        // —— purpose definitions ——
        const sec = this.el('section', 'spe-sec');
        sec.appendChild(this.el('h3', '', 'PURPOSES BEARBEITEN'));
        const grid = this.el('div', 'spe-purposes');
        const counts = {};
        tree.forEach((f) => f.kits.forEach((k) => k.stories.forEach((s) => { const id = purposeOf(s); counts[id] = (counts[id] || 0) + 1; })));
        data.purposes.forEach((p, i) => {
            const c = this.el('div', 'spe-pcard');
            c.style.setProperty('--c', p.color);
            const col = this.el('input', 'spe-color'); col.type = 'color'; col.value = p.color;
            const name = this.el('input', 'spe-in'); name.value = p.name;
            const desc = this.el('input', 'spe-in spe-in-sm'); desc.value = p.desc || ''; desc.placeholder = 'Beschreibung';
            const n = this.el('span', 'spe-n', (counts[p.id] || 0) + ' Stories');
            const del = this.el('button', 'spe-x', '×'); del.type = 'button'; del.title = 'Löschen';
            col.addEventListener('change', () => { p.color = col.value; VFStoryPurposes.save(data); this.render(); });
            name.addEventListener('change', () => { p.name = name.value.trim() || p.name; VFStoryPurposes.save(data); this.render(); });
            desc.addEventListener('change', () => { p.desc = desc.value; VFStoryPurposes.save(data); });
            del.addEventListener('click', () => {
                if (data.purposes.length < 2) return;
                data.purposes.splice(i, 1);
                Object.keys(data.assign).forEach((k) => { if (data.assign[k] === p.id) delete data.assign[k]; });
                VFStoryPurposes.save(data); this.render();
            });
            const top = this.el('div', 'spe-prow');
            top.append(this.purposeIcon(p, 22), col, name, del);
            c.append(top, desc, n);
            grid.appendChild(c);
        });
        const add = this.el('button', 'spe-pcard spe-add', '+ NEUER PURPOSE'); add.type = 'button';
        add.addEventListener('click', () => {
            data.purposes.push({ id: 'p' + Date.now().toString(36), name: 'NEU', desc: '', color: '#8fb0c8' });
            VFStoryPurposes.save(data); this.render();
        });
        grid.appendChild(add);
        sec.appendChild(grid);
        const mb = this.ensureModal();
        mb.innerHTML = '';
        mb.appendChild(sec);
        document.getElementById('spPurposeModal').classList.toggle('hidden', !this.purposeModalOpen);

        // toolbar: fold / unfold all profile blocks
        const allKeys = [];
        tree.forEach((f) => f.kits.forEach((k) => allKeys.push('kit:' + k.id)));
        const storyKeys = [];
        tree.forEach((f) => f.kits.forEach((k) => k.stories.forEach((s) => storyKeys.push('open:' + s.id))));
        const bar = this.el('div', 'spe-toolbar');
        const mk = (txt, fn) => { const bt = this.el('button', 'spe-btn spe-mini', txt); bt.type = 'button'; bt.addEventListener('click', () => { fn(); this.render(); }); return bt; };
        bar.append(this.el('span', 'spe-grow'), mk('ALLE ZU', () => { allKeys.forEach((k) => this.setCollapsed(k, true)); storyKeys.forEach((k) => this.setCollapsed(k, false)); }),
            mk('ALLE AUF', () => { allKeys.forEach((k) => this.setCollapsed(k, false)); storyKeys.forEach((k) => this.setCollapsed(k, true)); }));
        host.appendChild(bar);

        // —— stories per faction › profile ——
        let shown = 0, total = 0, off = 0;
        tree.forEach((f) => {
            if (this.faction !== 'all' && this.faction !== f.faction) return;
            f.kits.forEach((k) => {
                if (this.kit !== 'all' && this.kit !== k.id) return;
                const rows = k.stories.filter((s) => this.purposeFilter === 'all' || purposeOf(s) === this.purposeFilter);
                if (!rows.length) return;
                const block = this.el('section', 'spe-sec spe-kitblock');
                block.style.setProperty('--c', this.facColor(f.faction));
                const h = this.el('h3', 'spe-kithead');
                h.append(this.facEmblem(f.faction, 32), this.icon(k.icon, 36), this.el('span', 'spe-fname', this.facName(f.faction)), this.el('span', 'spe-arrow', '›'), this.el('span', '', k.label));
                const act = k.stories.filter((s) => !data.disabled[s.id]).length;
                h.appendChild(this.el('span', 'spe-n spe-grow-l', `${act}/${k.stories.length} zur Auswahl`));
                block.appendChild(h);
                this.makeFold(h, 'kit:' + k.id, block);
                const list = this.el('div', 'spe-stories');
                rows.forEach((s) => {
                    shown++;
                    const pid = purposeOf(s);
                    const pur = byId[pid] || data.purposes[0];
                    const isOff = !!data.disabled[s.id];
                    if (isOff) off++;
                    const isOpen = this.isCollapsed('open:' + s.id);
                    const card = this.el('div', 'spe-story' + (isOff ? ' is-off' : '') + (isOpen ? ' is-open' : ''));
                    card.style.setProperty('--p', pur.color);
                    const first = s.missions[0], last = s.missions[s.missions.length - 1];
                    const top = this.el('div', 'spe-story-top');
                    const tg = this.el('label', 'spe-toggle'); tg.title = 'Bei der Profil-Wahl anbieten';
                    const cb = this.el('input'); cb.type = 'checkbox'; cb.checked = !isOff;
                    cb.addEventListener('change', () => {
                        if (cb.checked) delete data.disabled[s.id]; else data.disabled[s.id] = 1;
                        VFStoryPurposes.save(data); this.render();
                    });
                    tg.append(cb, this.el('span', '', 'AUSWAHL'));
                    const sel = this.el('select', 'spe-in');
                    data.purposes.forEach((p) => {
                        const op = this.el('option', '', p.name); op.value = p.id; if (p.id === pid) op.selected = true; sel.appendChild(op);
                    });
                    sel.addEventListener('change', () => { data.assign[s.id] = sel.value; VFStoryPurposes.save(data); this.render(); });
                    const kitBadge = this.icon(k.icon, 22);
                    kitBadge.classList.add('spe-kitbadge'); kitBadge.style.setProperty('--c', this.facColor(f.faction)); kitBadge.title = 'Profil: ' + k.label;
                    top.append(this.el('span', 'spe-chev', isOpen ? '▾' : '▸'), this.icon(s.icon, 32), this.el('b', 'spe-story-title', s.title), kitBadge, this.purposeIcon(pur, 18), sel, tg);
                    top.classList.add('spe-story-fold');
                    top.addEventListener('click', (e) => {
                        if (e.target.closest('input,select,button,label,option')) return;
                        this.setCollapsed('open:' + s.id, !this.isCollapsed('open:' + s.id));
                        card.classList.toggle('is-open');
                        const cv = top.querySelector('.spe-chev'); if (cv) cv.textContent = card.classList.contains('is-open') ? '▾' : '▸';
                    });
                    card.append(top);
                    card.appendChild(this.el('p', 'spe-blurb', s.blurb));
                    card.appendChild(this.el('p', 'spe-chain', `${s.missions.length} Missionen · ${first ? first.name : '–'} → ${last ? last.name : '–'}`));
                    const det = this.el('details', 'spe-intro');
                    const lines = (typeof VFStoryDialogue !== 'undefined') ? VFStoryDialogue.forStory(s, { faction: f.faction }) : [];
                    det.appendChild(this.el('summary', '', `INTRO-SZENE · ${lines.length} Zeilen`));
                    lines.forEach((l, i2) => {
                        const ln = this.el('div', 'spe-line' + (l.role === 'pilot' ? ' is-pilot' : ''));
                        ln.append(this.el('b', '', `${i2 + 1}/${lines.length} ${l.who}`), this.el('span', '', l.text));
                        det.appendChild(ln);
                    });
                    card.appendChild(det);
                    list.appendChild(card);
                });
                block.appendChild(list);
                host.appendChild(block);
            });
        });
        tree.forEach((f) => f.kits.forEach((k) => { total += k.stories.length; }));
        if (!shown) host.appendChild(this.el('p', 'spe-label', 'Keine Stories für diesen Filter.'));
        const cnt = document.getElementById('speCount');
        if (cnt) cnt.textContent = `${shown} von ${total} Stories · ${off} ausgeblendet`;
        host.scrollTop = keep;
    }
}
const storyPurposeEditorUI = new StoryPurposeEditorUI();
