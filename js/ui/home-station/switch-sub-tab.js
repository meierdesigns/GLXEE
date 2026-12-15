"use strict";

// HomeStationUI methods, split from home-station.js.
extendClass(HomeStationUI, {
    switchSubTab(dir) {
        if (this.tab === 'shop') {
            const ids = this.getAvailableShopCategories();
            const idx = ids.indexOf(this.shopCategory);
            const next = ids[(idx + dir + ids.length) % ids.length];
            const prev = this.shopCategory;
            this.shopCategory = next;
            this.resetShopControlsIfNeeded(prev);
            this.statusMsg = '';
            this._navLevel = 'sub';
            this.persistTab();
            this.createUI();
            return true;
        }
        if (this.tab === 'upgrade') {
            const ids = this._upgradeSubTabs;
            const idx = ids.indexOf(this.upgradeSubTab);
            const next = ids[(idx + dir + ids.length) % ids.length];
            this.upgradeSubTab = next;
            this._shipModules = '';
            this._resBuyModal = null;
            this.statusMsg = '';
            this._navLevel = 'sub';
            this.persistTab();
            this.createUI();
            return true;
        }
        return false;
    },

    syncNavHint() {
        this.syncNavZone();
        if (!this.overlay || this.tab === 'menu') return;
        const hint = this.overlay.querySelector('.hs-footer .hs-footer-info-btn');
        if (!hint) return;
        const level = this.getNavLevel();
        if (this.tab === 'play') {
            if (this.isPlayMapActive()) {
                const gm = typeof galaxyMapManager !== 'undefined' ? galaxyMapManager : null;
                if (gm && gm.hasStageFocus && gm.hasStageFocus()) {
                    hint.setAttribute('data-ui-tip', '[STAGES] ←→ Pick | ENTER Replay | ↑ Map | ↓ Actions | ESC Back');
                } else if (gm && gm.hasActionFocus && gm.hasActionFocus()) {
                    hint.setAttribute('data-ui-tip', '[CARD] ←→ Actions | ENTER Confirm | ↑ Stages/Map | ESC Back');
                } else {
                    hint.setAttribute('data-ui-tip', '[MAP] ←→↑↓ Planets | ↓/ENTER Card | ESC Tabs');
                }
            } else {
                hint.setAttribute('data-ui-tip', '[TABS] ←→ Switch | ↓/ENTER Enter Map | ESC/BACKSPACE Menu');
            }
            return;
        }
        if (level === 'sub') {
            hint.setAttribute('data-ui-tip', '[SECTION] ←→ Switch | ENTER Enter Content | ESC/BACKSPACE Back to Tabs');
            return;
        }
        if (level === 'content') {
            const back = this.hasSubTabs() ? 'ESC/BACKSPACE Back to Section' : 'ESC/BACKSPACE Back to Tabs';
            hint.setAttribute('data-ui-tip', `[CONTENT] ↑↓←→ Navigate | ENTER Select | ${back}`);
            return;
        }
        const enterLabel = this.hasSubTabs() ? 'ENTER Sections | SHIFT+ENTER Content' : 'ENTER Enter Tab';
        hint.setAttribute('data-ui-tip', `[TABS] ←→ Switch | ${enterLabel} | ESC/BACKSPACE Menu`);
    },

    syncNavZone() {
        if (!this.overlay) return;
        const root = this.overlay.querySelector('.home-station-content');
        if (!root) return;
        root.classList.remove('hs-nav-tabs', 'hs-nav-sub', 'hs-nav-content', 'hs-nav-menu');
        // Menu-only tabs (COMPONENTS) share the menu's chrome and spacing.
        if (this.tab === 'menu' || this.isMenuRowTab()) {
            root.classList.add('hs-nav-menu');
            return;
        }
        const level = this.getNavLevel();
        if (level === 'sub') root.classList.add('hs-nav-sub');
        else if (level === 'content') root.classList.add('hs-nav-content');
        else root.classList.add('hs-nav-tabs');
    },

    syncPlayHint() {
        this.syncNavHint();
    },

    unmountPlayTab() {
        if (typeof galaxyMapManager === 'undefined') return;
        if (galaxyMapManager.isVisible && galaxyMapManager._mountEl) {
            galaxyMapManager.hide();
        }
    },

    focusActiveTab() {
        const list = this.getFocusables();
        const active = this.overlay && (
            ((this.tab === 'menu' || this._menuOnlyTabs.indexOf(this.tab) !== -1) && this.overlay.querySelector('.hs-menu-tab-btn.active')) ||
            // The active tab is the area's sub-nav tab (PLAY / HANGAR / …) when
            // there is one: climbing up lands there first, not on the area row.
            this.overlay.querySelector('.hs-subnav-tab.active') ||
            this.overlay.querySelector('.hs-tab.active') ||
            // PLAY belongs to no area: its launch button is the active tab.
            this.overlay.querySelector('.hs-play-launch.active') ||
            this.overlay.querySelector('.hs-home-btn.active')
        );
        const idx = active ? list.indexOf(active) : -1;
        if (idx >= 0) this.focusIndex = idx;
        this.refreshFocus();
    },

    renderResourceList(map, bagKind) {
        const ids = (typeof economyConfig !== 'undefined')
            ? economyConfig.resourceIds
            : Object.keys(map || {});
        const profile = this.getProfile();
        const stats = (typeof profileManager !== 'undefined' && profile)
            ? profileManager.getStationStats(profile)
            : { resourceCap: 80, cargoCap: 40 };
        const cap = bagKind === 'cargo' ? stats.cargoCap : stats.resourceCap;
        const parts = ids.map((id) => {
            const n = (map && map[id]) || 0;
            const label = (typeof economyConfig !== 'undefined')
                ? economyConfig.getResourceLabel(id)
                : id.toUpperCase();
            const empty = n <= 0 ? ' hs-res-empty' : '';
            const full = n >= cap ? ' hs-res-full' : '';
            return `<span class="hs-chip hs-res-chip hs-res-${id}${empty}${full}">` +
                `<span class="hs-chip-icon">${this.iconHtml(this.resourceIconKey(id), 32, 'hs-pixel')}</span>` +
                `<span class="hs-chip-meta">` +
                `<span class="hs-chip-label">${label}</span>` +
                `<span class="hs-chip-value">${n}<span class="hs-chip-cap">/${cap}</span></span>` +
                `</span>` +
                `</span>`;
        });
        return parts.join('') || this.emptyHtml('hsShop', 'EMPTY');
    },

    formatUpgradeEffect(node, level) {
        if (!node || typeof node.effect !== 'function' || level <= 0) return '—';
        if (node.skillText) return node.skillText(level);
        if (node.grantsWeapon) return 'WEAPON · ' + String(node.grantsWeapon).replace(/_/g, ' ').toUpperCase();
        const bonus = node.effect(level) || {};
        const parts = [];
        if (bonus.resourceCap) parts.push('+' + bonus.resourceCap + ' STORE');
        if (bonus.storageSlots) parts.push('+' + bonus.storageSlots + ' BAY');
        if (bonus.cargoCap) parts.push('+' + bonus.cargoCap + ' CARGO');
        if (bonus.shipSlots) parts.push('+' + bonus.shipSlots + ' SHIP SLOT' + (bonus.shipSlots > 1 ? 'S' : ''));
        if (bonus.craftDiscount) parts.push('-' + Math.round(bonus.craftDiscount * 100) + '% CRAFT');
        if (bonus.dropBonus) parts.push('+' + Math.round(bonus.dropBonus * 1000) / 10 + '% BP DROP');
        if (node.bonusStat) {
            const def = FACTION_UPGRADE_BONUS[node.bonusStat];
            if (def.text) return def.text(bonus[node.bonusStat]);
        }
        if (bonus.impulseDrive) parts.push('IMPULSE READY');
        if (bonus.warpDrive) parts.push('WARP ' + bonus.warpDrive);
        if (bonus.exploreBudget) parts.push('+' + bonus.exploreBudget + ' EXPLORE');
        if (bonus.repGainMul && bonus.repGainMul > 1) {
            parts.push('+' + Math.round((bonus.repGainMul - 1) * 100) + '% REP');
        }
        if (bonus.tradeBonus) parts.push('+' + Math.round(bonus.tradeBonus * 100) + '% TRADE');
        if (bonus.contractRepBonus) parts.push('+' + bonus.contractRepBonus + ' CONTRACT REP');
        if (bonus.contractPayMul && bonus.contractPayMul > 1) {
            parts.push('+' + Math.round((bonus.contractPayMul - 1) * 100) + '% CONTRACT PAY');
        }
        return parts.join(' · ') || 'ACTIVE';
    },

    /** Effect of a node level as icon chips: [{icon, text}] (same facts as formatUpgradeEffect). */
    upgradeEffectChips(node, level) {
        if (!node || typeof node.effect !== 'function' || level <= 0) return [];
        if (node.grantsWeapon) return [{ icon: 'statWeapon', text: String(node.grantsWeapon).replace(/_/g, ' ').toUpperCase() }];
        const b = node.effect(level) || {};
        const out = [];
        const add = (icon, text) => out.push({ icon, text });
        if (node.bonusStat && FACTION_UPGRADE_BONUS[node.bonusStat].text) {
            const def = FACTION_UPGRADE_BONUS[node.bonusStat];
            return [{ icon: def.icon, text: def.text(b[node.bonusStat]) }];
        }
        if (b.resourceCap) add('hsStores', '+' + b.resourceCap + ' STORE');
        if (b.storageSlots) add('hsHangar', '+' + b.storageSlots + ' BAY');
        if (b.cargoCap) add('hsCargo', '+' + b.cargoCap + ' CARGO');
        if (b.shipSlots) add('hsShip', '+' + b.shipSlots + ' SHIP SLOT' + (b.shipSlots > 1 ? 'S' : ''));
        if (b.craftDiscount) add('hsCraft', '-' + Math.round(b.craftDiscount * 100) + '% CRAFT');
        if (b.dropBonus) add('hsBlueprint', '+' + Math.round(b.dropBonus * 1000) / 10 + '% BP DROP');
        if (b.impulseDrive) add('hsUpgrade', 'IMPULSE READY');
        if (b.warpDrive) add('hsUpgrade', 'WARP ' + b.warpDrive);
        if (b.exploreBudget) add('hsExplore', '+' + b.exploreBudget + ' EXPLORE');
        if (b.repGainMul && b.repGainMul > 1) add('hsUpgrade', '+' + Math.round((b.repGainMul - 1) * 100) + '% REP');
        if (b.tradeBonus) add('hsShop', '+' + Math.round(b.tradeBonus * 100) + '% TRADE');
        if (b.contractRepBonus) add('hsUpgrade', '+' + b.contractRepBonus + ' CONTRACT REP');
        if (b.contractPayMul && b.contractPayMul > 1) add('hsShop', '+' + Math.round((b.contractPayMul - 1) * 100) + '% CONTRACT PAY');
        return out;
    },

    upgradeEffectChipsHtml(node, level) {
        const chips = this.upgradeEffectChips(node, level);
        if (!chips.length) return `<span class="hs-upg-tip-val">${this.formatUpgradeEffect(node, level)}</span>`;
        return `<span class="hs-upg-tip-chips">` + chips.map((c) =>
            `<span class="hs-upg-tip-chip"><span class="hs-upg-tip-ico">${this.iconHtml(c.icon, 16, 'hs-pixel')}</span>${c.text}</span>`
        ).join('') + `</span>`;
    },

    upgradeNodeIconHtml(node, size) {
        if (node.grantsWeapon && typeof iconRenderer !== 'undefined' && iconRenderer.weaponImgHtml) {
            return iconRenderer.weaponImgHtml(node.grantsWeapon, size, 'hs-pixel', false);
        }
        return this.iconHtml(node.icon || 'hsUpgrade', size, 'hs-pixel');
    },

    buildUpgradeSlotBadges(level, maxLevel, shown) {
        const max = Math.max(1, Math.round(Number(maxLevel) || 1));
        // One box per level, all the same size. A one-off unlock has no steps to show.
        if (max < 2) return '';
        const open = Math.min(max, shown || max);
        const have = Math.max(0, Math.min(open, Number(level) || 0));
        const slots = Array.from({ length: open }, (_, i) =>
            `<span class="hs-upg-slot" style="--upg-fill:${i < have ? 100 : 0}%"></span>`);
        return `<span class="hs-upg-slots" aria-hidden="true">${slots.join('')}${open < max ? `<span class="hs-upg-slot-more">+?</span>` : ''}</span>`;
    },

    renderUpgradeSubTabs() {
        return this._upgradeSubTabs.map((id) => {
            const meta = this._upgradeSubMeta[id] || { label: id.toUpperCase() };
            const active = this.upgradeSubTab === id;
            return `<button type="button" class="hs-shop-cat ${active ? 'active' : ''}" data-upgrade-sub="${id}" data-nav-item>` +
                `<span class="hs-chip-icon">${this.iconHtml(meta.icon, 32, 'hs-pixel')}</span>` +
                `<span>${meta.label}</span></button>`;
        }).join('');
    },

    buildUpgradeTooltip(node, level, maxed, locked, check, cost, tipBelow, dock) {
        const profile = this.getProfile();
        const row = (label, body, cls) => `<div class="hs-upg-tip-row hs-upg-tip-line${cls ? ' ' + cls : ''}">` +
            `<span class="hs-upg-tip-key">${label}</span><span class="hs-upg-tip-body">${body}</span></div>`;
        const costHtml = cost ? this.renderCostGrid(cost, (profile && profile.resources) || {}, profile) : '';
        const step = profileManager.upgradeStepCap(node.id, profile);
        let statusLine = '';
        if (maxed) {
            statusLine = row('STATUS', '<span class="hs-upg-tip-val">MAX LEVEL</span>');
        } else if (locked) {
            const req = economyConfig.getStationUpgradeNode(node.requires);
            const reqName = req ? req.label : String(node.requires || '').toUpperCase();
            const icon = req ? `<span class="hs-upg-tip-req-icon" aria-hidden="true">${this.upgradeNodeIconHtml(req, 24)}</span>` : '';
            statusLine = row('LOCKED', `<span class="hs-upg-tip-req">${icon}<span class="hs-upg-tip-val">BUILD ${reqName} L${node.requireLevel || 1} FIRST</span></span>`, 'hs-upg-tip-lock');
        } else if (step.next && level >= step.cap) {
            const g = step.next;
            const what = g.kind === 'boss' ? (g.need > 1 ? 'BOSSES' : 'BOSS') : 'MISSIONS';
            statusLine = row('SEALED', `<span class="hs-upg-tip-val">${g.kind === 'boss' ? 'DEFEAT' : 'COMPLETE'} ${g.need} ${what} (${g.have}/${g.need})</span>`, 'hs-upg-tip-lock');
        } else if (check && check.ok) {
            statusLine = row('UPGRADE', costHtml || '<span class="hs-upg-tip-val">—</span>', 'hs-upg-tip-ok');
        } else {
            statusLine = row('NEED', costHtml || `<span class="hs-upg-tip-val">${(check && check.reason) || '—'}</span>`);
        }
        const head = `<div class="hs-upg-tip-title">${node.label}${node.maxLevel > 1 ? ` · ${level}/${step.cap}` : ''}${dock ? this.buildUpgradeSlotBadges(level, node.maxLevel, step.cap) : ''}</div>` +
            `<div class="hs-upg-tip-desc">${node.desc || ''}</div>`;
        const rows = row('NOW', level > 0 ? this.upgradeEffectChipsHtml(node, level) : '<span class="hs-upg-tip-val">NOT BUILT</span>') +
            (!maxed && level < step.cap ? row('NEXT', this.upgradeEffectChipsHtml(node, level + 1)) : '') +
            statusLine;
        // Bottom bar: name and large level steps on the left, the value rows side by side.
        const body = dock
            ? `<span class="hs-upg-dock-ico" aria-hidden="true">${this.upgradeNodeIconHtml(node, 64)}</span><div class="hs-upg-dock-head">${head}</div><div class="hs-upg-dock-rows">${rows}</div>`
            : head + rows;
        return `<div class="hs-upg-tip${tipBelow ? ' below' : ''}" role="tooltip">${body}</div>`;
    },

    ensureUpgradeTipHost() {
        if (this._upgTipHost && this._upgTipHost.isConnected) return this._upgTipHost;
        const el = document.createElement('div');
        el.className = 'hs-upg-tip hs-upg-tip-float';
        el.setAttribute('role', 'tooltip');
        el.hidden = true;
        document.body.appendChild(el);
        this._upgTipHost = el;
        return el;
    },

    showUpgradeTip(btn) {
        if (!btn || !btn.isConnected) {
            this.hideUpgradeTip();
            return;
        }
        const source = btn.querySelector('.hs-upg-tip');
        if (!source) {
            this.hideUpgradeTip();
            return;
        }
        // With the bottom bar there, the hovered node is shown in it instead of a floating tip.
        if (this.showUpgradeInDock(btn)) return;
        const host = this.ensureUpgradeTipHost();
        this._upgTipBtn = btn;
        host.innerHTML = source.innerHTML;
        host.hidden = false;
        host.classList.add('visible');
        host.classList.remove('below');
        if (this._upgTipRaf) cancelAnimationFrame(this._upgTipRaf);
        this._upgTipRaf = requestAnimationFrame(() => {
            this._upgTipRaf = 0;
            if (this._upgTipBtn !== btn || !btn.isConnected) return;
            this.positionUpgradeTip(btn, host);
        });
    },

    positionUpgradeTip(btn, host) {
        if (!btn || !host || !btn.isConnected) {
            this.hideUpgradeTip();
            return;
        }
        const r = btn.getBoundingClientRect();
        if (r.width <= 0 && r.height <= 0) {
            this.hideUpgradeTip();
            return;
        }
        // Visual px throughout; converted to CSS px on write. <body> carries the stage
        // transform (scale), so a fixed child lives in body space, not the viewport.
        const body = document.body;
        const br = body.getBoundingClientRect();
        const bs = (br.width / (body.offsetWidth || br.width)) || 1;
        const hz = window.vfEffectiveZoom ? window.vfEffectiveZoom(host) : 1;
        const tw = host.offsetWidth * hz * bs;
        const th = host.offsetHeight * hz * bs;
        let left = r.left + (r.width / 2) - (tw / 2);
        let top = r.top - th - 12;
        host.classList.remove('below');
        if (top < br.top + 8) {
            top = r.bottom + 12;
            host.classList.add('below');
        }
        left = Math.max(br.left + 8, Math.min(left, br.right - tw - 8));
        if (top + th > br.bottom - 8 && !host.classList.contains('below')) {
            top = Math.max(br.top + 8, br.bottom - th - 8);
        }
        const toCss = (v) => (window.vfToCssPx ? window.vfToCssPx(host, v) : v) / bs;
        host.style.left = Math.round(toCss(left - br.left)) + 'px';
        host.style.top = Math.round(toCss(top - br.top)) + 'px';
    },

    /** Fill the bottom bar with a node; false when there is no bar. */
    showUpgradeInDock(btn) {
        const dock = this.overlay && this.overlay.querySelector('.hs-upg-dock');
        const node = dock && economyConfig.getStationUpgradeNode(btn.getAttribute('data-upgrade-node'));
        if (!node) return false;
        const profile = this.getProfile();
        const level = profileManager.getStationUpgradeLevel(node.id, profile);
        const maxed = level >= node.maxLevel;
        const check = profileManager.canUnlockStationUpgrade(node.id, profile);
        const locked = !maxed && check.reason === 'LOCKED';
        const cost = !maxed ? economyConfig.getStationUpgradeCost(node.id, level + 1) : null;
        this._upgTipBtn = btn;
        dock.style.setProperty('--upg-branch', btn.style.getPropertyValue('--upg-branch'));
        // The tree carries its flavoured names on the buttons' own tips.
        const own = btn.querySelector('.hs-upg-tip-title');
        dock.innerHTML = this.buildUpgradeTooltip(node, level, maxed, locked, check, cost, false, true)
            .replace('hs-upg-tip', 'hs-upg-dock-body').replace(' role="tooltip"', '');
        if (own) dock.querySelector('.hs-upg-tip-title').firstChild.nodeValue = own.textContent;   // keep the level steps beside it
        return true;
    },

    hideUpgradeTip() {
        this._upgTipBtn = null;
        if (this._upgTipRaf) {
            cancelAnimationFrame(this._upgTipRaf);
            this._upgTipRaf = 0;
        }
        if (!this._upgTipHost) return;
        this._upgTipHost.classList.remove('visible', 'below');
        this._upgTipHost.hidden = true;
        this._upgTipHost.innerHTML = '';
        this._upgTipHost.style.left = '';
        this._upgTipHost.style.top = '';
    },
});
