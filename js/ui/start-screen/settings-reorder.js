"use strict";

// StartScreenManager methods: drag & drop order of the rows inside each settings section.
// The order is saved per row key in localStorage and applied to settingsItems before the
// panel is built, so keyboard navigation follows the visible order.
const SETTINGS_GROUPS_KEY = 'vf_settings_groups_v1';
const SETTINGS_DEFAULT_GROUPS = {
    look: [{ id: 'image', title: 'IMAGE ADJUSTMENTS', rows: ['globalLook:brightness', 'globalLook:contrast', 'globalLook:saturation', 'grayscale:Grayscale'] }],
    style: [
        { id: 'interface', title: 'INTERFACE', rows: ['borderWeight:Line Weight', 'indicatorWeight:Indicator', 'fontMenu:Font', 'controlsHints:Controls'] },
        { id: 'background', title: 'BACKGROUND', rows: ['bgParallax:BG Parallax', 'bgParallax:BG Mouse Follow'] },
        { id: 'frame', title: 'FRAME', rows: ['action:openFxTab:frame'] }
    ],
    voxel: [
        { id: 'render', title: 'SHIP RENDERING', rows: ['shipRenderStyle:Ship Render', 'voxelSize:Voxel Size'] },
        { id: 'frame', title: 'FRAME & PIXELS', rows: ['uiFx:pixelSize', 'uiFx:framePx', 'uiFx:frameRound'] },
        { id: 'interface', title: 'INTERFACE VOXELS', rows: ['uiFx:guiVoxel', 'uiFx:gvCell', 'uiFx:gvCorners', 'uiFx:gvText', 'uiFx:gvImages', 'uiFx:gvSvg'] }
    ],
    fx: [
        { id: 'light', title: 'LIGHTING', rows: ['uiFx:glow', 'uiFx:hdr', 'uiFx:vignette', 'uiFx:bloom'] },
        { id: 'tube', title: 'DISPLAY', rows: ['uiFx:scanlines', 'uiFx:crt', 'uiFx:chroma'] },
        { id: 'noise', title: 'NOISE & FLICKER', rows: ['uiFx:noise', 'uiFx:flicker'] }
    ],
    game: [
        { id: 'difficulty', title: 'DIFFICULTY', rows: [':Difficulty', 'action:difficultyEditor'] },
        { id: 'station', title: 'STATION & FACTIONS', rows: [':Station MENU Button', 'action:factionCommand'] }
    ],
    enemies: [
        { id: 'player', title: 'PLAYER', rows: ['playerSize:Player Size'] },
        { id: 'enemies', title: 'ENEMIES', rows: ['enemyClassSize:scout', 'enemyClassSize:assault', 'enemyClassSize:heavy', 'enemyClassSize:elite', 'enemyClassSize:capital'] }
    ],
    shots: [{ id: 'projectiles', title: 'PROJECTILE SIZE', rows: ['shotSize:player', 'shotSize:enemy', 'shotSize:boss'] }],
    assets: [
        { id: 'editors', title: 'ASSET TOOLS', rows: ['action:assetGen', 'action:assetGenFaction', 'action:assetGenFactionShips', 'action:faceEditor', 'action:devLibraryEditor', 'action:transmissionEditor', 'action:storyPurposeEditor'] },
        { id: 'bridge', title: 'RENDER SERVICES', rows: ['assetStatus:Bridge', 'comfySwitch:ComfyUI'] }
    ],
    debug: [{ id: 'tools', title: 'DEBUG PANELS', rows: ['action:openFxTab:perf', 'action:openFxTab:debug'] }],
    sound: [
        { id: 'mix', title: 'SOUND & VOLUME', rows: ['volume:Volume', ':Sound', ':Music'] },
        { id: 'music', title: 'SOUNDTRACK & STARTUP', rows: ['youtubeUrl:Menu Soundtrack', 'soundCode:Sound Code', 'action:startupSound', 'action:soundtrackEditor'] }
    ]
};
const SETTINGS_NAV_KEY = 'vf_settings_nav_v2';
let nextSettingsNavId = 0;
const SETTINGS_DEFAULT_CLUSTERS = [
    { id: 'appearance', title: 'APPEARANCE', sections: ['look', 'style', 'voxel', 'fx'] },
    { id: 'game', title: 'GAME', sections: ['game', 'controls', 'enemies', 'shots'] },
    { id: 'tools', title: 'TOOLS', sections: ['assets', 'debug'] },
];
const SETTINGS_AUDIO_CLUSTERS = [
    { id: 'audio', title: 'AUDIO', sections: ['sound'] },
];

extendClass(StartScreenManager, {
    /** Compact solid drag preview (the browser's own ghost of a glowing row looks washed out). */
    setSettingsDragImage(e, source, text) {
        const ghost = document.createElement('div');
        ghost.className = 'settings-drag-ghost';
        const icon = source.querySelector('.settings-section-icon');
        if (icon) ghost.appendChild(icon.cloneNode(true));
        const t = document.createElement('span');
        t.textContent = text;
        ghost.appendChild(t);
        document.body.appendChild(ghost);
        try { e.dataTransfer.setDragImage(ghost, 14, ghost.offsetHeight / 2); } catch (err) { /* optional */ }
        setTimeout(() => ghost.remove(), 0);
    },

    /** Moves the absolutely positioned drop bar to the gap before `ref` (or after the last child) without touching the layout. */
    positionDropLine(line, container, parent, ref) {
        if (line.parentNode !== container) container.appendChild(line);
        const c = container.getBoundingClientRect();
        let y;
        if (ref) y = ref.getBoundingClientRect().top - 4;
        else {
            const last = Array.from(parent.children).filter((n) => n !== line).pop();
            y = last ? last.getBoundingClientRect().bottom + 2 : parent.getBoundingClientRect().top;
        }
        line.style.top = Math.round(y - c.top + container.scrollTop) + 'px';
    },

    settingsItemKey(item) {
        const key = `${item.type || ''}:${item.fxKey || item.lookKey || item.enemyClass || item.shotKind || item.action || item.name || ''}`;
        return item.fxTab ? key + ':' + item.fxTab : key;
    },

    /** Next/previous settings row in the order shown on screen (rows can be regrouped by the user). */
    stepSettingsIndex(dir) {
        const host = this.getUIHost && this.getUIHost();
        const rows = host ? Array.from(host.querySelectorAll('details.settings-section[open] .settings-row[data-settings-index]')) : [];
        const at = rows.findIndex((r) => Number(r.dataset.settingsIndex) === this.settingsIndex);
        if (!rows.length) return -1;
        if (at < 0) return Number(rows[dir < 0 ? rows.length - 1 : 0].dataset.settingsIndex);
        const next = rows[Math.max(0, Math.min(rows.length - 1, at + dir))];
        return Number(next.dataset.settingsIndex);
    },

    /** Splits one section's rows into movable sub-clusters (saved per section). */
    buildSectionGroups(det) {
        const list = det.querySelector('.settings-section-list');
        if (!list) return;
        const sid = det.dataset.section;
        const rows = Array.from(list.children).filter((r) => r.dataset.settingsKey);
        if (!rows.length) return;
        const byKey = new Map(rows.map((r) => [r.dataset.settingsKey, r]));
        let all = {};
        try { all = JSON.parse(localStorage.getItem(SETTINGS_GROUPS_KEY) || '{}') || {}; } catch (e) { all = {}; }
        const base = all[sid] || SETTINGS_DEFAULT_GROUPS[sid] || [{ id: 'main', title: '', rows: rows.map((r) => r.dataset.settingsKey) }];
        const layout = base.map((g) => ({ id: String(g.id), title: String(g.title || ''), rows: (g.rows || []).filter((k) => byKey.has(k)) }))
            .filter((g) => g.rows.length);
        const placed = new Set(layout.flatMap((g) => g.rows));
        rows.forEach((r) => {
            if (placed.has(r.dataset.settingsKey)) return;
            const fallback = SETTINGS_DEFAULT_GROUPS[sid]?.find((g) => g.rows.includes(r.dataset.settingsKey));
            let group = fallback ? layout.find((g) => g.id === fallback.id) : layout[layout.length - 1];
            if (!group) {
                group = { id: fallback?.id || 'main', title: fallback?.title || '', rows: [] };
                layout.push(group);
            }
            group.rows.push(r.dataset.settingsKey);
        });

        list.style.position = 'relative';
        list.classList.add('settings-grouped');
        list.replaceChildren();
        const line = document.createElement('div');
        line.className = 'settings-drop-line is-abs';
        let drag = null;
        let target = null;
        let lastKey = '';
        const root = document.documentElement;
        const clearGroupMark = () => target?.mark?.classList.remove('is-drop-before', 'is-drop-after');
        const endDrag = () => {
            if (drag) drag.el.classList.remove('is-dragging');
            clearGroupMark();
            drag = null; target = null; lastKey = '';
            line.remove();
            root.removeAttribute('data-vf-dragging');
        };
        const save = () => {
            const out = Array.from(list.querySelectorAll(':scope > .settings-group')).map((g) => ({
                id: g.dataset.group,
                title: g.querySelector('.settings-group-title').textContent,
                rows: Array.from(g.querySelectorAll('.settings-row')).map((r) => r.dataset.settingsKey),
            }));
            all[sid] = out;
            try { localStorage.setItem(SETTINGS_GROUPS_KEY, JSON.stringify(all)); } catch (e) { /* optional */ }
        };
        const place = (parent, ref, key) => {
            if (key === lastKey) return;
            lastKey = key;
            clearGroupMark();
            target = { parent, ref };
            this.positionDropLine(line, list, parent, ref);
        };
        const before = (e, el) => { const r = el.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; };
        const startDrag = (e, el, type, text) => {
            drag = { el, type };
            el.classList.add('is-dragging');
            root.setAttribute('data-vf-dragging', 'on');
            e.dataTransfer.effectAllowed = 'move';
            try { e.dataTransfer.setData('text/plain', text); } catch (err) { /* optional */ }
            this.setSettingsDragImage(e, el, text);
        };
        const dropHere = (e) => {
            if (!drag || !target) return;
            e.preventDefault();
            target.parent.insertBefore(drag.el, target.ref);
            endDrag();
            save();
        };
        const wireRow = (row) => {
            const label = row.querySelector('.settings-row-label');
            if (!label) return;
            label.draggable = true;
            label.title = 'Drag to reorder or move to another cluster';
            label.addEventListener('dragstart', (e) => { e.stopPropagation(); startDrag(e, row, 'row', label.textContent.trim()); });
            label.addEventListener('dragend', endDrag);
            row.addEventListener('dragover', (e) => {
                if (!drag || drag.type !== 'row' || drag.el === row) return;
                e.preventDefault();
                const b = before(e, row);
                place(row.parentNode, b ? row : row.nextElementSibling, row.dataset.settingsKey + (b ? '<' : '>'));
            });
            row.addEventListener('drop', dropHere);
        };
        const makeGroup = (g) => {
            const blk = document.createElement('div');
            blk.className = 'settings-group';
            blk.dataset.group = g.id;
            const head = document.createElement('div');
            head.className = 'settings-group-head';
            head.draggable = true;
            head.title = 'Drag to move the cluster, double-click to rename';
            const title = document.createElement('span');
            title.className = 'settings-group-title';
            title.textContent = g.title;
            head.appendChild(title);
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'settings-cluster-del';
            del.textContent = '✕';
            del.title = 'Remove empty cluster';
            del.addEventListener('click', () => { blk.remove(); save(); });
            head.appendChild(del);
            head.addEventListener('dblclick', () => {
                const next = window.prompt('Cluster name', title.textContent);
                if (next != null) { title.textContent = next.trim().toUpperCase().slice(0, 24); head.classList.toggle('is-untitled', !title.textContent); save(); }
            });
            head.classList.toggle('is-untitled', !g.title);
            const body = document.createElement('div');
            body.className = 'settings-group-body';
            g.rows.forEach((k) => { const r = byKey.get(k); wireRow(r); body.appendChild(r); });
            head.addEventListener('dragstart', (e) => startDrag(e, blk, 'group', title.textContent || 'Cluster'));
            head.addEventListener('dragend', endDrag);
            blk.addEventListener('dragover', (e) => {
                if (!drag || drag.el === blk) return;
                if (drag.type === 'group') {
                    e.preventDefault();
                    const rect = blk.getBoundingClientRect();
                    const sideBySide = rect.width + 2 < list.getBoundingClientRect().width;
                    const b = sideBySide ? e.clientX < rect.left + rect.width / 2 : before(e, blk);
                    const nx = blk.nextElementSibling;
                    const ref = b ? blk : (nx?.classList.contains('settings-group') ? nx : null);
                    if (sideBySide) {
                        clearGroupMark();
                        line.remove();
                        lastKey = '';
                        target = { parent: list, ref, mark: blk };
                        blk.classList.add(b ? 'is-drop-before' : 'is-drop-after');
                    } else {
                        place(list, ref, g.id + (b ? '<' : '>'));
                    }
                } else if (head.contains(e.target) || e.target === body || !body.children.length) {
                    e.preventDefault();
                    place(body, body.firstElementChild, g.id + ':top');
                }
            });
            blk.addEventListener('drop', dropHere);
            blk.appendChild(head);
            blk.appendChild(body);
            return blk;
        };
        layout.forEach((g) => list.appendChild(makeGroup(g)));
    },

    makeSettingsCategoryButton(cluster) {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'settings-cluster-tab';
        tab.dataset.cluster = cluster.id;
        tab.setAttribute('role', 'tab');
        const iconKey = { appearance: 'theme', game: 'game', tools: 'debug', audio: 'sound' }[cluster.id];
        const icon = SETTINGS_SECTION_ICONS[iconKey] || SETTINGS_SECTION_ICONS[cluster.sections[0]];
        if (icon) tab.innerHTML = '<svg class="settings-section-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="' + icon + '"/></svg>';
        const title = document.createElement('span');
        title.className = 'settings-cluster-title';
        title.textContent = cluster.title;
        tab.appendChild(title);
        return tab;
    },

    mountSettingsMenuCategories(slot, categories, open) {
        if (!slot || slot.closest('.hs-subnav-empty')) return;
        if (!categories) {
            let saved = null;
            try { saved = JSON.parse(localStorage.getItem(SETTINGS_NAV_KEY) || 'null'); } catch (e) { /* optional */ }
            const settingsSections = new Set(SETTINGS_DEFAULT_CLUSTERS.flatMap((c) => c.sections));
            const layout = Array.isArray(saved) && saved.length ? saved.filter((c) =>
                Array.isArray(c?.sections) && c.sections.some((section) => settingsSections.has(section))) : SETTINGS_DEFAULT_CLUSTERS;
            categories = document.createElement('div');
            categories.className = 'settings-cluster-tabs';
            categories.setAttribute('role', 'tablist');
            categories.setAttribute('aria-label', 'Settings categories');
            const missing = SETTINGS_DEFAULT_CLUSTERS.filter((c) =>
                c.sections.some((section) => !layout.some((entry) => entry.sections.includes(section))) &&
                !layout.some((entry) => entry.id === c.id));
            for (const cluster of layout.concat(missing)) {
                const button = this.makeSettingsCategoryButton(cluster);
                button.setAttribute('aria-selected', 'false');
                button.addEventListener('click', () => open(cluster.id));
                categories.appendChild(button);
            }
        }
        categories.classList.add('settings-cluster-tabs-in-menu');
        categories.querySelectorAll('button').forEach((tab) => tab.setAttribute('data-nav-item', ''));
        slot.replaceChildren(categories);
        this.settingsMenuCategoryTabs = categories;
    },

    /** Category and section tabs above the active settings page. */
    buildSettingsMaster(panel, opts) {
        const ephemeral = !!(opts && opts.ephemeral);
        const defaultClusters = (opts && Array.isArray(opts.defaults) && opts.defaults.length)
            ? opts.defaults
            : SETTINGS_DEFAULT_CLUSTERS;
        if (!ephemeral) {
            const debug = document.createElement('details');
            debug.className = 'settings-section';
            debug.dataset.section = 'debug';
            debug.open = false;
            debug.innerHTML = `
                <summary class="settings-section-title">
                    <svg class="settings-section-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 5a2.5 2.5 0 0 1 5 0v1h-5zM4 7h8v3a4 4 0 0 1-8 0zM8 7v7M1.5 8.5H4M12 8.5h2.5M2.5 12.5L4.5 11.5M13.5 12.5L11.5 11.5"/></svg>
                    <span class="settings-section-name">DEBUG</span>
                </summary>
                <div class="settings-section-list">
                    <div class="settings-grouped">
                        <div class="settings-group">
                            <div class="settings-group-head"><span>DIAGNOSTICS</span></div>
                            <div class="settings-group-body">
                                <div class="settings-row">
                                    <span class="settings-row-label">FPS COUNTER</span>
                                    <button type="button" class="settings-cycle-btn" data-debug-action="fps">OFF</button>
                                </div>
                                <div class="settings-row">
                                    <span class="settings-row-label">PERFORMANCE MODE</span>
                                    <button type="button" class="settings-cycle-btn" data-debug-action="perf">OFF</button>
                                </div>
                            </div>
                        </div>
                        <div class="settings-group">
                            <div class="settings-group-head"><span>ACTIONS</span></div>
                            <div class="settings-group-body">
                                <div class="settings-row">
                                    <span class="settings-row-label">RELOAD GAME</span>
                                    <button type="button" class="settings-cycle-btn" data-debug-action="reload">RUN</button>
                                </div>
                                <div class="settings-row">
                                    <span class="settings-row-label">CLEAR LOCAL SETTINGS</span>
                                    <button type="button" class="settings-cycle-btn" data-debug-action="clear">CLEAR</button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>`;
            const debugSection = panel.querySelector('details.settings-section[data-section="debug"]');
            if (debugSection) debugSection.appendChild(debug.querySelector('.settings-grouped'));
            else panel.appendChild(debug);
            (debugSection || debug).querySelectorAll('[data-debug-action]').forEach((button) => {
                button.addEventListener('click', () => {
                    const action = button.dataset.debugAction;
                    if (action === 'reload') window.location.reload();
                    if (action === 'clear') {
                        try { localStorage.clear(); sessionStorage.clear(); } catch (e) { /* optional */ }
                        window.location.reload();
                    }
                    if (action === 'fps') {
                        const on = document.documentElement.toggleAttribute('data-vf-debug-fps');
                        button.textContent = on ? 'ON' : 'OFF';
                    }
                    if (action === 'perf') {
                        const on = document.documentElement.toggleAttribute('data-vf-performance');
                        button.textContent = on ? 'ON' : 'OFF';
                        try {
                            if (window.vfPerf) {
                                window.vfPerf.sway = on ? 'OFF' : 'AUTO';
                                window.vfPerf.heavy = 'OFF';
                                window.vfPerf.anim = on ? 'OFF' : 'ON';
                                localStorage.setItem('vf-perf', JSON.stringify(window.vfPerf));
                            }
                            document.documentElement.setAttribute('data-vf-perf-heavy', 'off');
                            document.documentElement.setAttribute('data-vf-perf-anim', on ? 'off' : 'on');
                            if (window.VFBgMouseParallaxParts && VFBgMouseParallaxParts.applyIntensity) {
                                VFBgMouseParallaxParts.applyIntensity(on ? 'OFF' : 'NORMAL', true);
                            }
                            if (on && typeof uiAppearanceManager !== 'undefined' && uiAppearanceManager.setFx) {
                                uiAppearanceManager.setFx('framePx', 'OFF');
                            }
                        } catch (e) { /* ignore */ }
                    }
                });
            });
        }
        const dets = Array.from(panel.querySelectorAll('details.settings-section'));
        if (!dets.length) return;
        const byId = new Map(dets.map((d) => [d.dataset.section, d]));
        let saved = null;
        if (!ephemeral) {
            try { saved = JSON.parse(localStorage.getItem(SETTINGS_NAV_KEY) || 'null'); } catch (e) { saved = null; }
        }
        const placed = new Set();
        const layout = (Array.isArray(saved) && saved.length ? saved : defaultClusters)
            .map((c) => ({
                id: String(c.id),
                title: String(c.title || 'CLUSTER'),
                // Missing sections (e.g. SOUND after the AUDIO menu split) drop out.
                sections: (c.sections || []).filter((id) => {
                    if (!byId.has(id) || placed.has(id)) return false;
                    placed.add(id);
                    return true;
                })
            }))
            .filter((c) => c.sections.length);
        dets.forEach((d) => {
            if (placed.has(d.dataset.section)) return;
            const home = defaultClusters.find((c) => c.sections.includes(d.dataset.section))
                || SETTINGS_DEFAULT_CLUSTERS.find((c) => c.sections.includes(d.dataset.section))
                || SETTINGS_AUDIO_CLUSTERS.find((c) => c.sections.includes(d.dataset.section));
            let target = home && layout.find((c) => c.id === home.id);
            if (!target) {
                target = { id: home?.id || 'main', title: home?.title || 'SETTINGS', sections: [] };
                layout.push(target);
            }
            target.sections.push(d.dataset.section);
        });

        dets.forEach((d) => this.buildSectionGroups(d));
        const nav = document.createElement('nav');
        nav.className = 'settings-nav settings-tab-nav';
        nav.setAttribute('aria-label', 'Settings navigation');
        const clusterTabs = document.createElement('div');
        clusterTabs.className = 'settings-cluster-tabs';
        clusterTabs.setAttribute('role', 'tablist');
        clusterTabs.setAttribute('aria-label', 'Settings categories');
        nav.appendChild(clusterTabs);
        const detail = document.createElement('div');
        detail.className = 'settings-detail';
        const heading = document.createElement('header');
        heading.className = 'settings-page-heading';
        const categoryLabel = document.createElement('span');
        const pageTitle = document.createElement('h2');
        heading.append(categoryLabel, pageTitle);
        detail.appendChild(heading);
        const items = new Map();
        const clusters = new Map();
        const navId = ++nextSettingsNavId;
        let drag = null;
        let target = null;
        let selected = null;
        const root = document.documentElement;
        const endDrag = () => {
            drag?.el.classList.remove('is-dragging');
            target?.mark.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-into');
            drag = target = null;
            root.removeAttribute('data-vf-dragging');
        };
        const save = () => {
            if (ephemeral) return;
            const out = Array.from(clusterTabs.children, (tab) => {
                const c = clusters.get(tab.dataset.cluster);
                return { id: c.id, title: tab.textContent, sections: Array.from(c.body.children, (btn) => btn.dataset.section) };
            });
            try { localStorage.setItem(SETTINGS_NAV_KEY, JSON.stringify(out)); } catch (e) { /* optional */ }
        };
        const show = (id) => {
            const item = items.get(id);
            if (!item) return;
            const activeBody = item.parentElement;
            if (!ephemeral && selected !== id) {
                try { localStorage.setItem('vf_settings_open_section', id); } catch (e) { /* optional */ }
            }
            selected = id;
            for (const c of clusters.values()) {
                const on = c.body === activeBody;
                c.body.hidden = !on;
                c.tab.classList.toggle('active', on);
                c.tab.setAttribute('aria-selected', String(on));
                c.tab.tabIndex = on ? 0 : -1;
                c.tab.setAttribute('aria-disabled', String(!c.body.children.length));
                if (on) {
                    c.lastSection = id;
                    categoryLabel.textContent = c.tab.textContent;
                }
            }
            pageTitle.textContent = item.textContent;
            heading.classList.toggle('is-single', categoryLabel.textContent === pageTitle.textContent);
            detail.scrollTop = 0;
            const activeSection = byId.get(id);
            if (!activeSection.querySelector(`[data-settings-index="${this.settingsIndex}"]`)) {
                this.settingsIndex = Number(activeSection.querySelector('[data-settings-index]')?.dataset.settingsIndex ?? -1);
            }
            dets.forEach((d) => {
                const on = d.dataset.section === id;
                if (d.open !== on) d.open = on;
                const btn = items.get(d.dataset.section);
                btn.classList.toggle('active', on);
                btn.setAttribute('aria-pressed', String(on));
            });
        };
        const selectCluster = (c) => {
            const section = Array.from(c.body.children).find((btn) => btn.dataset.section === c.lastSection) || c.body.firstElementChild;
            if (section) show(section.dataset.section);
        };
        const startDrag = (e, el, type, text) => {
            drag = { el, type };
            el.classList.add('is-dragging');
            root.setAttribute('data-vf-dragging', 'on');
            e.dataTransfer.effectAllowed = 'move';
            try { e.dataTransfer.setData('text/plain', text); } catch (err) { /* optional */ }
            this.setSettingsDragImage(e, el, text);
        };
        const markDrop = (e, mark, parent, into = false) => {
            e.preventDefault();
            const r = mark.getBoundingClientRect();
            const before = !into && e.clientX < r.left + r.width / 2;
            const side = into ? 'is-drop-into' : (before ? 'is-drop-before' : 'is-drop-after');
            if (target?.mark === mark && target.side === side) return;
            target?.mark.classList.remove(target.side);
            mark.classList.add(side);
            target = { mark, side, parent, ref: into ? null : (before ? mark : mark.nextElementSibling) };
        };
        const dropHere = (e) => {
            if (!drag || !target || e.currentTarget !== target.mark) return;
            e.preventDefault();
            const id = drag.el.dataset.section || selected;
            target.parent.insertBefore(drag.el, target.ref);
            endDrag();
            show(id);
            save();
        };
        const makeItem = (d) => {
            const id = d.dataset.section;
            const head = d.querySelector(':scope > summary.settings-section-title');
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'settings-nav-item';
            btn.dataset.section = id;
            btn.draggable = !ephemeral;
            const icon = head && head.querySelector('.settings-section-icon');
            if (icon) btn.appendChild(icon.cloneNode(true));
            const name = document.createElement('span');
            name.textContent = head ? head.textContent.trim() : id;
            btn.appendChild(name);
            btn.addEventListener('click', () => show(id));
            btn.addEventListener('dragstart', (e) => startDrag(e, btn, 'section', name.textContent));
            btn.addEventListener('dragend', endDrag);
            btn.addEventListener('dragover', (e) => {
                if (drag?.type === 'section' && drag.el !== btn) markDrop(e, btn, btn.parentElement);
            });
            btn.addEventListener('drop', dropHere);
            items.set(id, btn);
            detail.appendChild(d);
            d.addEventListener('toggle', () => { if (d.open && selected !== id) show(id); });
            return btn;
        };

        layout.forEach((c) => {
            const tab = this.makeSettingsCategoryButton(c);
            const title = tab.querySelector('.settings-cluster-title');
            tab.draggable = !ephemeral;
            tab.id = 'settings-category-' + navId + '-' + clusters.size;
            const body = document.createElement('div');
            body.className = 'settings-cluster-body';
            body.id = tab.id + '-sections';
            body.setAttribute('role', 'tabpanel');
            body.setAttribute('aria-labelledby', tab.id);
            tab.setAttribute('aria-controls', body.id);
            c.sections.forEach((id) => body.appendChild(makeItem(byId.get(id))));
            const cluster = { id: c.id, tab, body, lastSection: null };
            clusters.set(c.id, cluster);
            tab.addEventListener('click', () => selectCluster(cluster));
            tab.addEventListener('dragstart', (e) => startDrag(e, tab, 'cluster', tab.textContent));
            tab.addEventListener('dragend', endDrag);
            tab.addEventListener('dragover', (e) => {
                if (drag?.type === 'cluster' && drag.el !== tab) markDrop(e, tab, clusterTabs);
                if (drag?.type === 'section' && drag.el.parentElement !== body) markDrop(e, tab, body, true);
            });
            tab.addEventListener('drop', dropHere);
            tab.addEventListener('dblclick', () => {
                if (ephemeral) return;
                const next = window.prompt('Cluster name', tab.textContent);
                if (!next?.trim()) return;
                title.textContent = next.trim().toUpperCase().slice(0, 24);
                if (tab.classList.contains('active')) {
                    categoryLabel.textContent = title.textContent;
                    heading.classList.toggle('is-single', categoryLabel.textContent === pageTitle.textContent);
                }
                save();
            });
            clusterTabs.appendChild(tab);
            nav.appendChild(body);
        });
        clusterTabs.addEventListener('keydown', (e) => {
            const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
            if (!keys.includes(e.key) || e.target.getAttribute('role') !== 'tab') return;
            const tabs = Array.from(clusterTabs.children).filter((tab) => tab.getAttribute('aria-disabled') !== 'true');
            const at = tabs.indexOf(e.target);
            const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1
                : (at + (e.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length;
            e.preventDefault();
            e.stopPropagation();
            tabs[next]?.click();
            tabs[next]?.focus();
        });
        if (ephemeral && dets.length === 1) nav.hidden = true;

        panel.querySelectorAll('.settings-cluster').forEach((c) => c.remove());
        panel.classList.add('settings-panel-master', 'settings-panel-tabs');
        panel.appendChild(nav);
        panel.appendChild(detail);
        const open = dets.find((d) => d.open) || dets[0];
        const requested = clusters.get(opts?.category);
        const goto = this._settingsGoto;
        if (goto && items.has(goto)) {
            this._settingsGoto = null;
            show(goto);
        } else if (requested) selectCluster(requested);
        else show(open.dataset.section);
    },
});
