"use strict";

// GameControlSystem methods, split from game-control-system.js.
extendClass(GameControlSystem, {
    showVictoryOverlay() {
        // Hide start screen to prevent input conflicts
        if (typeof startScreenManager !== 'undefined') {
            startScreenManager.hide();
        }

        // Hide side HUD clusters
        const leftCluster = document.getElementById('gameLeftCluster');
        if (leftCluster) {
            leftCluster.style.display = 'none';
        }

        const rightCluster = document.getElementById('gameRightCluster');
        if (rightCluster) {
            rightCluster.style.display = 'none';
        }

        // Create / refresh victory overlay layout
        let victoryOverlay = document.getElementById('victoryOverlay');
        // Template: next + shop + leave; ambush/boss hide leave after paint.
        if (typeof uiManager !== 'undefined') {
            uiManager.victoryMenuItems = ['nextLevel', 'shop', 'levelSelection'];
        }
        const existingBtns = victoryOverlay
            ? victoryOverlay.querySelectorAll('.victory-button').length
            : 0;
        // Rebuild when missing, stale HTML lacks the shop button, or panels still
        // use the old flex:1/width:0 stretch (empty freiräume beside the grids).
        const stalePanels = !!(victoryOverlay
            && victoryOverlay.querySelector('.victory-panels[style*="width:100%"], #victoryLoot[style*="width:0"], #victoryLoadout[style*="width:0"]'));
        const needsBuild = !victoryOverlay
            || !document.getElementById('victoryLootList')
            || !document.getElementById('victoryLootCredits')
            || !document.getElementById('victoryLootSellValue')
            || !document.getElementById('victoryLoadoutList')
            || existingBtns !== 3
            || !victoryOverlay.querySelector('.victory-button[data-action="nextLevel"]')
            || !victoryOverlay.querySelector('.victory-button[data-action="shop"]')
            || stalePanels;
        if (!victoryOverlay) {
            victoryOverlay = document.createElement('div');
            victoryOverlay.id = 'victoryOverlay';
            victoryOverlay.className = 'victory-screen';
            document.body.appendChild(victoryOverlay);
        }
        if (needsBuild) {
            victoryOverlay.innerHTML = `
                <div class="victory-content">
                    <div class="victory-header">
                        <h1 class="victory-title">VICTORY!</h1>
                        <p class="victory-subtitle">Mission Accomplished</p>
                    </div>

                    <div class="victory-stats">
                        <div class="stat-item" title="Score">
                            <span class="stat-icon" data-icon="navTrophy" aria-label="Score"></span>
                            <span class="stat-value" id="victoryScore">0</span>
                        </div>
                        <div class="stat-item" title="Time">
                            <span class="stat-icon" data-icon="navClock" aria-label="Time"></span>
                            <span class="stat-value" id="victoryTime">00:00</span>
                        </div>
                        <div class="stat-item" title="Enemies">
                            <span class="stat-icon" data-icon="navSkull" aria-label="Enemies"></span>
                            <span class="stat-value" id="victoryEnemies">0</span>
                        </div>
                    </div>

                    <div class="victory-body">
                        <div class="victory-panels">
                            <div class="victory-loot" id="victoryLoot">
                                <div class="victory-loot-title">
                                    <span>FOUND ITEMS</span>
                                    <span class="victory-loot-credits" id="victoryLootCredits"></span>
                                </div>
                                <div class="victory-loot-row-wrap">
                                    <div class="victory-loot-sell" id="victoryLootSell" data-ui-tip="LEFT BEHIND → SOLD FOR THIS">
                                        <span class="victory-loot-sell-label">SELL</span>
                                        <span class="victory-loot-sell-value" id="victoryLootSellValue">0c</span>
                                    </div>
                                    <div class="victory-loot-list" id="victoryLootList"></div>
                                </div>
                            </div>

                            <div class="victory-loadout" id="victoryLoadout">
                                <div class="victory-loot-title"><span>INVENTORY</span></div>
                                <div class="victory-loadout-list" id="victoryLoadoutList"></div>
                            </div>
                        </div>

                        <div class="victory-buttons">
                            <button type="button" class="victory-button" data-index="0" data-action="nextLevel" id="victoryNextButton" tabindex="-1">
                                <span class="button-icon" data-icon="menuStart"></span>
                                <span class="button-text">NEXT STAGE</span>
                            </button>
                            <button type="button" class="victory-button" data-index="1" data-action="shop" id="victoryShopButton" tabindex="-1">
                                <span class="button-icon" data-icon="hsShop"></span>
                                <span class="button-text">SHOP</span>
                            </button>
                            <button type="button" class="victory-button" data-index="2" data-action="levelSelection" tabindex="-1">
                                <span class="button-icon" data-icon="menuPlanets"></span>
                                <span class="button-text">Leave Planet</span>
                            </button>
                        </div>
                    </div>

                    <div class="victory-instructions">
                        <p>ARROW KEYS: Navigate | ENTER: Select</p>
                    </div>
                </div>
            `;
            victoryOverlay.dataset.bound = '';
        }
        victoryOverlay.classList.remove('hidden');
        if (typeof uiManager !== 'undefined') uiManager.armEndScreenLock(victoryOverlay);
        // Retrigger panel entrance (CSS animation) on every show.
        const panel = victoryOverlay.querySelector('.victory-content');
        if (panel) {
            panel.style.animation = 'none';
            void panel.offsetWidth;
            panel.style.animation = '';
        }
        this.applyVictoryFactionFlavor(victoryOverlay);
        this.applyVictoryPixelIcons(victoryOverlay);

        if (!victoryOverlay.dataset.bound) {
            this.bindVictoryButtons(victoryOverlay);
            victoryOverlay.dataset.bound = '1';
        }
        // Kill the browser right-click menu anywhere on the victory screen.
        // Capture on the overlay AND document while visible — empty grid cells /
        // planet chrome were still leaking the native menu before.
        // Right-click on FOUND loot must take→ship here: document capture runs
        // before any cell handler, and stopPropagation would otherwise eat it.
        if (victoryOverlay.dataset.ctxBound !== '4') {
            victoryOverlay.dataset.ctxBound = '4';
            const self = this;
            const blockCtx = (event) => {
                const ov = document.getElementById('victoryOverlay');
                if (!ov || ov.classList.contains('hidden')) return;
                // The shop on top of this screen has its own right-click (equip, pack slots).
                if (event.target && event.target.closest && event.target.closest('#vf-in-stage-shop')) { event.preventDefault(); return; }
                event.preventDefault();
                event.stopPropagation();
                const btn = event.target && event.target.closest
                    ? event.target.closest('.victory-loot-cell[data-cargo-key]')
                    : null;
                if (!btn || !btn.closest('#victoryLootList')) return;
                const key = btn.dataset.cargoKey;
                if (!key) return;
                // Debounce: pointerdown(button 2) + contextmenu both fire on one right-click.
                const now = Date.now();
                if (self._victoryLootTakeKey === key && (now - (self._victoryLootTakeAt || 0)) < 450) return;
                self._victoryLootTakeKey = key;
                self._victoryLootTakeAt = now;
                // Parts → ship bag; blueprints → station schematics.
                self.takeVictoryCargoItem(key, btn.dataset.cargoBlueprint === '1');
            };
            victoryOverlay.addEventListener('contextmenu', blockCtx, true);
            document.addEventListener('contextmenu', blockCtx, true);
            // Right-click take on FOUND loot only (ship-grid equip keeps its own pointerdown).
            const takeLootPointer = (event) => {
                if (event.button !== 2) return;
                const ov = document.getElementById('victoryOverlay');
                if (!ov || ov.classList.contains('hidden')) return;
                const btn = event.target && event.target.closest
                    ? event.target.closest('.victory-loot-cell[data-cargo-key]')
                    : null;
                if (!btn || !btn.closest('#victoryLootList')) return;
                blockCtx(event);
            };
            victoryOverlay.addEventListener('pointerdown', takeLootPointer, true);
            document.addEventListener('pointerdown', takeLootPointer, true);
        }
        this.bindVictoryLootList(victoryOverlay);

        this.updateVictoryNextButton();
        this.cancelVictoryAutoReturn();

        if (typeof uiManager !== 'undefined') {
            uiManager.victoryMenuIndex = 0;
            uiManager.updateVictoryMenuDisplay();
        }

        // DevMode / cheat: guarantee one random salvage part in FOUND ITEMS for take→ship tests.
        if (this.seedDevVictoryFoundItem) this.seedDevVictoryFoundItem({ onlyIfEmpty: true });

        this._victoryCell = null; this._victoryNoGrow = false; // fresh screen: fit the slot size again
        this.updateVictoryStats();
        if (this.applyOutcomeStepper) this.applyOutcomeStepper(victoryOverlay.querySelector('.victory-header'), 'won');

        if (typeof VFBgMouseParallax !== 'undefined' && VFBgMouseParallax.refresh) {
            VFBgMouseParallax.refresh();
        }
        this.persistEndScreen('victory', { endLoot: this.lastVictoryLoot || null });
    },

    /** Faction-specific victory wording; the look comes from html[data-faction]. */
    applyVictoryFactionFlavor(overlay) {
        const faction = String(document.documentElement.dataset.faction || 'terran').toLowerCase();
        const lines = {
            terran: ['VICTORY!', 'Mission Accomplished'],
            kronax: ['CONQUEST!', 'The blade prevails'],
            voidborn: ['ASCENSION', 'The void has fed'],
            pirate: ['PLUNDERED!', 'Loot secured, crew alive'],
            machine: ['OBJECTIVE COMPLETE', 'Efficiency: optimal']
        };
        const pick = lines[faction] || lines.terran;
        const title = overlay.querySelector('.victory-title');
        const sub = overlay.querySelector('.victory-subtitle');
        if (title) title.textContent = pick[0];
        if (sub) sub.textContent = pick[1];
        overlay.dataset.faction = faction;
    },

    victoryResourceIconKey(id) {
        if (String(id || '').indexOf('blueprint:') === 0) return 'hsBlueprint';
        if (String(id || '').indexOf('part:') === 0) {
            const rest = String(id).slice(5);
            const sep = rest.indexOf(':');
            if (sep !== -1 && typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.resolveModuleIcon) {
                const key = shipLoadoutManager.resolveModuleIcon({
                    kind: rest.slice(0, sep),
                    id: rest.slice(sep + 1)
                });
                if (key) return key;
            }
            return 'hsCraft';
        }
        if (typeof economyConfig !== 'undefined' && economyConfig.getResourceIconKey) {
            return economyConfig.getResourceIconKey(id);
        }
        const map = {
            scrap: 'resScrap',
            ore: 'resOre',
            crystal: 'resCrystal',
            voltex: 'resVoltex'
        };
        return map[id] || 'resScrap';
    },

    victoryLootTint(id) {
        const raw = String(id || '');
        if (raw.indexOf('blueprint:') === 0) return '#ffd24a';
        if (raw.indexOf('part:') === 0) {
            const rest = raw.slice(5);
            const sep = rest.indexOf(':');
            const kind = sep !== -1 ? rest.slice(0, sep) : 'weapon';
            if (typeof iconRenderer !== 'undefined' && iconRenderer.getModuleKindColor) {
                return iconRenderer.getModuleKindColor(kind) || '#c08cff';
            }
            return '#c08cff';
        }
        if (typeof economyConfig !== 'undefined' && economyConfig.getResourceColor) {
            return economyConfig.getResourceColor(id);
        }
        return undefined;
    },

    /** Shop-class band helpers for found-item tooltips (ranges until loot reveals the roll). */
    _lootFmtNum(n) {
        const v = Math.round(Number(n) * 10) / 10;
        if (!Number.isFinite(v)) return String(n);
        return (Math.abs(v - Math.round(v)) < 0.05) ? String(Math.round(v)) : String(v);
    },

    _lootFmtSignedRange(a, b) {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        const s = (n) => (n > 0 ? '+' : '') + this._lootFmtNum(n);
        if (this._lootFmtNum(lo) === this._lootFmtNum(hi)) return s(lo);
        return s(lo) + '…' + s(hi);
    },

    _lootFmtUnsignedRange(a, b) {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        const s = (n) => this._lootFmtNum(n);
        if (s(lo) === s(hi)) return s(lo);
        return s(lo) + '…' + s(hi);
    },

    /** Expand a hangar tip line into a class-band range while the part is still found loot. */
    expandVictoryStatLineToRange(line, kind, classDef) {
        const text = String(line || '');
        const def = classDef || {};
        const pot = def.potency || [1, 1];
        const weapon = text.match(/^DMG (\S+) · SPD (\S+)(?: · (\S+))?(?: · AMMO (\S+))?$/);
        if (weapon && kind === 'weapon') {
            const dmg = Number(weapon[1]);
            const spd = Number(weapon[2]);
            const dmgBand = def.dmg || [1, 1];
            const spdBand = def.spd || [1, 1];
            const cdBand = def.cd || [1, 1];
            let out = 'DMG ' + this._lootFmtUnsignedRange(dmg * dmgBand[0], dmg * dmgBand[1])
                + ' · SPD ' + this._lootFmtUnsignedRange(spd * spdBand[0], spd * spdBand[1]);
            if (weapon[3] && /\/S$/i.test(weapon[3])) {
                const rate = Number(String(weapon[3]).replace(/\/S$/i, ''));
                if (Number.isFinite(rate)) {
                    // Higher cdMul → slower fire: invert band for displayed rate.
                    const rLo = rate / (cdBand[1] || 1);
                    const rHi = rate / (cdBand[0] || 1);
                    out += ' · ' + this._lootFmtUnsignedRange(rLo, rHi) + '/S';
                } else {
                    out += ' · ' + weapon[3];
                }
            } else if (weapon[3]) {
                out += ' · ' + weapon[3];
            }
            if (weapon[4]) out += ' · AMMO ' + weapon[4];
            return out;
        }
        const deltaParts = text.split(' · ');
        const mapped = deltaParts.map((part) => {
            const m = part.match(/^([+-]\d+(?:\.\d+)?) (SPEED|DAMAGE|ARMOR|FIRE RATE)$/);
            if (!m) {
                const sh = part.match(/^(SHIELD|REGEN|DMG REDUCTION|REFLECT|MAX ENERGY)\s+([+]?\d+(?:\.\d+)?(?:\/s)?)$/i);
                if (sh) {
                    const raw = String(sh[2]);
                    const suffix = raw.indexOf('/s') !== -1 ? '/s' : '';
                    const n = Number(raw.replace('/s', ''));
                    if (!Number.isFinite(n)) return part;
                    return sh[1].toUpperCase() + ' '
                        + this._lootFmtSignedRange(n * pot[0], n * pot[1]) + suffix;
                }
                return part;
            }
            const n = Number(m[1]);
            return this._lootFmtSignedRange(n * pot[0], n * pot[1]) + ' ' + m[2];
        });
        if (mapped.join(' · ') !== text) return mapped.join(' · ');
        return text;
    },

    /** Found-item tip: real part identity + CLASS RANGE bands (final roll on loot). */
    victoryFoundTipLines(kind, id, isBlueprint) {
        const fullTip = (typeof homeStationUI !== 'undefined' && homeStationUI.hangarModuleTip)
            ? String(homeStationUI.hangarModuleTip(kind, id) || '')
            : String(id || 'ITEM').toUpperCase();
        const tipLines = fullTip.split('\n').filter((l, i, arr) => i === 0 || l);
        const name = tipLines[0] + (isBlueprint ? ' (BP)' : '');
        if (isBlueprint) {
            return { name: name, lines: tipLines.slice(1).length ? tipLines.slice(1) : tipLines };
        }
        const classKey = (typeof profileManager !== 'undefined' && profileManager.salvageShopClassKey)
            ? profileManager.salvageShopClassKey(kind, id)
            : (kind === 'weapon' ? 'sustained' : (kind === 'defense' ? 'defense' : (kind === 'energy' ? 'energy' : 'ability')));
        const bcm = typeof balanceConfigManager !== 'undefined' ? balanceConfigManager : null;
        const def = (bcm && bcm.SHOP_ITEM_CLASSES && bcm.SHOP_ITEM_CLASSES[classKey]) || {};
        const classLabel = def.label || String(classKey).toUpperCase();
        const rangeLine = (bcm && bcm.shopClassRangeLine) ? bcm.shopClassRangeLine(classKey) : '';
        const lines = ['CLASS · ' + classLabel];
        if (rangeLine) lines.push(rangeLine);
        tipLines.slice(1).forEach((line) => {
            if (!line) return;
            lines.push(this.expandVictoryStatLineToRange(line, kind, def));
        });
        if (typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.partSizeLabel) {
            lines.push('SIZE ' + shipLoadoutManager.partSizeLabel(kind, id));
        }
        return { name: name, lines: lines };
    },

    /**
     * DevMode/cheat helper: inject one random salvageable part into profile.cargo.parts so
     * FOUND ITEMS is never empty while testing take→ship. `onlyIfEmpty` skips when cargo
     * already has a part; otherwise always adds one more.
     */
    seedDevVictoryFoundItem(opts) {
        opts = opts || {};
        const devOn = typeof startScreenManager !== 'undefined' && !!startScreenManager.devMode;
        const cheatOn = typeof cheatSystem !== 'undefined' && cheatSystem.cheats
            && (cheatSystem.cheats.godMode || cheatSystem.cheats.instantKill || cheatSystem.cheatMenuVisible);
        // Allow explicit cheat-menu spawn even if DevMode is off.
        if (!opts.force && !devOn && !cheatOn) return false;
        if (typeof profileManager === 'undefined' || !profileManager.addCargoPart) return false;
        const profile = profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
        if (!profile) return false;
        if (profileManager.ensureEconomyDefaults) profileManager.ensureEconomyDefaults(profile);
        const parts = (profile.cargo && profile.cargo.parts) || {};
        const hasPart = Object.keys(parts).some((k) => (parts[k] || 0) > 0);
        if (opts.onlyIfEmpty && hasPart) return false;
        let pool = [];
        if (profileManager.getEnemySalvagePool) {
            pool = profileManager.getEnemySalvagePool(null) || [];
        }
        if (!pool.length && profileManager.getBlueprintPool) {
            pool = (profileManager.getBlueprintPool() || []).map((key) => {
                const bp = profileManager.parseBlueprintKey(key);
                return bp ? { kind: bp.kind, id: bp.id, key: bp.key } : null;
            }).filter(Boolean);
        }
        if (!pool.length) return false;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        if (!pick || !pick.kind || !pick.id) return false;
        const n = profileManager.addCargoPart(pick.kind, pick.id, 1);
        return n > 0;
    },

    /** Found items as the same square-slot grid used for the ship bag (hs-storage-grid): one
     *  cell per pending cargo part/blueprint, read LIVE off profile.cargo (not a frozen
     *  snapshot) since selling/taking changes it while this screen stays open. Right-click
     *  (and left-click) moves a part onto the SHIP inventory; drag onto SHIP also files it.
     *  Blueprints can't board the ship — leftover cargo is sold when the screen closes
     *  (clearPendingCargo in hideVictoryOverlay). Plain resources aren't shown: those
     *  auto-bank straight to the station wallet at victory
     *  (teleportCargoResourcesToStation), no decision needed. */
    renderVictoryLootHtml() {
        if (typeof profileManager === 'undefined') return '';
        const profile = profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
        // Fixed 6x4 slots at the exact same px size as the SHIP grid (homeStationUI.STORAGE_CELL_PX)
        // — no stretching, no adding rows/cols to fill the panel, so the two grids always read
        // as one consistent slot size no matter how tall/wide the surrounding panel ends up.
        const cs = this.victoryCellPx();
        const gap = (typeof homeStationUI !== 'undefined' && homeStationUI.STORAGE_GAP_PX) || 2;
        const cols = 6;
        const rows = 4;
        const fillSlots = cols * rows;
        const gridStyle = `--cs:${cs}px;--hs-gap:${gap}px;` +
            `grid-template-columns:repeat(${cols},${cs}px);grid-template-rows:repeat(${rows},${cs}px);`;
        const emptyGrid = (label) => {
            const placeholders = Array.from({ length: fillSlots })
                .map(() => '<span class="hs-storage-cell hs-storage-cell-empty"></span>')
                .join('');
            return `<div class="hs-storage-grid victory-loot-grid" style="${gridStyle}">` +
                placeholders +
                `</div>` +
                (label ? `<div class="victory-loot-empty">${label}</div>` : '');
        };
        if (!profile) return emptyGrid();
        const cargoParts = profile.cargo && profile.cargo.parts ? profile.cargo.parts : {};
        const cargoBps = profile.cargo && profile.cargo.blueprints ? profile.cargo.blueprints : {};
        // Parts never stack visually (one cell per found unit, same rule as the home-station
        // bag); blueprints stay one stacked cell with a ×N badge, matching render-parts-list.js.
        const entries = [];
        Object.keys(cargoParts).forEach((key) => {
            const n = Math.max(0, Math.round(Number(cargoParts[key]) || 0));
            for (let i = 0; i < n; i++) entries.push({ key: key, amount: n, unitAmount: 1, isBlueprint: false });
        });
        Object.keys(cargoBps).forEach((key) => {
            if ((cargoBps[key] || 0) > 0) entries.push({ key: key, amount: cargoBps[key], unitAmount: cargoBps[key], isBlueprint: true });
        });
        if (!entries.length) {
            return emptyGrid();
        }
        // Same S/M/L footprints + physicalItem shell as ship/station bags (not a flat 1×1 icon).
        const cellSpecs = entries.map((e) => {
            const id = 'part:' + e.key;
            const tint = this.victoryLootTint(id);
            const parsed = (typeof profileManager !== 'undefined' && profileManager.parseBlueprintKey)
                ? profileManager.parseBlueprintKey(e.key) : null;
            const tipBuilt = (parsed && this.victoryFoundTipLines)
                ? this.victoryFoundTipLines(parsed.kind, parsed.id, e.isBlueprint)
                : { name: 'UNKNOWN ITEM', lines: ['UNKNOWN ITEM'] };
            const tipLines = tipBuilt.lines;
            const name = tipBuilt.name;
            const color = tint || '#ccc';
            const span = (parsed && typeof homeStationUI !== 'undefined' && homeStationUI.shopPartSpan)
                ? homeStationUI.shopPartSpan(parsed.kind, parsed.id)
                : [1, 1];
            const boxW = span[0] * cs - 6;
            const boxH = span[1] * cs - 6;
            let body = '';
            if (parsed && typeof physicalItem !== 'undefined' && physicalItem.wrap) {
                body = physicalItem.wrap(parsed.kind, parsed.id, boxW, boxH, color, '', { plain: true });
            } else if (parsed && typeof homeStationUI !== 'undefined' && homeStationUI.moduleIconHtml) {
                body = homeStationUI.moduleIconHtml(parsed.kind, parsed.id, Math.min(boxW, boxH) - 8, 'victory-loot-pixel', false, tint);
            } else if (typeof iconRenderer !== 'undefined') {
                body = iconRenderer.imgHtml(this.victoryResourceIconKey(id), Math.min(boxW, boxH) - 8, 'victory-loot-pixel', tint);
            }
            const sellValue = (profileManager.getCargoPartSellValue ? profileManager.getCargoPartSellValue(e.key) : 0) * e.amount;
            const sellable = sellValue > 0 ? ' is-sellable' : '';
            const draggable = (!e.isBlueprint && parsed) ? ' is-draggable' : '';
            const qtyHtml = e.unitAmount > 1 ? `<span class="hs-storage-cell-qty">×${e.unitAmount}</span>` : '';
            const actionLine = (e.isBlueprint
                ? `${e.unitAmount > 1 ? '×' + e.unitAmount + '\n' : ''}RIGHT-CLICK · KEEP TO STATION\nLEFT BEHIND → SOLD · ${sellValue}c`
                : (parsed ? `RIGHT-CLICK · MOVE TO SHIP\nLEFT BEHIND → SOLD`
                    : `LEFT BEHIND → SOLD · ${sellValue}c`));
            const tip = tipLines.concat(actionLine.split('\n')).join('\n');
            // Blueprints are clickable too (keep→station); parts stay grab-draggable.
            const keepable = e.isBlueprint ? ' is-draggable is-blueprint-keep' : '';
            const html = `<button type="button" class="hs-storage-cell victory-loot-cell${e.isBlueprint ? ' is-blueprint' : ''}${sellable}${draggable}${keepable}" ` +
                `data-cargo-key="${e.key}" data-cargo-blueprint="${e.isBlueprint ? '1' : '0'}" ` +
                `${parsed ? `data-part-kind="${parsed.kind}" data-part-id="${parsed.id}" ` : ''}` +
                `style="__SPAN__--pk-c:${color}" ` +
                `data-ui-tip-compact data-ui-tip-head="${name.replace(/"/g, '&quot;')}" data-ui-tip="${tip.replace(/"/g, '&quot;')}" ` +
                `aria-label="${name}">` +
                body +
                qtyHtml +
                `</button>`;
            return { html: html, span: span };
        });
        if (typeof homeStationUI !== 'undefined' && homeStationUI.packShopStockGrid) {
            return homeStationUI.packShopStockGrid(cellSpecs, cols, rows, cs, gap, 'victory-loot-grid');
        }
        const used = cellSpecs.reduce((n, c) => n + c.span[0] * c.span[1], 0);
        const totalRows = Math.max(rows, Math.ceil(Math.max(used, 1) / cols));
        const padCount = Math.max(0, cols * totalRows - used);
        const cells = cellSpecs.map((c) => {
            const [w, h] = c.span;
            return c.html.replace('__SPAN__', `grid-column: span ${w}; grid-row: span ${h};`);
        }).join('');
        const padding = Array.from({ length: padCount })
            .map(() => '<span class="hs-storage-cell hs-storage-cell-empty"></span>')
            .join('');
        const filledGridStyle = `--cs:${cs}px;--hs-gap:${gap}px;` +
            `grid-auto-flow:row dense;` +
            `grid-template-columns:repeat(${cols},${cs}px);grid-template-rows:repeat(${totalRows},${cs}px);` +
            `width:calc(${cols}*${cs}px + ${cols - 1}*${gap}px);` +
            `height:calc(${totalRows}*${cs}px + ${totalRows - 1}*${gap}px);`;
        return `<div class="hs-storage-grid victory-loot-grid" data-inv-cols="${cols}" data-inv-rows="${totalRows}" style="${filledGridStyle}">` +
            cells + padding +
            `</div>`;
    },

    /** Sells pending cargo and refreshes the panel. Parts: one cell = one unit.
     *  Blueprints stay stacked — one cell sells the whole ×N. */
    sellVictoryCargoItem(key, isBlueprint) {
        if (typeof profileManager === 'undefined' || !profileManager.sellCargoPart) return;
        this.cancelVictoryAutoReturn();
        const amount = isBlueprint ? null : 1;
        const res = profileManager.sellCargoPart(key, isBlueprint, amount);
        if (!res || !res.ok) {
            if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
                levelInfoManager.showLootNotice(res && res.reason ? res.reason : 'SELL FAILED');
            }
            return;
        }
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            levelInfoManager.showLootNotice('SOLD +' + (res.credits || 0) + 'c');
        }
        this.updateVictoryStats();
    },

    /** Keep a found item: parts → ship bag, blueprints → station schematics. */
    takeVictoryCargoItem(key, asBlueprint, tile) {
        if (typeof profileManager === 'undefined') return;
        this.cancelVictoryAutoReturn();
        let res = null;
        if (asBlueprint) {
            if (!profileManager.takeCargoBlueprintToStation) return;
            // Blueprint cells are stacked (×N) — take the whole stack.
            res = profileManager.takeCargoBlueprintToStation(key, null);
        } else {
            if (!profileManager.takeCargoPartToShip) return;
            const shipId = profileManager.getActiveShipId ? profileManager.getActiveShipId() : null;
            if (!shipId) {
                if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
                    levelInfoManager.showLootNotice('NO ACTIVE SHIP');
                }
                return;
            }
            // One cell = one unit (grid renders each found part separately).
            res = profileManager.takeCargoPartToShip(shipId, key, 1);
            // Dropped on a free ship tile: pin the new copy exactly there (what the preview showed).
            if (res && res.ok && tile && profileManager.setStoragePos && res.rolls && res.rolls[0]) {
                const bp = profileManager.parseBlueprintKey ? profileManager.parseBlueprintKey(key) : null;
                const bucket = bp ? { weapon: 'weapons', defense: 'defenses', ability: 'abilities', energy: 'energy' }[bp.kind] : '';
                const prof = profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
                if (bucket && prof) {
                    profileManager.setStoragePos(prof, 'ship', shipId, bucket + ':' + bp.id + '#' + res.rolls[0].unit, tile.col, tile.row);
                    profileManager.save();
                }
            }
        }
        if (!res || !res.ok) {
            if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
                levelInfoManager.showLootNotice(res && res.reason ? res.reason : 'LOOT FAILED');
            }
            return;
        }
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            let notice = asBlueprint ? 'STORED AT STATION' : 'STORED ON SHIP';
            const roll = res.rolls && res.rolls[0];
            if (!asBlueprint && roll && roll.classKey) {
                notice = 'STORED · ' + String(roll.classKey).toUpperCase() + ' ROLL';
            }
            levelInfoManager.showLootNotice(notice);
        }
        this.updateVictoryStats();
    },

    /** Slot size for the victory grids: the fitted size (see fitVictoryGrids) or the hangar default. */
    victoryCellPx() {
        const base = (typeof homeStationUI !== 'undefined' && homeStationUI.STORAGE_CELL_PX) || 56;
        return this._victoryCell || base;
    },

    /**
     * Sizes the loot / ship / station slots to the screen: as large as the width (16 columns side by side) and the free
     * height (5 rows) allow — smaller than the hangar size when the screen would otherwise overflow and cut the buttons.
     * Re-renders the grids at the new size (at most twice).
     */
    fitVictoryGrids(pass) {
        const n = pass || 0;
        const run = () => {
            const content = document.querySelector('#victoryOverlay .victory-content');
            const planet = content && content.querySelector('.outcome-progress');
            if (!content || !planet || !content.clientWidth || !planet.offsetHeight) return;
            const cur = this.victoryCellPx();
            const panels = content.querySelector('.victory-panels');
            // Nothing may scroll: any overflow (sideways in the panel row, or the screen cutting off the buttons) shrinks the slots.
            const rc = content.getBoundingClientRect();
            const rp = panels ? panels.getBoundingClientRect() : null;
            const bodyEl = content.querySelector('.victory-body');
            const rb = bodyEl ? bodyEl.getBoundingClientRect() : null;
            const reach = (el) => { const r = el.getBoundingClientRect(); return [r.right, r.bottom]; };
            const wide = panels ? Array.from(panels.children).some((el) => reach(el)[0] > rc.right - 8) : false;
            const overflows = wide || (rb && rb.bottom > rc.bottom - 2)
                || (panels && (panels.scrollWidth > panels.clientWidth + 1 || panels.scrollHeight > panels.clientHeight + 1))
                || content.scrollHeight > content.clientHeight + 1 || content.scrollWidth > content.clientWidth + 1;
            let next;
            if (overflows) {
                this._victoryNoGrow = true;
                next = Math.max(40, cur - 6);
            } else if (this._victoryNoGrow) {
                return;
            } else {
                // Growth in steps until the screen is full (an overflow shrinks it back): limited by the measured panel width
                // (loot 6 + ship / station stacked 6 = 12 slot columns).
                const kids = panels ? Array.from(panels.children) : [];
                const natural = kids.reduce((n, el) => n + el.offsetWidth, 0) + 16 * Math.max(0, kids.length - 1);
                const chrome = kids.length ? natural - 12 * cur : 290;
                const csW = (content.clientWidth - 70 - chrome) / 12;
                next = Math.floor(Math.min(csW, cur + 8, 76));
                if (!Number.isFinite(next) || next - cur < 2) return;
            }
            if (n >= 14) return;
            this._victoryCell = next;
            const lootList = document.getElementById('victoryLootList');
            if (lootList) lootList.innerHTML = this.renderVictoryLootHtml();
            const loadoutList = document.getElementById('victoryLoadoutList');
            if (loadoutList && this.renderVictoryLoadoutHtml) loadoutList.innerHTML = this.renderVictoryLoadoutHtml();
            const ov = document.getElementById('victoryOverlay');
            if (ov && this.bindVictoryCargoDrag) this.bindVictoryCargoDrag(ov);
            if (ov && this.bindVictoryShipGridDrag) this.bindVictoryShipGridDrag(ov);
            this.fitVictoryGrids(n + 1);
        };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run); else run();
    },

    /** Ship bag (parts) + station bay (blueprints / filed parts) — kept loot must stay visible. */
    renderVictoryLoadoutHtml() {
        if (typeof profileManager === 'undefined' || typeof homeStationUI === 'undefined') return '';
        const prevCell = homeStationUI.STORAGE_CELL_PX;
        homeStationUI.STORAGE_CELL_PX = this.victoryCellPx();
        try { return this.renderVictoryLoadoutInner(); } finally { homeStationUI.STORAGE_CELL_PX = prevCell; }
    },

    renderVictoryLoadoutInner() {
        const profile = profileManager.getActiveProfile ? profileManager.getActiveProfile() : null;
        const shipId = profileManager.getActiveShipId ? profileManager.getActiveShipId() : null;
        if (!profile || !shipId) return '<div class="victory-loot-empty">NO SHIP</div>';
        // Same hull-slot frames as hangar bay (colored empty/filled part slots).
        const shipGrid = (homeStationUI.renderBayShipInventoryGrid
            ? homeStationUI.renderBayShipInventoryGrid(profile, shipId)
            : homeStationUI.renderShipStorage(profile, shipId, {
                tipAction: 'equip',
                growToFit: true
            })) || '';
        // Blueprints land in station inventory — show that bay so RIGHT-CLICK KEEP is visible.
        const stationGrid = (homeStationUI.renderStationStorage
            ? homeStationUI.renderStationStorage(profile, { compactSpans: false })
            : '') || '';
        return `<div class="victory-loadout-bags">` +
            `<div class="victory-loadout-col"><h3 class="victory-loadout-col-title">SHIP</h3>${shipGrid}</div>` +
            `<div class="victory-loadout-col"><h3 class="victory-loadout-col-title">STATION</h3>${stationGrid || '<div class="victory-loot-empty">EMPTY</div>'}</div>` +
            `</div>`;
    },

    victoryShipGridAt(x, y) {
        const el = document.elementFromPoint(x, y);
        return el && el.closest ? el.closest('#victoryLoadoutList .hs-storage-grid[data-storage-target="ship"]') : null;
    },

    /** Route the home-station storage drag engine at the victory screen's own SHIP grid for the
     *  span of exactly one drag gesture, so items already on the ship can be rearranged — same
     *  monkey-patch idea as js/ui/in-stage-shop/core.js, but patched and unpatched around each
     *  drag rather than left in place for the overlay's whole lifetime. Opening SHOP from the
     *  victory screen does not hide it (hideVictoryOverlay never runs), so a patch left "on"
     *  for the whole screen would still be active when the shop's OWN patch runs, has it save
     *  OUR wrapper as "the real original", and leave homeStationUI permanently pointed at the
     *  victory screen afterwards — which is exactly why rearranges stopped showing up anywhere
     *  else. Patching only around the drag itself means every other UI always sees the real,
     *  unpatched homeStationUI. */
    patchHomeStationForVictory() {
        if (this._hsVictoryPatched || typeof homeStationUI === 'undefined') return;
        this._hsVictoryPrevOverlay = homeStationUI.overlay;
        this._hsVictoryPrevCreate = typeof homeStationUI.createUI === 'function'
            ? homeStationUI.createUI.bind(homeStationUI)
            : null;
        const self = this;
        homeStationUI.overlay = document.getElementById('victoryOverlay');
        homeStationUI.createUI = function () {
            self.unpatchHomeStationForVictory();
            self.updateVictoryStats();
        };
        this._hsVictoryPatched = true;
    },

    unpatchHomeStationForVictory() {
        if (!this._hsVictoryPatched || typeof homeStationUI === 'undefined') return;
        homeStationUI.overlay = this._hsVictoryPrevOverlay;
        if (this._hsVictoryPrevCreate) homeStationUI.createUI = this._hsVictoryPrevCreate;
        this._hsVictoryPatched = false;
        this._hsVictoryPrevOverlay = null;
        this._hsVictoryPrevCreate = null;
    },

    /** Right-click a part in the victory SHIP bag: equip / unequip (same as station ship storage). */
    equipVictoryShipCell(cell) {
        if (!cell || typeof homeStationUI === 'undefined' || !homeStationUI._equipFromStorageCell) return;
        this.patchHomeStationForVictory();
        try {
            homeStationUI._equipFromStorageCell(cell);
        } catch (err) {
            this.unpatchHomeStationForVictory();
            this.updateVictoryStats();
        }
        // Successful equip calls createUI → our patch → updateVictoryStats + unpatch.
        // Failed equip does not — refresh + unpatch here.
        if (this._hsVictoryPatched) {
            this.unpatchHomeStationForVictory();
            this.updateVictoryStats();
        }
    },

    /** Slot pills work here like in the hangar. The patch is armed only for the one click. */
    bindVictoryCapsules(victoryOverlay) {
        if (victoryOverlay._victoryCapsules || !homeStationUI.bindCapsuleEvents) return;
        victoryOverlay._victoryCapsules = true;
        // Registered before the capsule handlers, so the victory re-render is in place when they run.
        victoryOverlay.addEventListener('click', (e) => {
            if (!e.target.closest || !e.target.closest('#victoryLoadoutList .is-ship-slot.is-empty')) return;
            this.patchHomeStationForVictory();
            setTimeout(() => this.unpatchHomeStationForVictory(), 0);
        }, true);
        this.patchHomeStationForVictory();
        try { homeStationUI.bindCapsuleEvents(); } finally { this.unpatchHomeStationForVictory(); }
    },

    foldVictorySlot(cell, ev) {
        if (!homeStationUI._capsuleFold) return;
        this.patchHomeStationForVictory();
        try {
            homeStationUI._capsuleFold({ type: 'contextmenu', target: cell, clientX: ev.clientX, clientY: ev.clientY,
                preventDefault() {}, stopPropagation() {} });
        } finally { this.unpatchHomeStationForVictory(); }
    },

    bindVictoryShipGridDrag(victoryOverlay) {
        if (!victoryOverlay || typeof homeStationUI === 'undefined') return;
        homeStationUI._supplyVictoryRefresh = () => this.updateVictoryStats();
        this.bindVictoryCapsules(victoryOverlay);
        victoryOverlay.querySelectorAll('#victoryLoadoutList .hs-storage-cell[data-drag-key]').forEach((cell) => {
            cell.setAttribute('draggable', 'false');
            cell.addEventListener('dragstart', (e) => e.preventDefault());
            cell.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                e.stopPropagation();
            });
            cell.addEventListener('pointerdown', (ev) => {
                // Right-click: equip / unequip while the part sits in ship inventory.
                if (ev.button === 2) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    if (cell.matches('.is-ship-slot.is-empty')) this.foldVictorySlot(cell, ev);
                    else this.equipVictoryShipCell(cell);
                    return;
                }
                if (ev.button !== 0) return;
                this.patchHomeStationForVictory();
                homeStationUI._storageDragStart(ev, cell);
                // Safety net: a plain click (no real drag past the threshold) never reaches a
                // drop, so createUI — where the patch normally lifts — never runs either.
                // These fire after the engine's own pointerup/cancel handlers (registered
                // first, during _storageDragStart above), so unpatching here never races a
                // drop that's still in flight.
                const releasePatch = () => {
                    document.removeEventListener('pointerup', releasePatch);
                    document.removeEventListener('pointercancel', releasePatch);
                    this.unpatchHomeStationForVictory();
                };
                document.addEventListener('pointerup', releasePatch);
                document.addEventListener('pointercancel', releasePatch);
            });
        });
    },

    /** Pointer-drag (not native HTML5 DnD — this app shell runs inside a scaled stage where
     *  dragover/drop don't fire reliably) from a found-items cargo cell onto the SHIP grid. */
    bindVictoryCargoDrag(victoryOverlay) {
        const list = victoryOverlay.querySelector('#victoryLootList');
        if (!list) return;
        list.querySelectorAll('.victory-loot-cell.is-draggable').forEach((cell) => {
            cell.addEventListener('pointerdown', (downEv) => {
                if (downEv.button !== 0) return;
                const startX = downEv.clientX;
                const startY = downEv.clientY;
                const THRESH = 6;
                let dragging = false;
                let ghost = null;
                let ghostO = null;
                let ghostK = 1;
                let heldW = 0;
                let heldH = 0;
                let zoom = 1;
                try {
                    if (cell.setPointerCapture) cell.setPointerCapture(downEv.pointerId);
                } catch (err) { /* ignore */ }
                const cleanup = () => {
                    document.removeEventListener('pointermove', onMove);
                    document.removeEventListener('pointerup', onUp);
                    document.removeEventListener('pointercancel', onCancel);
                    try {
                        if (cell.releasePointerCapture) cell.releasePointerCapture(downEv.pointerId);
                    } catch (err) { /* ignore */ }
                    cell.classList.remove('is-dragging');
                    victoryOverlay.querySelectorAll('.hs-storage-grid.is-drag-over')
                        .forEach((g) => g.classList.remove('is-drag-over'));
                    if (ghost) { ghost.remove(); ghost = null; }
                    if (preview) { preview.remove(); preview = null; }
                };
                let preview = null;
                let dropTile = null; // { grid, col, row, free } the item would land on in the SHIP grid
                const hs = () => (typeof homeStationUI !== 'undefined' ? homeStationUI : null);
                // Snap preview: the item's own casing sitting in the tile it would land on.
                const updatePreview = (ev) => {
                    const h = hs();
                    const grid = this.victoryShipGridAt(ev.clientX, ev.clientY);
                    const t = grid && h && h._storageGridTarget ? h._storageGridTarget(grid, cell, ev.clientX, ev.clientY) : null;
                    const m = t && h._storageGridMetrics ? h._storageGridMetrics(grid) : null;
                    dropTile = null;
                    if (!t || !m) { if (preview) preview.style.display = 'none'; ghost.classList.remove('is-faded'); return; }
                    const layout = h._readStorageLayout ? h._readStorageLayout(grid) : {};
                    const free = !Object.keys(layout).some((k) => {
                        const o = layout[k];
                        return t.col < o.col + o.w && o.col < t.col + t.w && t.row < o.row + o.h && o.row < t.row + t.h;
                    });
                    dropTile = { grid, col: t.col, row: t.row, free };
                    if (!preview) {
                        preview = document.createElement('div');
                        preview.className = 'hs-storage-cell hs-storage-drop-preview';
                        preview.style.cssText = 'position:fixed;margin:0;pointer-events:none;z-index:10049;box-sizing:border-box;';
                        const body = cell.querySelector('.hs-item-body');
                        if (body) preview.appendChild(body.cloneNode(true));
                        document.body.appendChild(preview);
                    }
                    const gcs = getComputedStyle(grid);
                    const cs = parseFloat(gcs.gridTemplateColumns) || parseFloat(gcs.getPropertyValue('--cs')) || h.STORAGE_CELL_PX || 56;
                    const gap = parseFloat(gcs.columnGap) || parseFloat(gcs.getPropertyValue('--hs-gap')) || h.STORAGE_GAP_PX || 2;
                    preview.style.width = (t.w * cs + (t.w - 1) * gap) * m.k / ghostK + 'px';
                    preview.style.height = (t.h * cs + (t.h - 1) * gap) * m.k / ghostK + 'px';
                    preview.style.left = ((m.originX + (t.col - 1) * m.step - ghostO.left) / ghostK) + 'px';
                    preview.style.top = ((m.originY + (t.row - 1) * m.step - ghostO.top) / ghostK) + 'px';
                    preview.style.opacity = '1';
                    preview.style.display = 'block';
                    ghost.classList.add('is-faded');
                };
                const onMove = (ev) => {
                    if (!dragging) {
                        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < THRESH) return;
                        dragging = true;
                        // On-screen size of the tile; the ghost on <body> is outside the scaled stage.
                        const rest = cell.getBoundingClientRect();
                        cell.classList.add('is-dragging');
                        ghost = cell.cloneNode(true);
                        ghost.classList.remove('is-dragging');
                        ghost.classList.add('victory-drag-ghost');
                        ghost.style.cssText = 'position:fixed;pointer-events:none;z-index:10050;margin:0;transform-origin:0 0;';
                        ghost.style.width = cell.offsetWidth + 'px';
                        ghost.style.height = cell.offsetHeight + 'px';
                        ghost.style.left = '0px';
                        ghost.style.top = '0px';
                        document.body.appendChild(ghost);
                        // The app runs in a scaled/zoomed stage: one CSS px of a fixed element is not
                        // one viewport px. Measure the real ratio (same as the station drag ghost).
                        ghostO = ghost.getBoundingClientRect();
                        ghost.style.left = '100px';
                        ghostK = (ghost.getBoundingClientRect().left - ghostO.left) / 100 || 1;
                        zoom = rest.width / Math.max(1, cell.offsetWidth) / ghostK;
                        ghost.style.left = '0px';
                        heldW = cell.offsetWidth * zoom;
                        heldH = cell.offsetHeight * zoom;
                    }
                    ev.preventDefault();
                    ghost.style.transform = `translate3d(${(ev.clientX - ghostO.left) / ghostK - heldW / 2}px, ${(ev.clientY - ghostO.top) / ghostK - heldH / 2}px, 0) scale(${zoom})`;
                    const overShip = this.victoryShipGridAt(ev.clientX, ev.clientY);
                    victoryOverlay.querySelectorAll('#victoryLoadoutList .hs-storage-grid[data-storage-target="ship"]')
                        .forEach((g) => g.classList.toggle('is-drag-over', g === overShip));
                    updatePreview(ev);
                };
                const onUp = (ev) => {
                    const tile = dragging && dropTile && dropTile.free ? dropTile : null;
                    cleanup();
                    // setPointerCapture often eats the native click; always loot on release
                    // (drop on SHIP or plain click / drag-jitter — same take-to-ship action).
                    const suppressClick = (e) => { e.preventDefault(); e.stopPropagation(); };
                    cell.addEventListener('click', suppressClick, { capture: true, once: true });
                    setTimeout(() => cell.removeEventListener('click', suppressClick, true), 0);
                    const isBp = cell.dataset.cargoBlueprint === '1';
                    this.takeVictoryCargoItem(cell.dataset.cargoKey, isBp, tile);
                };
                const onCancel = () => cleanup();
                document.addEventListener('pointermove', onMove);
                document.addEventListener('pointerup', onUp);
                document.addEventListener('pointercancel', onCancel);
            });
        });
    },

    bindVictoryLootList(victoryOverlay) {
        // Right-click take is handled in showVictoryOverlay (document/overlay capture).
        // Left-click / drag-to-ship stays on bindVictoryCargoDrag after each stats refresh.
        if (!victoryOverlay || victoryOverlay.dataset.lootTakeBound === 'v7') return;
        victoryOverlay.dataset.lootTakeBound = 'v7';
    },

    applyVictoryPixelIcons(victoryOverlay) {
        if (!victoryOverlay) return;
        const defaults = {
            '0': 'menuStart',
            '1': 'hsShop',
            '2': 'menuPlanets'
        };
        if (typeof iconRenderer !== 'undefined') {
            victoryOverlay.querySelectorAll('.victory-stats .stat-icon[data-icon]').forEach((iconEl) => {
                iconEl.innerHTML = iconRenderer.imgHtml(iconEl.dataset.icon, 32, 'victory-pixel-icon');
            });
        }
        victoryOverlay.querySelectorAll('.victory-button').forEach((button) => {
            let iconEl = button.querySelector('.button-icon');
            if (!iconEl) {
                iconEl = document.createElement('span');
                iconEl.className = 'button-icon';
                button.insertBefore(iconEl, button.firstChild);
            }
            const key = iconEl.dataset.icon || defaults[button.dataset.index];
            if (!key) return;
            iconEl.dataset.icon = key;
            if (typeof iconRenderer !== 'undefined') {
                iconEl.innerHTML = iconRenderer.imgHtml(key, victoryOverlay.id === 'gameOver' ? 48 : 20, 'victory-pixel-icon');
            }
        });
    },

    /**
     * Last stage of a planet won → no next stage to offer: show the victory
     * screen briefly (with a countdown) and return to planet selection.
     * Any button pressed meanwhile wins; hiding the overlay cancels the timer.
     */
    getVictoryCurrentLevelId() {
        const level = this.coreLevelManager.getCurrentLevel();
        if (!level) return null;
        if (level.planetId && Number.isFinite(Number(level.stageIndex))) {
            return `${level.planetId}-${level.isBoss ? 'boss' : level.stageIndex}`;
        }
        return level.id || level.levelId || level.stageId || level.planetId || level.background || null;
    },

    scheduleAutoReturnIfPlanetCleared(overlay) {
        this.cancelVictoryAutoReturn();
        const currentLevel = this.coreLevelManager.getCurrentLevel();
        const currentId = this.getVictoryCurrentLevelId();
        const meta = currentId && typeof this.coreLevelManager.getNextLevelMeta === 'function'
            ? this.coreLevelManager.getNextLevelMeta(currentId)
            : null;
        const cleared = !!(currentLevel && currentLevel.isBoss) || !meta || meta.kind === 'planet';
        if (!cleared) return;
        // Pending found parts need a take/sell click — don't auto-leave while cargo waits.
        const cargo = (typeof profileManager !== 'undefined' && profileManager.getActiveProfile)
            ? (profileManager.getActiveProfile() || {}).cargo
            : null;
        const hasPending = (map) => !!(map && Object.keys(map).some((k) => (map[k] || 0) > 0));
        if (hasPending(cargo && cargo.parts) || hasPending(cargo && cargo.blueprints)) return;
        const leaveBtn = overlay.querySelector('.victory-button[data-action="levelSelection"]');
        const label = leaveBtn && leaveBtn.querySelector('.button-text');
        let left = 4;
        const tick = () => {
            if (label) label.textContent = `Leave Planet (${left})`;
            if (left <= 0) {
                this.cancelVictoryAutoReturn();
                if (label) label.textContent = 'Leave Planet';
                if (typeof game !== 'undefined' && game.showLevelSelection) game.showLevelSelection();
                return;
            }
            left -= 1;
            this._victoryAutoReturn = setTimeout(tick, 1000);
        };
        if (typeof uiManager !== 'undefined' && leaveBtn) {
            const buttons = typeof uiManager.getVictoryButtons === 'function'
                ? uiManager.getVictoryButtons()
                : [];
            const leaveIdx = buttons.indexOf(leaveBtn);
            uiManager.victoryMenuIndex = leaveIdx >= 0 ? leaveIdx : Math.max(0, buttons.length - 1);
            uiManager.updateVictoryMenuDisplay();
        }
        tick();
    },

    cancelVictoryAutoReturn() {
        if (this._victoryAutoReturn) {
            clearTimeout(this._victoryAutoReturn);
            this._victoryAutoReturn = null;
        }
        const label = document.querySelector('#victoryOverlay .victory-button[data-action="levelSelection"] .button-text');
        if (label) label.textContent = 'Leave Planet';
    },

    updateVictoryNextButton() {
        const currentLevel = this.coreLevelManager.getCurrentLevel();
        const hasInterruptedTravel = typeof galaxyMapManager !== 'undefined'
            && galaxyMapManager
            && galaxyMapManager._postAmbushFlight;
        const isAmbush = currentLevel && [
            currentLevel.id,
            currentLevel.levelId,
            currentLevel.stageId,
            currentLevel.planetId
        ].some((value) => String(value || '').toLowerCase().indexOf('ambush_') === 0);
        const currentId = this.getVictoryCurrentLevelId();
        const ambushVictory = !!hasInterruptedTravel || isAmbush
            || String(currentId || '').toLowerCase().indexOf('ambush_') === 0;
        const meta = currentId && typeof this.coreLevelManager.getNextLevelMeta === 'function'
            ? this.coreLevelManager.getNextLevelMeta(currentId)
            : null;

        const button = document.querySelector('#victoryOverlay .victory-button[data-index="0"] .button-text')
            || document.querySelector('#victoryNextButton .button-text');
        const bossVictory = !ambushVictory && !!(currentLevel && currentLevel.isBoss);
        const nextLabel = ambushVictory ? 'CONTINUE TRAVEL'
            : (bossVictory ? 'MAP SELECT' : (meta ? meta.label : 'CAMPAIGN COMPLETE'));
        if (button) button.textContent = nextLabel;

        const nextBtn = document.querySelector('#victoryOverlay .victory-button[data-index="0"]');
        if (nextBtn) {
            const canAdvance = !!meta || ambushVictory || !!(currentLevel && currentLevel.isBoss);
            nextBtn.disabled = !canAdvance;
            nextBtn.classList.toggle('disabled', !canAdvance);
            const isBossRoom = !ambushVictory && !bossVictory
                && !!(meta && (meta.kind === 'boss' || String(meta.label || '').toUpperCase() === 'BOSS ROOM'));
            const iconKey = isBossRoom ? 'navSkull' : 'menuStart';
            let iconEl = nextBtn.querySelector('.button-icon');
            if (!iconEl) {
                iconEl = document.createElement('span');
                iconEl.className = 'button-icon';
                nextBtn.insertBefore(iconEl, nextBtn.firstChild);
            }
            iconEl.dataset.icon = iconKey;
            if (typeof iconRenderer !== 'undefined') {
                iconEl.innerHTML = iconRenderer.imgHtml(iconKey, 20, 'victory-pixel-icon');
            }
        }

        // Ambush is mid-flight combat — no planet to leave; only continue travel.
        // Boss victory already routes "MAP SELECT" to leave the planet, so hide
        // the separate "Leave Planet" button to avoid two buttons doing the same thing.
        const hideLeaveBtn = ambushVictory || bossVictory;
        const leaveBtn = document.querySelector('#victoryOverlay .victory-button[data-action="levelSelection"]');
        if (leaveBtn) {
            leaveBtn.hidden = hideLeaveBtn;
            leaveBtn.setAttribute('aria-hidden', hideLeaveBtn ? 'true' : 'false');
        }
        // Ambush is a brief raider interruption, not a real planet stage — no
        // trader to shop from, so the SHOP button has no business showing here.
        const shopBtn = document.querySelector('#victoryOverlay .victory-button[data-action="shop"]');
        if (shopBtn) {
            shopBtn.hidden = ambushVictory;
            shopBtn.setAttribute('aria-hidden', ambushVictory ? 'true' : 'false');
        }
        if (typeof uiManager !== 'undefined') {
            uiManager.victoryMenuItems = ambushVictory
                ? ['nextLevel']
                : (hideLeaveBtn ? ['nextLevel', 'shop'] : ['nextLevel', 'shop', 'levelSelection']);
            const visible = typeof uiManager.getVictoryButtons === 'function'
                ? uiManager.getVictoryButtons().length
                : uiManager.victoryMenuItems.length;
            if (uiManager.victoryMenuIndex >= visible) {
                uiManager.victoryMenuIndex = 0;
            }
        }
    },

    bindVictoryButtons(victoryOverlay) {
        const buttons = victoryOverlay.querySelectorAll('.victory-button');
        buttons.forEach((button) => {
            button.addEventListener('mouseenter', () => {
                const index = parseInt(button.dataset.index, 10);
                if (typeof uiManager !== 'undefined' && !Number.isNaN(index)) {
                    uiManager.victoryMenuIndex = index;
                    uiManager.updateVictoryMenuDisplay();
                }
            });
            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                const action = button.dataset.action;
                const index = parseInt(button.dataset.index, 10);
                if (typeof uiManager === 'undefined') return;
                if (!Number.isNaN(index)) {
                    uiManager.victoryMenuIndex = index;
                    uiManager.updateVictoryMenuDisplay();
                }
                if (action && uiManager.runVictoryAction) {
                    uiManager.runVictoryAction(action);
                } else {
                    uiManager.selectVictoryOption();
                }
            });
        });
    },

    hideVictoryOverlay() {
        this.cancelVictoryAutoReturn();
        this.unpatchHomeStationForVictory();
        // Leftover found items → sold for credits (anything not right-clicked into ship inventory).
        if (typeof profileManager !== 'undefined' && profileManager.clearPendingCargo) {
            const sold = profileManager.clearPendingCargo();
            if (sold && sold.credits > 0 && typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
                levelInfoManager.showLootNotice('SOLD LEFTOVERS +' + sold.credits + 'c');
            }
        }
        const victoryOverlay = document.getElementById('victoryOverlay');
        if (victoryOverlay) {
            victoryOverlay.querySelectorAll('.victory-button.nav-focused, .victory-button.selected')
                .forEach((btn) => btn.classList.remove('nav-focused', 'selected'));
            victoryOverlay.classList.add('hidden');
        }

        // Show side HUD clusters again
        const leftCluster = document.getElementById('gameLeftCluster');
        if (leftCluster) {
            leftCluster.style.display = '';
        }

        const rightCluster = document.getElementById('gameRightCluster');
        if (rightCluster) {
            rightCluster.style.display = '';
        }
    },

    hideAllOverlays() {
        this.hidePauseOverlay();
        this.hideGameOverOverlay();
        this.hideVictoryOverlay();

        // Hide settings overlay
        const settingsOverlay = document.getElementById('settingsOverlay');
        if (settingsOverlay) {
            settingsOverlay.classList.add('hidden');
        }
    },

    // Level info management
    updateLevelInfo() {
        const levelInfoManager = this.systemManager.getSubsystem('levelInfoManager');
        if (levelInfoManager) {
            const levelData = levelInfoManager.collectLevelData();
            levelInfoManager.updateLevelData(levelData);
            // Always paint the info panel when combat HUD is up. Only the
            // combat clock waits for FIRE TO START → fly-in to finish.
            if (typeof missionStartManager !== 'undefined' && missionStartManager.isActive()) {
                if (typeof levelInfoManager.prepareForCombat === 'function') {
                    levelInfoManager.prepareForCombat();
                } else {
                    levelInfoManager.showPanel();
                    levelInfoManager.updateDisplay();
                }
            } else {
                levelInfoManager.startLevel();
            }
        } else {
            console.warn('LevelInfoManager not available for update');
        }
    },

    updateLevelStats(stats) {
        const levelInfoManager = this.systemManager.getSubsystem('levelInfoManager');
        if (levelInfoManager) {
            levelInfoManager.updateStats(stats);
        }
    },
});
