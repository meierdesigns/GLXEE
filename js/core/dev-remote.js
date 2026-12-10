"use strict";

/**
 * DEV REMOTE: floating panel of the EDIT sidebar. Column gradient, colours of the DevMode GUI,
 * themes (both together) and the Deploy ZIP export. Opened through runToolsAction('devSettings').
 */
var vfDevRemote = (function () {
    const GRAD_KEY = 'vf_ag_colgrad_v1';
    const GUI_KEY = 'vf_devgui_v1';
    const THEMES_KEY = 'vf_devthemes_v1';
    const POS_KEY = 'vf_dev_settings_pos_v1';
    // No vf_ prefix: these two would otherwise be saved into the build with the dev settings.
    const OPEN_KEY = 'devRemoteOpen';
    const TAB_KEY = 'devRemoteTab';

    const GRAD_DEF = { color: '#274a68', color2: '#274a68', strip: 100, strength: 100, solid: 0, reach: 280, curve: 100 };
    const SLIDERS = [
        ['strip', 'STRIP', 0, 100, '%'],
        ['strength', 'POWER', 0, 100, '%'],
        ['solid', 'EDGE', 0, 200, 'px'],
        ['reach', 'REACH', 0, 600, 'px'],
        ['curve', 'CURVE', 30, 300, '%']
    ];

    const R = 'html:root:root ';
    const ED = [R + '.ag-overlay', R + '.vf-dock-editor'];
    const inEditors = function (tail) { return ED.map(function (e) { return e + ' ' + tail; }); };
    const BUTTONS = inEditors('button:not(.ag-card-header):not(.ag-env-state)').concat(R + '#vf-dev-settings button');
    // [key, label, colour shown while unset, [[selectors, css property]]]
    const GUI = [
        ['dockBg', 'SIDEBAR BG', '#0d1520', [[[R + '#vf-edit-dock', R + '#vf-edit-dock .vf-edit-dock-head'], 'background']]],
        ['dockHead', 'SIDEBAR TITLES', '#5f8db3', [[[R + '#vf-edit-dock .vf-bezel-dd-cluster h4', R + '#vf-edit-dock .vf-edit-dock-head em'], 'color']]],
        ['dockText', 'SIDEBAR TEXT', '#cfe6ff', [[[R + '#vf-edit-dock .vf-bezel-dd-tile'], 'color']]],
        ['editorBg', 'EDITOR BG', '#131a23', [[ED, 'background-color']]],
        ['cardBg', 'CARD BG', '#131a23', [[inEditors('.ag-card').concat(R + '#vf-dev-settings section'), 'background-color']]],
        ['headerBg', 'CARD HEADER', '#223f5a', [[inEditors('.ag-card-header'), 'background']]],
        ['title', 'HEADINGS', '#7cc4ff', [[inEditors('.ag-card-title').concat(inEditors(':is(h1, h2, h3, h4)'), R + '#vf-dev-settings h4', R + '#vf-dev-settings header'), 'color']]],
        ['btnBg', 'BUTTON BG', '#16283a', [[BUTTONS, 'background-color']]],
        ['btnText', 'BUTTON TEXT', '#cfe6ff', [[BUTTONS, 'color']]],
        ['border', 'BORDERS', '#2f4a63', [[BUTTONS.concat(R + '#vf-edit-dock', R + '#vf-dev-settings', R + '#vf-dev-settings section'), 'border-color']]]
    ];

    const gui = function (dockBg, dockHead, dockText, editorBg, cardBg, headerBg, title, btnBg, btnText, border) {
        return { dockBg: dockBg, dockHead: dockHead, dockText: dockText, editorBg: editorBg, cardBg: cardBg, headerBg: headerBg, title: title, btnBg: btnBg, btnText: btnText, border: border };
    };
    const grad = function (color, color2) { return Object.assign({}, GRAD_DEF, { color: color, color2: color2 }); };
    const PRESETS = {
        DEFAULT: { gui: {}, grad: GRAD_DEF },
        MIDNIGHT: { gui: gui('#07070f', '#8b8be0', '#d6d6ff', '#0a0a14', '#12121f', '#1d1d38', '#a9a9ff', '#1a1a30', '#e0e0ff', '#35356a'), grad: grad('#2b2b66', '#12121f') },
        AMBER: { gui: gui('#120d05', '#c98a2e', '#ffe2b0', '#15100a', '#1d160c', '#3a2a10', '#ffc15e', '#2a1f0e', '#ffe2b0', '#6a4a1c'), grad: grad('#6a4a1c', '#2a1f0e') },
        MATRIX: { gui: gui('#030a05', '#3ca35a', '#b8f5c8', '#050d07', '#0a150d', '#10301b', '#5dff8a', '#0d2415', '#b8f5c8', '#1f5c33'), grad: grad('#1f5c33', '#0a150d') },
        SLATE: { gui: gui('#16181b', '#9aa2ad', '#e4e7eb', '#1b1e22', '#23272c', '#31363d', '#e4e7eb', '#2d3238', '#f0f2f4', '#4a515a'), grad: grad('#4a515a', '#23272c') }
    };

    function read(key) {
        try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { return {}; }
    }
    function write(key, value) {
        try { localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value)); } catch (e) { /* optional */ }
    }
    const isColor = function (v) { return /^#[0-9a-f]{6}$/i.test(v); };

    function loadGrad() {
        const saved = read(GRAD_KEY);
        const g = Object.assign({}, GRAD_DEF, saved);
        if (!saved.color2) g.color2 = g.color;   // stored before there was an end colour
        return g;
    }

    function applyGrad(g) {
        const mix = function (a, share, b) { return 'color-mix(in srgb, ' + a + ' ' + share.toFixed(1) + '%, ' + b + ')'; };
        // [opacity, position] of the soft default falloff; CURVE bends the positions (below 100 = fades early).
        const stops = [[1, 0], [0.72, 0.086], [0.45, 0.23], [0.24, 0.43], [0.09, 0.68], [0, 1]].map(function (st) {
            const pos = Math.pow(st[1], 100 / g.curve);
            const tone = mix(g.color2, pos * 100, g.color);
            return mix(tone, g.strength * st[0], 'transparent') + ' ' + Math.round(g.solid + pos * g.reach) + 'px';
        });
        const style = document.documentElement.style;
        style.setProperty('--ag-grad-bg', 'linear-gradient(90deg, ' + stops.join(', ') + ')');
        style.setProperty('--ag-grad-strip', mix(g.color, g.strip, '#131a23'));
    }

    /** Only colours the user set become rules, so an untouched GUI keeps its own stylesheet look. */
    function applyGui(values) {
        let css = '';
        GUI.forEach(function (item) {
            const v = values[item[0]];
            if (!isColor(v)) return;
            item[3].forEach(function (rule) { css += rule[0].join(',') + '{' + rule[1] + ':' + v + ' !important}\n'; });
        });
        let tag = document.getElementById('vf-devgui-style');
        if (!tag) {
            tag = document.createElement('style');
            tag.id = 'vf-devgui-style';
            document.documentElement.appendChild(tag);
        }
        tag.textContent = css;
    }

    // ---- MENU: profiles that say which editors the EDIT sidebar offers, and in which order ----
    // No vf prefix: a personal menu must not ship with the dev settings.
    const MENU_KEY = 'devMenuProfiles';

    const ALL_EDITORS = ['bezelEditor', 'hudLayoutEditor', 'themeEditor', 'shotBehavior', 'abilityEditor', 'difficultyEditor', 'shipEditor', 'enemyEditor',
        'componentEditor', 'factionCommand', 'planetEditor', 'transmissionEditor', 'storyPurposeEditor', 'soundtrackEditor', 'assetGen', 'devLibraryEditor'];
    // Starter profiles: what each one shows.
    const STARTERS = {
        DEFAULT: ALL_EDITORS,
        DESIGN: ['bezelEditor', 'hudLayoutEditor', 'themeEditor', 'componentEditor', 'assetGen', 'devLibraryEditor'],
        BALANCING: ['shotBehavior', 'abilityEditor', 'difficultyEditor', 'shipEditor', 'enemyEditor'],
        STORY: ['factionCommand', 'planetEditor', 'transmissionEditor', 'storyPurposeEditor', 'soundtrackEditor']
    };

    function loadMenu() {
        const m = read(MENU_KEY);
        m.profiles = m.profiles || {};
        if (!m.seeded) {   // once: own profiles stay, deleted starters do not come back
            Object.keys(STARTERS).forEach(function (n) {
                if (!m.profiles[n]) m.profiles[n] = { hidden: ALL_EDITORS.filter(function (k) { return STARTERS[n].indexOf(k) < 0; }) };
            });
            m.seeded = 1;
            write(MENU_KEY, m);
        }
        if (!m.profiles[m.active]) m.active = Object.keys(m.profiles)[0] || 'DEFAULT';
        const p = m.profiles[m.active] = m.profiles[m.active] || {};
        p.hidden = p.hidden || [];
        p.order = p.order || {};
        p.clusters = p.clusters || [];
        return m;
    }
    const rank = function (list, key) { const at = list.indexOf(key); return at < 0 ? list.length : at; };
    const clustersOf = function (dock) { return Array.from(dock.querySelectorAll('.vf-edit-dock-body .vf-bezel-dd-cluster[data-cluster]')); };
    const tilesOf = function (cluster) { return Array.from(cluster.querySelectorAll('.vf-bezel-dd-tile[data-tools-action]')); };
    /** Sorts nodes among themselves by the saved list; unknown ones keep their place at the end. */
    const sortNodes = function (nodes, list, keyOf) {
        if (!nodes.length) return;
        const parent = nodes[0].parentNode;
        nodes.slice().sort(function (a, b) { return rank(list, keyOf(a)) - rank(list, keyOf(b)); })
            .forEach(function (n) { parent.appendChild(n); });
    };

    function applyMenu(dock) {
        dock = dock || document.getElementById('vf-edit-dock');
        if (!dock) return;
        const m = loadMenu();
        const p = m.profiles[m.active];
        // The built order is remembered, so switching to an unsorted profile restores it.
        clustersOf(dock).forEach(function (c, i) {
            if (!c.dataset.home) c.dataset.home = i;
            tilesOf(c).forEach(function (t, n) { if (!t.dataset.home) t.dataset.home = n; });
        });
        const byHome = function (a, b) { return a.dataset.home - b.dataset.home; };
        const clusters = clustersOf(dock).sort(byHome);
        clusters.forEach(function (c) { c.parentNode.appendChild(c); });
        sortNodes(clusters, p.clusters, function (c) { return c.dataset.cluster; });
        clusters.forEach(function (c) {
            const tiles = tilesOf(c).sort(byHome);
            tiles.forEach(function (t) { t.parentNode.appendChild(t); });
            sortNodes(tiles, p.order[c.dataset.cluster] || [], function (t) { return t.dataset.toolsAction; });
            let shown = 0;
            tiles.forEach(function (t) {
                const off = p.hidden.indexOf(t.dataset.toolsAction) >= 0;
                t.classList.toggle('vf-menu-off', off);
                if (!off) shown++;
            });
            c.classList.toggle('vf-menu-off', !shown);
            c.style.setProperty('--vf-tiles', shown);
        });
    }

    function showMenu(panel) {
        const host = panel.querySelector('.ds-menu');
        const dock = document.getElementById('vf-edit-dock');
        if (!host) return;
        // Reopened after a reload before the sidebar exists: wait for it.
        if (!dock) { setTimeout(function () { if (panel.isConnected) showMenu(panel); }, 150); return; }
        const m = loadMenu();
        const p = m.profiles[m.active];
        const names = Object.keys(m.profiles);
        const pick = panel.querySelector('[data-menu-profile]');
        pick.textContent = '';
        names.forEach(function (n) { pick.add(new Option(n, n, false, n === m.active)); });
        panel.querySelector('[data-menu="delete"]').disabled = names.length < 2;
        host.textContent = '';
        clustersOf(dock).forEach(function (c) {
            const name = c.dataset.cluster;
            const group = document.createElement('div');
            group.className = 'ds-menu-group';
            group.dataset.cl = name;
            // Same colour as the cluster in the sidebar.
            group.style.setProperty('--vf-cl', getComputedStyle(c).getPropertyValue('--vf-cl').trim() || '#4fb3ff');
            const head = document.createElement('div');
            head.className = 'ds-menu-head';
            head.draggable = true;
            head.textContent = name;
            group.appendChild(head);
            tilesOf(c).forEach(function (t) {
                const key = t.dataset.toolsAction;
                const row = document.createElement('div');
                row.className = 'ds-menu-row';
                row.draggable = true;
                row.dataset.key = key;
                row.innerHTML = '<label><input type="checkbox" data-ed="' + key + '"' + (p.hidden.indexOf(key) < 0 ? ' checked' : '') + '><i></i><span></span></label>';
                const icon = t.querySelector('svg');
                if (icon) row.querySelector('i').appendChild(icon.cloneNode(true));
                row.querySelector('span').textContent = t.getAttribute('aria-label') || t.textContent.trim();
                group.appendChild(row);
            });
            host.appendChild(group);
        });
    }

    function bindMenu(panel) {
        const update = function (change) {
            const m = loadMenu();
            change(m, m.profiles[m.active]);
            write(MENU_KEY, m);
            applyMenu();
            showMenu(panel);
        };
        // Drag and drop: editors within their group, groups by their title. The list moves live, drop saves it.
        let dragged = null;
        panel.addEventListener('dragstart', function (e) {
            const row = e.target.closest && e.target.closest('.ds-menu-row, .ds-menu-head');
            if (!row) return;
            dragged = row.classList.contains('ds-menu-head') ? row.parentNode : row;
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', dragged.dataset.key || dragged.dataset.cl);
            dragged.classList.add('is-dragged');
        });
        panel.addEventListener('dragover', function (e) {
            if (!dragged) return;
            const isGroup = dragged.classList.contains('ds-menu-group');
            const over = e.target.closest && e.target.closest(isGroup ? '.ds-menu-group' : '.ds-menu-row');
            if (!over || over.parentNode !== dragged.parentNode) return;
            e.preventDefault();
            if (over === dragged) return;
            const r = over.getBoundingClientRect();
            over.parentNode.insertBefore(dragged, e.clientY < r.top + r.height / 2 ? over : over.nextSibling);
        });
        panel.addEventListener('drop', function (e) { if (dragged) e.preventDefault(); });
        panel.addEventListener('dragend', function () {
            if (!dragged) return;
            dragged = null;
            const groups = Array.from(panel.querySelectorAll('.ds-menu-group'));
            update(function (m, p) {
                p.clusters = groups.map(function (g) { return g.dataset.cl; });
                groups.forEach(function (g) {
                    p.order[g.dataset.cl] = Array.from(g.querySelectorAll('.ds-menu-row')).map(function (r) { return r.dataset.key; });
                });
            });
        });
        // On window in the capture phase: the game's own key handlers would swallow Enter before the panel sees it.
        const onEnter = function (e) {
            if (!panel.isConnected) { window.removeEventListener('keydown', onEnter, true); return; }
            if (e.key !== 'Enter' || !e.target || !panel.contains(e.target) || e.target.dataset.menuName === undefined) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            panel.querySelector('[data-menu="new"]').click();
        };
        window.addEventListener('keydown', onEnter, true);
        panel.addEventListener('change', function (e) {
            const t = e.target;
            if (t.dataset.menuProfile !== undefined) update(function (m) { m.active = t.value; });
            else if (t.dataset.ed) update(function (m, p) {
                p.hidden = p.hidden.filter(function (k) { return k !== t.dataset.ed; });
                if (!t.checked) p.hidden.push(t.dataset.ed);
            });
        });
        panel.addEventListener('click', function (e) {
            const btn = e.target.closest('button');
            if (!btn) return;
            if (btn.dataset.menu === 'new') {
                const field = panel.querySelector('[data-menu-name]');
                const name = field.value.trim().toUpperCase();
                if (!name) { field.focus(); return; }
                // A new profile starts as a copy of the current one.
                update(function (m, p) { if (!m.profiles[name]) m.profiles[name] = JSON.parse(JSON.stringify(p)); m.active = name; });
                field.value = '';
            } else if (btn.dataset.menu === 'delete') {
                const m = loadMenu();
                if (!window.confirm('Delete menu profile "' + m.active + '"?')) return;
                update(function (now) { delete now.profiles[now.active]; now.active = Object.keys(now.profiles)[0]; });
            } else if (btn.dataset.menu === 'all') {
                update(function (m, p) { p.hidden = []; p.order = {}; p.clusters = []; });
            }
        });
    }

    function makeDraggable(panel) {
        const head = panel.querySelector('header');
        const place = function (p) {
            const x = Math.max(0, Math.min(window.innerWidth - panel.offsetWidth, p.x));
            const y = Math.max(0, Math.min(window.innerHeight - panel.offsetHeight, p.y));
            Object.assign(panel.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' });
            return { x: x, y: y };
        };
        const saved = read(POS_KEY);
        if (Number.isFinite(saved.x)) place(saved);
        head.addEventListener('pointerdown', function (e) {
            if (e.button !== 0 || e.target.closest('button')) return;
            e.preventDefault();
            head.setPointerCapture(e.pointerId);
            const r = panel.getBoundingClientRect();
            const dx = e.clientX - r.left, dy = e.clientY - r.top;
            const move = function (m) { write(POS_KEY, place({ x: m.clientX - dx, y: m.clientY - dy })); };
            const up = function () {
                head.removeEventListener('pointermove', move);
                head.removeEventListener('lostpointercapture', up);
            };
            head.addEventListener('pointermove', move);
            head.addEventListener('lostpointercapture', up);
        });
        head.addEventListener('dblclick', function () {
            panel.removeAttribute('style');
            try { localStorage.removeItem(POS_KEY); } catch (e) { /* optional */ }
        });
    }

    function html() {
        return '<header><i></i><b>DEV REMOTE</b><button type="button" data-ds="close" aria-label="Close">&#10005;</button></header>'
            + '<nav>' + [['menu', 'MENU'], ['grad', 'GRADIENT'], ['gui', 'GUI'], ['themes', 'THEMES']].map(function (t) {
                return '<button type="button" data-tab="' + t[0] + '">' + t[1] + '</button>';
            }).join('') + '</nav>'
            + '<section data-page="menu"><div class="ds-save"><select data-menu-profile aria-label="Menu profile"></select><button type="button" data-menu="delete" title="Delete profile">&#10005;</button></div>'
            + '<div class="ds-save"><input type="text" maxlength="20" placeholder="NEW PROFILE" aria-label="Profile name" data-menu-name><button type="button" data-menu="new">+ CREATE</button></div>'
            + '<div class="ds-menu"></div>'
            + '<button type="button" data-menu="all">SHOW ALL, DEFAULT ORDER</button>'
            + '</section>'
            + '<section data-page="grad"><div class="ds-preview"></div>'
            + '<div class="ds-row"><span>COLOURS</span><div class="ds-pair"><input type="color" data-grad="color" aria-label="Start colour"><input type="color" data-grad="color2" aria-label="End colour"></div></div>'
            + SLIDERS.map(function (s) {
                const range = ' min="' + s[2] + '" max="' + s[3] + '" step="1" data-grad="' + s[0] + '"';
                return '<div class="ds-row" data-wheel="' + s[0] + '"><span title="Double-click: default">' + s[1] + '</span>'
                    + '<input type="range"' + range + ' aria-label="' + s[1] + '">'
                    + '<input type="number"' + range + ' aria-label="' + s[1] + ' value"><em>' + s[4] + '</em></div>';
            }).join('')
            + '<button type="button" data-ds="reset-grad">RESET GRADIENT</button></section>'
            + '<section data-page="gui">' + GUI.map(function (g) {
                return '<div class="ds-row ds-gui"><span>' + g[1] + '</span><input type="color" data-gui="' + g[0] + '" aria-label="' + g[1] + '">'
                    + '<button type="button" data-clear="' + g[0] + '" title="Back to default">&#8634;</button></div>';
            }).join('') + '<button type="button" data-ds="reset-gui">RESET GUI</button></section>'
            + '<section data-page="themes"><div class="ds-themes"></div>'
            + '<div class="ds-save"><input type="text" maxlength="20" placeholder="NAME" aria-label="Theme name"><button type="button" data-ds="save">SAVE THEME</button></div></section>'
            + '<button type="button" class="ds-wide" data-ds="zip">&#11015; EXPORT DEPLOY ZIP</button>';
    }

    function toggle(runAction) {
        const open = document.getElementById('vf-dev-settings');
        if (open) { open.remove(); write(OPEN_KEY, '0'); return; }
        write(OPEN_KEY, '1');
        const panel = document.createElement('aside');
        panel.id = 'vf-dev-settings';
        panel.innerHTML = html();
        let g = loadGrad();
        let colors = read(GUI_KEY);

        const showGrad = function (skip) {
            applyGrad(g);
            panel.querySelectorAll('[data-grad]').forEach(function (i) { if (i !== skip) i.value = g[i.dataset.grad]; });
        };
        const showGui = function () {
            applyGui(colors);
            GUI.forEach(function (item) {
                const input = panel.querySelector('[data-gui="' + item[0] + '"]');
                const set = isColor(colors[item[0]]);
                input.value = set ? colors[item[0]] : item[2];
                input.parentNode.classList.toggle('is-set', set);
            });
        };
        const showThemes = function () {
            const own = read(THEMES_KEY);
            const list = panel.querySelector('.ds-themes');
            list.textContent = '';
            const add = function (name, theme, removable) {
                const row = document.createElement('div');
                const use = document.createElement('button');
                use.type = 'button';
                use.className = 'ds-theme';
                use.style.setProperty('--sw', (theme.gui && theme.gui.headerBg) || theme.grad.color);
                use.textContent = name;
                use.addEventListener('click', function () {
                    g = Object.assign({}, GRAD_DEF, theme.grad);
                    colors = Object.assign({}, theme.gui);
                    write(GRAD_KEY, g); write(GUI_KEY, colors);
                    showGrad(); showGui();
                });
                row.appendChild(use);
                if (removable) {
                    const del = document.createElement('button');
                    del.type = 'button';
                    del.title = 'Delete theme';
                    del.textContent = '✕';
                    del.addEventListener('click', function () {
                        if (!window.confirm('Delete theme "' + name + '"?')) return;
                        delete own[name];
                        write(THEMES_KEY, own);
                        showThemes();
                    });
                    row.appendChild(del);
                }
                list.appendChild(row);
            };
            Object.keys(PRESETS).forEach(function (n) { add(n, PRESETS[n], false); });
            Object.keys(own).forEach(function (n) { add(n, own[n], true); });
        };
        const showTab = function (tab) {
            if (!panel.querySelector('[data-page="' + tab + '"]')) tab = 'grad';
            panel.querySelectorAll('[data-page]').forEach(function (p) { p.hidden = p.dataset.page !== tab; });
            panel.querySelectorAll('[data-tab]').forEach(function (b) { b.classList.toggle('is-on', b.dataset.tab === tab); });
            write(TAB_KEY, tab);
        };
        const setValue = function (key, value, source) {
            const spec = SLIDERS.find(function (s) { return s[0] === key; });
            if (spec) value = Math.max(spec[2], Math.min(spec[3], Math.round(Number(value) || 0)));
            g[key] = value;
            showGrad(source);
            write(GRAD_KEY, g);
        };

        panel.addEventListener('input', function (e) {
            const t = e.target;
            if (t.dataset.grad) {
                if (t.type === 'number' && t.value === '') return;   // still typing
                setValue(t.dataset.grad, t.value, t.type === 'number' ? t : null);
            } else if (t.dataset.gui) {
                colors[t.dataset.gui] = t.value;
                write(GUI_KEY, colors);
                showGui();
            }
        });
        panel.addEventListener('change', function (e) { if (e.target.type === 'number') showGrad(); });
        panel.addEventListener('wheel', function (e) {
            const row = e.target.closest('[data-wheel]');
            if (!row) return;
            e.preventDefault();
            setValue(row.dataset.wheel, g[row.dataset.wheel] + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 10 : 1));
        }, { passive: false });
        panel.addEventListener('dblclick', function (e) {
            const row = e.target.closest('[data-wheel]');
            if (row && e.target.tagName === 'SPAN') setValue(row.dataset.wheel, GRAD_DEF[row.dataset.wheel]);
        });
        panel.addEventListener('click', function (e) {
            const btn = e.target.closest('button');
            if (!btn) return;
            if (btn.dataset.tab) showTab(btn.dataset.tab);
            else if (btn.dataset.clear) { delete colors[btn.dataset.clear]; write(GUI_KEY, colors); showGui(); }
            else if (btn.dataset.ds === 'close') { panel.remove(); write(OPEN_KEY, '0'); }
            else if (btn.dataset.ds === 'reset-grad') { g = Object.assign({}, GRAD_DEF); write(GRAD_KEY, g); showGrad(); }
            else if (btn.dataset.ds === 'reset-gui') { colors = {}; write(GUI_KEY, colors); showGui(); }
            else if (btn.dataset.ds === 'zip') runAction('deployZip');
            else if (btn.dataset.ds === 'save') {
                const field = panel.querySelector('[data-page="themes"] .ds-save input');
                const name = field.value.trim().toUpperCase();
                if (!name || PRESETS[name]) { field.focus(); return; }
                const own = read(THEMES_KEY);
                if (own[name] && !window.confirm('Overwrite theme "' + name + '"?')) return;
                own[name] = { gui: Object.assign({}, colors), grad: Object.assign({}, g) };
                write(THEMES_KEY, own);
                field.value = '';
                showThemes();
            }
        });
        ['click', 'pointerdown', 'mousedown', 'keydown', 'keyup', 'wheel'].forEach(function (t) {
            panel.addEventListener(t, function (e) { e.stopPropagation(); });
        });

        document.documentElement.appendChild(panel);
        showGrad();
        showGui();
        showThemes();
        bindMenu(panel);
        showMenu(panel);
        let tab = 'grad';
        try { tab = localStorage.getItem(TAB_KEY) || 'grad'; } catch (e) { /* default */ }
        showTab(tab);
        makeDraggable(panel);
    }

    applyGrad(loadGrad());
    applyGui(read(GUI_KEY));
    return { toggle: toggle, applyMenu: applyMenu };
})();
window.vfDevRemote = vfDevRemote;
