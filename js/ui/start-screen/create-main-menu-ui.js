"use strict";

// StartScreenManager methods, split from start-screen.js.
extendClass(StartScreenManager, {
    createMainMenuUI(content) {
        content.classList.add('start-screen-retro', 'start-screen-main');
        // Home station of the active (else most recent) pilot as the backdrop.
        const pmBase = typeof profileManager !== 'undefined' ? profileManager : null;
        const basePilot = pmBase && pmBase.getRecentProfiles
            ? ((pmBase.hasActiveProfile() && pmBase.getActiveProfile()) || pmBase.getRecentProfiles(1)[0] || null)
            : null;
        // Full-bleed backdrop behind the whole screen (not boxed into a padded column,
        // so it actually reaches the screen edges); composed toward the left so it
        // reads as sitting left of the menu rather than directly behind it.
        this.mountStationBackdrop(content, basePilot);
        this.rebuildVisibleMenu();
        if (this.selectedIndex >= this.menuItems.length) {
            this.selectedIndex = Math.max(0, this.menuItems.length - 1);
        }
        // Don't land on a greyed-out entry (e.g. LOAD with no pilots).
        if (this.isMenuItemLocked(this.menuItems[this.selectedIndex])) {
            const first = this.menuItems.findIndex((id) => !this.isMenuItemLocked(id));
            if (first >= 0) this.selectedIndex = first;
        }

        const title = document.createElement('h1');
        title.textContent = 'GLXEE';
        title.className = 'start-screen-title';

        const subtitle = document.createElement('p');
        subtitle.textContent = '...a MRDSN Production';
        subtitle.className = 'start-screen-subtitle';

        const menu = document.createElement('div');
        menu.className = 'start-screen-menu start-screen-menu-clustered';

        let flatIndex = 0;
        this.visibleMenuClusters.forEach((cluster) => {
            const group = document.createElement('div');
            group.className = 'menu-cluster';
            group.dataset.cluster = cluster.id;

            if (cluster.label) {
                const header = document.createElement('div');
                header.className = 'menu-cluster-title';
                header.textContent = cluster.label;
                group.appendChild(header);
            }

            cluster.items.forEach((entry) => {
                const index = flatIndex;
                flatIndex += 1;
                const itemId = entry.id;
                const locked = this.isMenuItemLocked(itemId);
                const menuItem = document.createElement('div');
                const primaryClass = entry.primary ? ' menu-item-primary' : '';
                const lockedClass = locked ? ' locked' : '';
                menuItem.className = `menu-item${primaryClass}${lockedClass}${index === this.selectedIndex ? ' selected' : ''}`;
                menuItem.dataset.menuIndex = String(index);
                menuItem.dataset.cluster = cluster.id;
                if (locked) menuItem.setAttribute('aria-disabled', 'true');

                const iconWrap = document.createElement('span');
                iconWrap.className = 'menu-item-icon';
                const iconKey = entry.icon || this.menuIconById[itemId];
                if (typeof iconRenderer !== 'undefined' && iconKey) {
                    // Big chunky variant where one exists, shown at 64 px.
                    const hdKey = { hsStation: 'menuStationHd', menuProfiles: 'menuProfilesHd', menuLoad: 'menuLoadHd', menuNewPilot: 'menuNewPilotHd', menuSettings: 'menuSettingsHd', menuCredits: 'menuCreditsHd' }[iconKey];
                    const hd = hdKey && typeof IconSprites !== 'undefined' && IconSprites[hdKey];
                    iconWrap.innerHTML = iconRenderer.imgHtml(hd ? hdKey : iconKey, hd ? 64 : 48, 'menu-pixel-icon');
                }

                const text = document.createElement('span');
                text.className = 'menu-item-text';
                const label = document.createElement('span');
                label.className = 'menu-item-label';
                label.textContent = entry.label || itemId;
                text.appendChild(label);
                // Description lives in the tooltip, not as a subline
                if (locked && itemId === 'PROFILES') {
                    menuItem.dataset.uiTip = 'No pilots to load — create a new pilot first';
                } else if (entry.desc) {
                    menuItem.dataset.uiTip = entry.desc;
                }

                menuItem.appendChild(iconWrap);
                menuItem.appendChild(text);
                menuItem.addEventListener('mouseenter', () => {
                    this.selectedIndex = index;
                    this.updateMenuSelection();
                });
                menuItem.addEventListener('click', () => {
                    if (locked) return;
                    this.selectedIndex = index;
                    this.updateMenuSelection();
                    this.selectMenuItem();
                });
                group.appendChild(menuItem);
            });

            menu.appendChild(group);
        });

        const footer = document.createElement('div');
        footer.className = 'start-screen-footer';
        if (this.devMode) {
            footer.innerHTML =
                '<span class="dev-mode-badge">DEV MODE ON</span>' +
                '<span class="dev-mode-hint">SHIFT+C TOGGLE</span>' +
                '<span class="dev-mode-hint-block">' +
                'ARCHIVE: K Know/Forget • B Build/Unbuild • V Visit/Unvisit • C Clear/Unclear' +
                '</span>';
        } else {
            footer.innerHTML = '<span class="dev-mode-hint">SHIFT+C DEV MODE</span>';
        }

        content.appendChild(title);
        content.appendChild(subtitle);
        // Menu centered (via an empty left spacer matching the scoreboard's width),
        // recent-pilots scoreboard on the right. The station itself is the full-bleed
        // backdrop mounted above, not a row child.
        const menuRow = document.createElement('div');
        menuRow.className = 'start-menu-row';
        const menuSpacer = document.createElement('div');
        menuSpacer.className = 'start-menu-row-spacer';
        menuSpacer.setAttribute('aria-hidden', 'true');
        menuRow.appendChild(menuSpacer);
        menuRow.appendChild(menu);
        const board = this.buildRecentPilotsBoard();
        if (board) menuRow.appendChild(board);
        content.appendChild(menuRow);
        const utilRow = document.createElement('div');
        utilRow.className = 'ui-menu-util-row';
        utilRow.appendChild(this.buildIntroBtn());
        content.appendChild(utilRow);
        // Dev hint lives in the hover row; the DEV MODE ON badge stays visible
        if (this.devMode) content.appendChild(footer);
        else utilRow.appendChild(footer);
    },
    /** Arcade top-5 style scoreboard of all played profiles (scrolls past 5). */
    buildRecentPilotsBoard() {
        const pm = typeof profileManager !== 'undefined' ? profileManager : null;
        if (!pm || !pm.getRecentProfiles) return null;
        // All played profiles, ranked by score like an arcade top list; the
        // board stays 5 rows tall and scrolls for the rest.
        const recent = pm.getRecentProfiles()
            .map((p) => ({ p, score: pm.getProfileScore(p) }))
            .sort((a, b) => b.score - a.score);
        const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const activeId = pm.hasActiveProfile() ? pm.getActiveProfile().id : null;
        const board = document.createElement('div');
        board.className = 'start-scoreboard';
        const rows = recent.map(({ p, score: raw }, i) => {
            const faction = String(p.faction || 'pirate');
            const portrait = p.portrait && typeof heroPortrait !== 'undefined' ? heroPortrait.html(p.portrait, null, { nobg: true }) : '';
            const emblem = portrait || (typeof profileSelectionManager !== 'undefined' && profileSelectionManager.getFactionEmblemHtml
                ? profileSelectionManager.getFactionEmblemHtml(faction, 24) : '');
            const score = raw.toLocaleString('en-US');
            return `<li class="start-scoreboard-row is-pickable${p.id === activeId ? ' is-active' : ''}" data-profile-id="${esc(p.id)}" tabindex="0" role="button" data-ui-tip="${p.id === activeId ? 'Active pilot' : 'Select pilot'}">` +
                `<span class="start-scoreboard-rank">${i + 1}</span>` +
                `<span class="start-scoreboard-emblem">${emblem}</span>` +
                `<span class="start-scoreboard-name">${esc(p.name)}</span>` +
                `<span class="start-scoreboard-score">${score}</span>` +
                '</li>';
        }).join('') + Array.from({ length: Math.max(0, 5 - recent.length) }, (_, k) =>
            '<li class="start-scoreboard-row is-empty">' +
            `<span class="start-scoreboard-rank">${recent.length + k + 1}</span>` +
            '<span class="start-scoreboard-emblem"></span>' +
            '<span class="start-scoreboard-name">---</span>' +
            '<span class="start-scoreboard-score">0</span>' +
            '</li>').join('');
        board.innerHTML =
            '<div class="start-scoreboard-title">RECENT PILOTS</div>' +
            '<div class="start-scoreboard-head"><span>#</span><span></span><span>NAME</span><span>SCORE</span></div>' +
            `<ol class="start-scoreboard-list">${rows}</ol>`;
        // Picking a row loads that pilot and launches straight into the game
        // (START is always a new game).
        board.querySelectorAll('.start-scoreboard-row.is-pickable').forEach((row) => {
            const pick = () => {
                const id = row.getAttribute('data-profile-id');
                if (id !== activeId) pm.setActive(id);
                // Always land in the home station (not the last saved tab /
                // menu) — same order as the START path: station first, then
                // hide the start screen. If the switch fails in place
                // (state of the previous pilot), a reload loads the new one.
                const open = () => {
                    try {
                        if (typeof homeStationUI === 'undefined') throw new Error('no station');
                        homeStationUI.show({ tab: 'station', menuTab: null, onClose: () => this.returnToHub() });
                        this.hide();
                        if (!homeStationUI.isVisible) throw new Error('station not shown');
                    } catch (err) {
                        console.warn('[start] pilot switch fell back to reload:', err);
                        location.reload();
                    }
                };
                if (typeof homeStationUI === 'undefined' && typeof window.ensureVfStation === 'function') {
                    window.ensureVfStation(() => open());
                } else {
                    open();
                }
            };
            const found = recent.find((x) => x.p.id === row.getAttribute('data-profile-id'));
            const pilot = found && found.p;
            const bd = () => this._stationBackdrop;
            row.addEventListener('mouseenter', () => { if (bd()) bd().hover(pilot); });
            row.addEventListener('focus', () => { if (bd()) bd().hover(pilot); });
            row.addEventListener('mouseleave', () => { if (bd()) bd().hover(null); });
            row.addEventListener('blur', () => { if (bd()) bd().hover(null); });
            row.addEventListener('click', pick);
            row.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                e.stopPropagation();
                pick();
            });
        });
        // Portraits (deferred-station) and faction emblems (deferred-profiles)
        // aren't loaded yet at boot — load them in the background and patch
        // the rows once ready, instead of blocking the start screen on them.
        if (recent.length) {
            const patchEmblems = () => {
                board.querySelectorAll('.start-scoreboard-row[data-profile-id]').forEach((row) => {
                    const found = recent.find((x) => x.p.id === row.getAttribute('data-profile-id'));
                    if (!found) return;
                    const emblemEl = row.querySelector('.start-scoreboard-emblem');
                    if (!emblemEl) return;
                    const faction = String(found.p.faction || 'pirate');
                    const portrait = found.p.portrait && typeof heroPortrait !== 'undefined' ? heroPortrait.html(found.p.portrait, null, { nobg: true }) : '';
                    const emblem = portrait || (typeof profileSelectionManager !== 'undefined' && profileSelectionManager.getFactionEmblemHtml
                        ? profileSelectionManager.getFactionEmblemHtml(faction, 24) : '');
                    if (emblem) emblemEl.innerHTML = emblem;
                });
            };
            if (typeof window.ensureVfStation === 'function') window.ensureVfStation(patchEmblems);
            if (typeof window.ensureVfProfiles === 'function') window.ensureVfProfiles(patchEmblems);
        }
        // Keep the board exactly 5 rows tall and let the rest scroll.
        requestAnimationFrame(() => {
            const list = board.querySelector('.start-scoreboard-list');
            if (!list) return;
            const visible = Array.from(list.children).slice(0, 5);
            if (!visible.length) return;
            const cap = visible.reduce((sum, el) => sum + el.offsetHeight, 0);
            if (list.scrollHeight > cap) list.style.maxHeight = `${cap}px`;
        });
        return board;
    },
    createEmbeddedMenuUI(content) {
        this.clearSettingsMenuCategories();
        if (this.embeddedMenuTab === 'layout' || this.embeddedMenuTab === 'portraits') this.embeddedMenuTab = 'settings';
        this.syncEmbeddedFlags();

        const header = document.createElement('div');
        header.className = 'hs-menu-panel-header';

        // The MENU panel no longer lists the game title / profile line (the pilot card shows it).
        const brand = document.createElement('div');
        brand.className = 'hs-menu-panel-brand';
        header.appendChild(brand);

        const tabs = document.createElement('div');
        tabs.className = 'hs-menu-panel-tabs';
        this.embeddedMenuTabs.forEach((tab) => {
            if (tab.id === 'settings') {
                const slot = document.createElement('span');
                slot.className = 'hs-settings-menu-slot';
                tabs.appendChild(slot);
                return;
            }
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'hs-menu-panel-tab' + (tab.id === this.embeddedMenuTab ? ' active' : '');
            btn.dataset.menuTab = tab.id;
            const iconWrap = document.createElement('span');
            iconWrap.className = 'hs-menu-panel-tab-icon';
            if (typeof iconRenderer !== 'undefined' && tab.icon) {
                iconWrap.innerHTML = iconRenderer.imgHtml(tab.icon, 28, 'menu-pixel-icon');
            }
            const label = document.createElement('span');
            label.className = 'hs-menu-panel-tab-label';
            label.textContent = tab.label;
            btn.appendChild(iconWrap);
            btn.appendChild(label);
            btn.addEventListener('click', () => this.setEmbeddedMenuTab(tab.id));
            tabs.appendChild(btn);
        });
        // The station top bar already shows these tabs (renderMenuTabs);
        // only build the in-panel copy when no station bar hosts the menu.
        const stationHostsTabs = typeof homeStationUI !== 'undefined' && homeStationUI.isVisible;
        if (!stationHostsTabs) header.appendChild(tabs);

        const stationSlot = stationHostsTabs && homeStationUI.overlay?.querySelector('.hs-subnav-menu > .hs-settings-menu-slot');
        const slot = stationSlot || tabs.querySelector('.hs-settings-menu-slot');
        const category = this.requestedSettingsMenuCategory;
        this.requestedSettingsMenuCategory = null;
        const body = document.createElement('div');
        body.className = 'hs-menu-panel-body';
        if (this.embeddedMenuTab === 'profiles') {
            this.fillEmbeddedProfiles(body);
        } else if (this.embeddedMenuTab === 'audio') {
            this.createSettingsUI(body, { bare: true, audioOnly: true });
        } else if (this.embeddedMenuTab === 'settings' || this.embeddedMenuTab === 'assets') {
            this.createSettingsUI(body, { bare: true, excludeSound: true, category });
        } else {
            body.classList.add('hs-menu-panel-body-credits');
            this.fillEmbeddedCredits(body);
        }

        this.mountSettingsMenuCategories(slot, body.querySelector('.settings-panel-tabs:not(:has(.settings-tab-nav[hidden])) .settings-cluster-tabs'), (id) => {
            this.requestedSettingsMenuCategory = id;
            if (stationSlot) homeStationUI.openMainMenuOverlay({ tab: 'settings' });
            else this.setEmbeddedMenuTab('settings');
        });

        const footer = document.createElement('div');
        footer.className = 'start-screen-footer hs-menu-panel-footer';
        footer.innerHTML = this.devMode
            ? '<span class="dev-mode-badge">DEV MODE ON</span><span class="dev-mode-hint">SHIFT+C TOGGLE</span>'
            : '<span class="dev-mode-hint">SHIFT+C DEV MODE</span>';

        content.appendChild(header);
        content.appendChild(body);
        if (category) this.settingsMenuCategoryTabs?.querySelector('[aria-selected="true"]')?.focus();
        const utilRow = document.createElement('div');
        utilRow.className = 'ui-menu-util-row';
        utilRow.appendChild(this.buildControlsShowBtn());
        utilRow.appendChild(this.buildIntroBtn());
        content.appendChild(utilRow);
        // Dev hint lives in the hover row; the DEV MODE ON badge stays visible
        if (this.devMode) content.appendChild(footer);
        else utilRow.appendChild(footer);
    },
    clearSettingsMenuCategories() {
        this.settingsMenuCategoryTabs?.remove();
        this.settingsMenuCategoryTabs = null;
    },
    fillEmbeddedProfiles(body) {
        const panel = document.createElement('div');
        panel.className = 'hs-menu-panel-section';

        const heading = document.createElement('h2');
        heading.className = 'hs-menu-panel-section-title';
        heading.textContent = 'PROFILES';
        panel.appendChild(heading);

        const active = document.createElement('p');
        active.className = 'hs-menu-panel-copy';
        if (typeof profileManager !== 'undefined' && profileManager.hasActiveProfile()) {
            const p = profileManager.getActiveProfile();
            active.textContent = `Active pilot: ${p.name}`;
        } else {
            active.textContent = 'No profile loaded.';
        }
        panel.appendChild(active);

        // Profiles listed right here — pick one to switch pilots.
        if (typeof profileManager !== 'undefined' && profileManager.getProfiles) {
            const activeId = profileManager.hasActiveProfile() ? profileManager.getActiveProfile().id : null;
            const profiles = profileManager.getProfiles();
            const factions = (typeof factionManager !== 'undefined' && factionManager.getFactionIds)
                ? factionManager.getFactionIds().slice() : [];
            profiles.forEach((p) => {
                const f = p.faction || 'pirate';
                if (factions.indexOf(f) === -1) factions.push(f);
            });
            if (this._profileFactionFilter && factions.indexOf(this._profileFactionFilter) === -1) {
                this._profileFactionFilter = null;
            }
            const list = document.createElement('div');
            list.className = 'hs-menu-profile-list';
            let applyFilter = () => {
                const f = this._profileFactionFilter;
                list.querySelectorAll('.hs-menu-profile-row').forEach((row) => {
                    row.hidden = !!f && row.getAttribute('data-faction') !== f;
                });
                filterBar.querySelectorAll('[data-profile-filter]').forEach((b) => {
                    const on = !!f && b.getAttribute('data-profile-filter') === f;
                    b.classList.toggle('is-active', on);
                    b.setAttribute('aria-pressed', on ? 'true' : 'false');
                });
            };
            const filterBar = document.createElement('div');
            filterBar.className = 'hs-menu-profile-filters';
            filterBar.setAttribute('role', 'group');
            filterBar.setAttribute('aria-label', 'Filter by faction');
            // The five faction buttons are the only filter: one at a time, none = show all.
            factions.forEach((f) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'hs-menu-profile-filter';
                b.setAttribute('data-profile-filter', f);
                const count = profiles.filter((p) => (p.faction || 'pirate') === f).length;
                const emblem = f && typeof profileSelectionManager !== 'undefined' && profileSelectionManager.getFactionEmblemHtml
                    ? profileSelectionManager.getFactionEmblemHtml(f, 24)
                    : '';
                b.innerHTML = emblem ? `<span class="hs-menu-profile-filter-ico">${emblem}</span>` : '';
                b.appendChild(document.createTextNode(f.toUpperCase()));
                if (!count) b.classList.add('is-empty');
                if (f && typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle) {
                    const st = factionShipStyles.getFactionStyle(f);
                    if (st && st.accent) b.style.setProperty('--row-accent', st.accent);
                }
                b.addEventListener('click', () => {
                    // Clicking the active faction again clears the filter.
                    this._profileFactionFilter = this._profileFactionFilter === f ? null : f;
                    applyFilter();
                });
                filterBar.appendChild(b);
            });
            const createBtn = document.createElement('button');
            createBtn.type = 'button';
            createBtn.className = 'hs-menu-profile-filter hs-menu-profile-create';
            createBtn.innerHTML = '<svg class="hs-menu-profile-act-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v12M2 8h12"/></svg>CREATE PROFILE';
            createBtn.addEventListener('click', () => this.openProfileCreate(this._profileFactionFilter));
            filterBar.appendChild(createBtn);
            panel.appendChild(filterBar);
            let pinned = null;
            // Redraw after switch / delete; with no pilot left, back to the start menu.
            const rerender = () => {
                if (!profileManager.hasActiveProfile()) {
                    if (typeof homeStationUI !== 'undefined' && homeStationUI.isVisible) homeStationUI.hide();
                    if (this.hideEmbedded) this.hideEmbedded();
                    this.show({ forceMenu: true });
                    return;
                }
                if (typeof homeStationUI !== 'undefined' && homeStationUI.isVisible) {
                    homeStationUI.createUI();
                    if (homeStationUI._menuArmed && this.focusEmbeddedButtons) this.focusEmbeddedButtons();
                } else {
                    this.createStartScreenUI();
                }
            };
            profiles.forEach((p) => {
                const faction = p.faction || 'pirate';
                // Row = div (it holds its own SWITCH / DELETE buttons).
                const row = document.createElement('div');
                row.tabIndex = 0;
                row.setAttribute('role', 'button');
                row.className = 'hs-menu-profile-row' + (p.id === activeId ? ' is-active' : '');
                row.setAttribute('data-faction', faction);
                if (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle) {
                    const st = factionShipStyles.getFactionStyle(faction);
                    if (st && st.accent) row.style.setProperty('--row-accent', st.accent);
                }
                const emblem = (typeof profileSelectionManager !== 'undefined' && profileSelectionManager.getFactionEmblemHtml)
                    ? profileSelectionManager.getFactionEmblemHtml(faction, 32, 4) : '';
                const icoSwitch = '<svg class="hs-menu-profile-act-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5h10M9 2l3 3-3 3M14 11H4M7 8l-3 3 3 3"/></svg>';
                const icoDelete = '<svg class="hs-menu-profile-act-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h12M6 4V2h4v2M4 4l1 10h6l1-10M7 7v4M9 7v4"/></svg>';
                const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
                row.innerHTML =
                    `<span class="hs-menu-profile-emblem" title="${esc(faction.toUpperCase())}">${emblem}</span>` +
                    `<span class="hs-menu-profile-name">${esc(p.name)}</span>` +
                    // Badge cell always present (empty when inactive) so the actions keep their column.
                    (p.id === activeId ? '<span class="hs-menu-profile-badge">ACTIVE</span>' : '<span class="hs-menu-profile-badge-slot"></span>') +
                    `<span class="hs-menu-profile-actions">` +
                    (p.id === activeId ? '' : `<button type="button" class="hs-menu-profile-act" data-profile-switch="${esc(p.id)}">${icoSwitch}<span class="hs-menu-profile-act-label">SWITCH</span></button>`) +
                    `<button type="button" class="hs-menu-profile-act is-danger" data-profile-delete="${esc(p.id)}">${icoDelete}<span class="hs-menu-profile-act-label">DELETE</span></button>` +
                    `</span>`;
                row.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' && e.target === row) row.click();
                });
                // Row click only shows this pilot's details; switching is explicit.
                row.addEventListener('click', (e) => {
                    if (e.target.closest('.hs-menu-profile-act')) return;
                    pinned = p;
                    renderStats(p);
                });
                const switchBtn = row.querySelector('[data-profile-switch]');
                if (switchBtn) {
                    switchBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        profileManager.setActive(p.id);
                        rerender();
                    });
                }
                const delBtn = row.querySelector('[data-profile-delete]');
                delBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    // Two-step: first click arms, second (within 3 s) deletes.
                    if (!delBtn.classList.contains('is-armed')) {
                        delBtn.classList.add('is-armed');
                        delBtn.querySelector('.hs-menu-profile-act-label').textContent = 'CONFIRM?';
                        clearTimeout(delBtn._disarm);
                        delBtn._disarm = setTimeout(() => {
                            delBtn.classList.remove('is-armed');
                            delBtn.querySelector('.hs-menu-profile-act-label').textContent = 'DELETE';
                        }, 3000);
                        return;
                    }
                    clearTimeout(delBtn._disarm);
                    profileManager.delete(p.id);
                    rerender();
                });
                list.appendChild(row);
            });
            const renderStats = (profile) => {
                if (typeof profileSelectionManager === 'undefined' || !profileSelectionManager.renderProfileDetails) return;
                stats.innerHTML = profileSelectionManager.renderProfileDetails(profile || null);
                if (profile && typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle) {
                    const st = factionShipStyles.getFactionStyle(profile.faction || 'pirate');
                    if (st && st.accent) stats.style.setProperty('--row-accent', st.accent);
                }
                const ren = stats.querySelector('[data-pd-act="rename"]');
                const del = stats.querySelector('[data-pd-act="delete"]');
                if (ren) {
                    ren.addEventListener('click', (e) => {
                        e.stopPropagation();
                        if (!profile) return;
                        const idx = profiles.findIndex((x) => x.id === profile.id);
                        if (idx < 0) return;
                        const openRename = () => {
                            if (typeof profileSelectionManager === 'undefined') return;
                            profileSelectionManager.show({
                                onClose: () => {
                                    if (typeof homeStationUI !== 'undefined' && homeStationUI.isVisible) homeStationUI.createUI();
                                    else this.createStartScreenUI();
                                }
                            });
                            profileSelectionManager.selectedIndex = idx;
                            profileSelectionManager.mode = 'rename';
                            profileSelectionManager.createUI();
                        };
                        if (typeof profileSelectionManager === 'undefined' && typeof window.ensureVfProfiles === 'function') {
                            const load = () => window.ensureVfProfiles(openRename);
                            if (typeof window.ensureVfStation === 'function') window.ensureVfStation(load);
                            else load();
                        } else {
                            openRename();
                        }
                    });
                }
                if (del) {
                    del.addEventListener('click', (e) => {
                        e.stopPropagation();
                        if (!profile) return;
                        // Same two-step confirm as the list-row delete.
                        if (!del.classList.contains('is-armed')) {
                            del.classList.add('is-armed');
                            const lab = del.querySelector('span:last-child');
                            if (lab) lab.textContent = 'CONFIRM?';
                            clearTimeout(del._disarm);
                            del._disarm = setTimeout(() => {
                                del.classList.remove('is-armed');
                                if (lab) lab.textContent = 'DELETE';
                            }, 3000);
                            return;
                        }
                        clearTimeout(del._disarm);
                        profileManager.delete(profile.id);
                        rerender();
                    });
                }
            };
            // No pilot active yet: preview the first one instead of an empty panel.
            const activeProfile = profiles.find((p) => p.id === activeId) || profiles[0] || null;
            list.querySelectorAll('.hs-menu-profile-row').forEach((row, i) => {
                const show = () => renderStats(profiles[i]);
                row.addEventListener('mouseenter', show);
                row.addEventListener('focus', show);
            });
            list.addEventListener('mouseleave', () => renderStats(pinned || activeProfile));
            const split = document.createElement('div');
            split.className = 'hs-menu-profile-split';
            const left = document.createElement('div');
            left.className = 'hs-menu-profile-col';
            const stats = document.createElement('aside');
            stats.className = 'profile-details hs-menu-profile-stats';
            const empty = document.createElement('p');
            empty.className = 'hs-menu-panel-copy hs-menu-profile-empty';
            empty.textContent = 'No pilots in this faction.';
            left.appendChild(list);
            left.appendChild(empty);
            split.appendChild(left);
            split.appendChild(stats);
            panel.appendChild(split);
            renderStats(activeProfile);
            const baseApply = applyFilter;
            applyFilter = () => {
                baseApply();
                empty.hidden = !!list.querySelector('.hs-menu-profile-row:not([hidden])');
            };
            applyFilter();
        }

        body.appendChild(panel);
    },
});
