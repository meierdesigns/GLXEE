"use strict";

// UI management and menu handling
const ENEMY_CARD_MAX = 2; // hero cards in the enemy sidebar (champion + toughest side craft)
const ENEMY_HIT_FACE_MS = 900; // pain / anger face after a hit
const ENEMY_DEAD_FACE_MS = 3000; // a defeated enemy's card lingers this long with the dead face

class UIManager {
    constructor(gameState) {
        this.gameState = gameState;
        this.pauseMenuIndex = 0;
        this.pauseMenuItems = ['RESUME', 'SHORTCUTS', 'SETTINGS', 'QUIT'];
        this.gameOverMenuIndex = 0;
        this.gameOverMenuItems = ['restart', 'mainMenu'];
        this.victoryMenuIndex = 0;
        this.victoryMenuItems = ['nextLevel', 'shop', 'levelSelection'];
        this._enemyBarKeys = '';
        this._playerShipIconKey = '';
        this._playerStatIconKey = '';
        this._enemyHudNextUpdateAt = 0;
    }

    updateUI() {
        if (typeof playerManager !== 'undefined') {
            // Update player health bar via --health-width (used by .health-fill::before)
            const maxHp = playerManager.getMaxHealth() || 1;
            const playerHealthPercent = Math.max(0, Math.min(100, (playerManager.getHealth() / maxHp) * 100));
            const playerHealthBar = document.getElementById('playerHealthBar');
            if (playerHealthBar && this._uiHpPct !== playerHealthPercent) {
                this._uiHpPct = playerHealthPercent;
                playerHealthBar.style.setProperty('--health-width', `${playerHealthPercent}%`);
            }

            const maxEnergy = playerManager.getMaxEnergy ? (playerManager.getMaxEnergy() || 1) : 1;
            const energy = playerManager.getEnergy ? playerManager.getEnergy() : 0;
            const energyPercent = Math.max(0, Math.min(100, (energy / maxEnergy) * 100));
            const playerEnergyBar = document.getElementById('playerEnergyBar');
            if (playerEnergyBar && this._uiEnPct !== energyPercent) {
                this._uiEnPct = energyPercent;
                playerEnergyBar.style.setProperty('--health-width', `${energyPercent}%`);
            }

            const maxShield = playerManager.getShieldMax ? (playerManager.getShieldMax() || 0) : 0;
            const shield = playerManager.getShield ? playerManager.getShield() : 0;
            const shieldPercent = maxShield > 0
                ? Math.max(0, Math.min(100, (shield / maxShield) * 100))
                : 0;
            const playerShieldBar = document.getElementById('playerShieldBar');
            if (playerShieldBar && this._uiShPct !== shieldPercent) {
                this._uiShPct = shieldPercent;
                playerShieldBar.style.setProperty('--health-width', `${shieldPercent}%`);
            }

            this.updatePlayerShipIcon();
            this.updatePlayerStatIcons();
        }

        if (typeof bulletManager !== 'undefined' && bulletManager.updateWeaponHudState) {
            bulletManager.updateWeaponHudState();
        }

        // Enemy portraits and labels are DOM-heavy and do not need a 60 Hz
        // refresh. Keep health changes responsive at 20 Hz while leaving the
        // combat simulation and player vitals on every frame.
        const now = (typeof performance !== 'undefined' && performance.now)
            ? performance.now() : Date.now();
        if (now >= this._enemyHudNextUpdateAt) {
            this._enemyHudNextUpdateAt = now + 50;
            this.updateEnemyHealthBars();
        }
    }

    updatePlayerShipIcon() {
        const canvas = document.getElementById('playerShipIcon');
        if (!canvas || typeof playerManager === 'undefined') return;
        const model = playerManager.getCurrentShipModel ? playerManager.getCurrentShipModel() : null;
        const key = (model ? (model.id || model.type || model.name || 'player') : '') + '|48fill';
        if (key === this._playerShipIconKey) return;
        this._playerShipIconKey = key;
        // Vector hull icon reads clearer at HUD size than the downscaled ship render.
        if (typeof iconRenderer !== 'undefined' && iconRenderer.vectorIconImage && iconRenderer.vectorIconImage('statHealth', '#ff4a6a')) {
            if (canvas.width !== 48) canvas.width = 48;
            if (canvas.height !== 48) canvas.height = 48;
            this._drawVectorHudIcon(canvas, 'statHealth', '#ff4a6a');
            return;
        }
        this._playerShipIconKey = null; // vector not decoded yet: retry next tick
        this.renderHealthShipIcon(canvas, model);
    }

    /** Vitals icons always use the smooth vector art, even in VOXEL combat (drawKey skips vectors there). */
    _drawVectorHudIcon(canvas, key, tint) {
        const img = (typeof iconRenderer !== 'undefined' && iconRenderer.vectorIconImage) ? iconRenderer.vectorIconImage(key, tint) : null;
        if (!img) return false;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return true;
    }

    updatePlayerStatIcons() {
        if (typeof iconRenderer === 'undefined') return;
        const res = (id) => (typeof economyConfig !== 'undefined' && economyConfig.getResourceColor)
            ? economyConfig.getResourceColor(id)
            : null;
        const energyTint = res('voltex') || '#c86ef0';
        const shieldTint = res('crystal') || '#6ec8e8';
        // Same 48×48 backing as the ship icon so CSS size and optical weight match.
        const key = energyTint + '|' + shieldTint + '|48nn-e2';
        if (key === this._playerStatIconKey) return;
        this._playerStatIconKey = key;
        const energy = document.getElementById('playerEnergyIcon');
        const shield = document.getElementById('playerShieldIcon');
        const paint = (el, iconKey, tint) => {
            if (!el) return;
            if (el.width !== 48) el.width = 48;
            if (el.height !== 48) el.height = 48;
            if (!this._drawVectorHudIcon(el, iconKey, tint)) iconRenderer.drawToCanvas(el, iconKey, tint, false, false, false);
        };
        paint(energy, 'statEnergy', energyTint);
        paint(shield, 'statShield', shieldTint);
    }

    resolveEnemyFaction(type, factionId) {
        let id = factionId;
        if (!id && typeof enemyConfigManager !== 'undefined' && enemyConfigManager.getDefaultFaction) {
            id = enemyConfigManager.getDefaultFaction(type);
        }
        id = String(id || 'pirate').toLowerCase();
        if (typeof planetConfigManager !== 'undefined' && planetConfigManager.getFactionMeta) {
            return planetConfigManager.getFactionMeta(id);
        }
        return { id: id, label: id.toUpperCase() };
    }

    collectActiveEnemies() {
        const list = [];
        if (typeof enemyManager === 'undefined') return list;

        if (enemyManager.enemy && !enemyManager.exploding) {
            const maxHp = enemyManager.getMaxHealth() || 1;
            const hp = enemyManager.getHealth();
            const e = enemyManager.enemy;
            // The stage's main enemy always gets a card, whatever its class; side craft only when elite / capital.
            if (hp > 0) {
                const type = enemyManager.currentShipType || e.type || 'enemyBasic';
                const faction = this.resolveEnemyFaction(type, e.faction);
                list.push({
                    key: 'champion',
                    isBoss: !!e.isBoss,
                    type: type,
                    model: enemyManager.currentEnemyModel || null,
                    health: hp,
                    maxHealth: maxHp,
                    shield: enemyManager.shield || 0,
                    shieldMax: enemyManager.shieldMax || 0,
                    shieldRegen: enemyManager.shieldRegen || 0,
                    armor: enemyManager.armor || 0,
                    damageMul: e.damageMul != null ? e.damageMul : 1,
                    factionId: faction.id,
                    factionLabel: faction.label,
                    faction: e.faction || faction.id,
                    enemyClass: e.enemyClass || null,
                    tier: e.tier != null ? e.tier : e.level,
                    width: e.width || 0,
                    height: e.height || 0,
                    level: e.level
                });
            }
        }

        const sides = enemyManager.getSideEnemies ? enemyManager.getSideEnemies() : [];
        for (let i = 0; i < sides.length; i++) {
            const side = sides[i];
            if (!side || side.health <= 0 || !this.isCardClass(side.enemyClass)) continue;
            const type = side.type || 'enemyBasic';
            const faction = this.resolveEnemyFaction(type, side.faction);
            list.push({
                key: 'side_' + (side.entryId || i),
                type: type,
                model: null,
                health: side.health,
                maxHealth: side.maxHealth || side.health || 1,
                shield: side.shield || 0,
                shieldMax: side.shieldMax || 0,
                shieldRegen: side.shieldRegen || 0,
                armor: side.armor || 0,
                damageMul: side.damageMul != null ? side.damageMul : 1,
                factionId: faction.id,
                factionLabel: faction.label,
                faction: side.faction || faction.id,
                enemyClass: side.enemyClass || null,
                tier: side.tier != null ? side.tier : side.level,
                width: side.width || 0,
                height: side.height || 0,
                level: side.level
            });
        }
        return list;
    }

    /** Elite / capital ships get a sidebar card; scout / assault / heavy are single-purpose craft without one. */
    isCardClass(enemyClass) {
        const c = String(enemyClass || '').toLowerCase();
        return c === 'elite' || c === 'capital';
    }

    enemyHudLayout(count) {
        const n = Math.max(0, count | 0);
        if (n <= 0) {
            return { rows: 1, cols: 1, barH: 16, iconSize: 22 };
        }
        // Right sidebar: fill height; larger bars/icons when few enemies
        if (n <= 2) return { rows: n, cols: 1, barH: 18, iconSize: 24 };
        if (n <= 4) return { rows: n, cols: 1, barH: 14, iconSize: 20 };
        if (n <= 6) return { rows: n, cols: 1, barH: 12, iconSize: 18 };
        return {
            rows: n,
            cols: 1,
            barH: Math.max(8, Math.min(12, Math.round(72 / n))),
            iconSize: 16
        };
    }

    updateEnemyHealthBars() {
        const container = document.getElementById('enemyHealthBars');
        if (!container) return;

        // Only the most important heroes get a card: the champion first, then the toughest side craft.
        const enemies = this.withDefeatedEnemies(this.collectActiveEnemies())
            .sort((a, b) => (b.key === 'champion') - (a.key === 'champion') || (b.maxHealth || 0) - (a.maxHealth || 0))
            .slice(0, ENEMY_CARD_MAX);
        const keys = enemies.map((e) =>
            e.key + ':' + (e.factionId || '') + ':' + (e.type || '') + ':' +
            (e.enemyClass || '') + ':' + (e.tier != null ? e.tier : '') + ':' +
            (e.width || '') + 'x' + (e.height || '') + ':' + (e.shieldMax > 0 ? 's' : '') + ':ring2'
        ).join('|');
        const layout = this.enemyHudLayout(Math.max(enemies.length, 1));

        container.style.setProperty('--enemy-bar-h', layout.barH + 'px');
        container.style.setProperty('--enemy-icon-size', layout.iconSize + 'px');
        container.dataset.enemyCount = String(enemies.length);

        if (keys !== this._enemyBarKeys) {
            this._enemyBarKeys = keys;
            container.innerHTML = '';
            for (let i = 0; i < enemies.length; i++) {
                container.appendChild(this.buildEnemyCard(enemies[i]));
            }
        }

        const cards = container.querySelectorAll('.enemy-card-v');
        for (let i = 0; i < cards.length; i++) {
            const card = cards[i];
            const fill = card.querySelector('.health-fill');
            const enemy = enemies[i];
            if (!enemy || !fill) continue;
            this.updateEnemyFace(card, enemy);
            this.syncEnemyShipIcon(card, enemy);
            const pct = Math.max(0, Math.min(100, (enemy.health / (enemy.maxHealth || 1)) * 100));
            const hpCur = Math.max(0, Math.ceil(enemy.health));
            const hpMax = Math.ceil(enemy.maxHealth || 0);
            const hpLabel = hpCur + '/' + hpMax;
            if (fill._vfHpPct !== pct) {
                fill._vfHpPct = pct;
                fill.style.setProperty('--health-width', pct + '%');
            }
            const hullTag = card.querySelector('.enemy-vital-tag.is-hull');
            if (hullTag && hullTag._vfHpLabel !== hpLabel) {
                hullTag._vfHpLabel = hpLabel;
                hullTag.textContent = hpLabel;
            }
            const hpText = fill.querySelector('.enemy-hp-text');
            if (hpText && hpText._vfHpLabel !== hpLabel) {
                hpText._vfHpLabel = hpLabel;
                hpText.textContent = hpLabel;
                fill.title = 'HULL ' + hpLabel;
            }
            // Shield wraps the portrait as its frame (SVG stroke = remaining %).
            const portrait = card.querySelector('.enemy-portrait');
            if (portrait) {
                const shFill = portrait.querySelector('.enemy-shield-fill');
                const shTag = card.querySelector('.enemy-vital-tag.is-shield');
                const shRow = card.querySelector('.enemy-vbar.is-shield');
                if (shRow) {
                    shRow.hidden = !(enemy.shieldMax > 0);
                    const w = enemy.shieldMax > 0 ? Math.max(0, Math.min(100, (enemy.shield / enemy.shieldMax) * 100)) : 0;
                    if (shRow._vfW !== w) { shRow._vfW = w; shRow.style.setProperty('--shield-width', w + '%'); }
                }
                if (!(enemy.shieldMax > 0)) {
                    portrait.classList.add('is-no-shield');
                    portrait.classList.remove('is-shield-down', 'is-shield-charging');
                    if (portrait._vfShPct !== -1) {
                        portrait._vfShPct = -1;
                        portrait.style.setProperty('--shield-pct', '0%');
                        if (shFill) shFill.setAttribute('stroke-dasharray', '0 100');
                    }
                    if (portrait._vfShLabel !== 'NO SHIELD') {
                        portrait._vfShLabel = 'NO SHIELD';
                        if (shTag) shTag.textContent = 'NO SHIELD';
                    }
                } else {
                    portrait.classList.remove('is-no-shield');
                    const sp = Math.max(0, Math.min(100, (enemy.shield / enemy.shieldMax) * 100));
                    const prev = Number(portrait.dataset.prevShield || sp);
                    if (portrait._vfShPct !== sp) {
                        portrait._vfShPct = sp;
                        portrait.style.setProperty('--shield-pct', sp + '%');
                        if (shFill) shFill.setAttribute('stroke-dasharray', sp.toFixed(1) + ' 100');
                    }
                    portrait.classList.toggle('is-shield-charging', sp < 100 && sp > prev);
                    portrait.classList.toggle('is-shield-down', sp <= 0);
                    portrait.dataset.prevShield = String(sp);
                    const shCur = Math.ceil(enemy.shield);
                    const shMax = Math.ceil(enemy.shieldMax);
                    const shLabel = sp <= 0 ? 'SHIELD DOWN' : 'SHIELD ' + shCur + '/' + shMax;
                    if (portrait._vfShLabel !== shLabel) {
                        portrait._vfShLabel = shLabel;
                        if (shTag) shTag.textContent = sp <= 0 ? 'DOWN' : shCur + '/' + shMax;
                        const tip = portrait.getAttribute('data-ui-tip') || '';
                        const base = tip.split(' · SH')[0].split(' · SHIELD')[0];
                        portrait.setAttribute('data-ui-tip', base + ' · ' + shLabel);
                    }
                }
            }
        }
    }

    /**
     * A card whose enemy was just destroyed stays for a moment with the dead face instead of vanishing.
     * Defeated entries come back with health 0 and `defeated: true`.
     */
    withDefeatedEnemies(list) {
        const now = performance.now();
        const gone = this._enemyDefeated || (this._enemyDefeated = new Map());
        const live = new Set(list.map((e) => e.key));
        (this._enemyLast || []).forEach((e) => {
            if (!live.has(e.key) && !gone.has(e.key)) {
                gone.set(e.key, Object.assign({}, e, { health: 0, shield: 0, defeated: true, until: now + ENEMY_DEAD_FACE_MS }));
            }
        });
        this._enemyLast = list;
        const out = list.slice();
        gone.forEach((e, key) => {
            if (live.has(key) || now > e.until) gone.delete(key);
            else out.push(e);
        });
        return out;
    }

    /**
     * Line ships fall back to a drawn ship-icon canvas (no pilot portrait). It's drawn once at
     * card creation, but the ship sprite atlas can still be loading then and the canvas stays
     * blank forever since nothing else ever redraws it. Retry each tick until the asset loader
     * reports ready, then stop.
     */
    syncEnemyShipIcon(card, enemy) {
        const icon = card.querySelector('.health-ship-icon');
        if (!icon || icon.dataset.vfIconDrawn === '1') return;
        const loader = typeof graphicsManager !== 'undefined' ? graphicsManager.shipAssetLoader : null;
        if (loader && !loader.isLoaded()) return;
        this.renderEnemyHealthIcon(icon, enemy);
        icon.dataset.vfIconDrawn = '1';
    }

    /** Portrait expression: dead once defeated, pain on a hit (anger once the hull is low), calm otherwise. */
    updateEnemyFace(card, enemy) {
        const canvas = card.querySelector('.enemy-portrait-face canvas.vx-portrait, canvas.vx-portrait');
        if (!canvas || typeof voxelPortrait === 'undefined' || !voxelPortrait.setState) return;
        const now = performance.now();
        const total = (enemy.health || 0) + (enemy.shield || 0);
        const hull = enemy.health / (enemy.maxHealth || 1);
        if (card._vfPrevHp != null && total < card._vfPrevHp - 0.01) {
            // Restart the flash/shake animation on every new hit.
            if (now >= (card._vfHitUntil || 0)) {
                card.classList.remove('face-hit');
                void card.offsetWidth;
                card.classList.add('face-hit');
            }
            card._vfHitUntil = now + ENEMY_HIT_FACE_MS;
        }
        card._vfPrevHp = total;
        const hit = now < (card._vfHitUntil || 0);
        if (!hit && card.classList.contains('face-hit')) card.classList.remove('face-hit');
        card.classList.toggle('face-dead', !!enemy.defeated);
        // Below half hull the pilot stays wounded; a hit shows anger (pain while still healthy).
        const base = hull < 0.5 ? 1 : 0;
        const state = enemy.defeated ? 2 : (hit ? (base ? 4 : 1) : base);
        voxelPortrait.setState(canvas, state);
    }

    /**
     * Portrait variant (0..15) for one enemy: picked once per enemy and kept, and different from the
     * faces already handed out in the same faction, so two cards never show the same pilot.
     */
    enemyFaceVariant(key, faction) {
        const faces = this._enemyFaces || (this._enemyFaces = new Map());
        const id = faction + ':' + key;
        if (faces.has(id)) return faces.get(id);
        const used = new Set();
        faces.forEach((v, k) => { if (k.indexOf(faction + ':') === 0) used.add(v); });
        let v = Math.floor(Math.random() * 16);
        for (let i = 0; i < 16 && used.has(v); i++) v = (v + 1) % 16;
        if (faces.size > 64) faces.clear();
        faces.set(id, v);
        return v;
    }

    /**
     * Sidebar card for a big enemy: portrait on top with the faction crest in its lower-right corner,
     * the name, one vertical hull bar, and the shield as the portrait frame.
     */
    /** Hero = boss or elite / capital craft; everything else on a card is a plain line ship. */
    isHeroEnemy(enemy) {
        return !!(enemy && (enemy.isBoss || this.isCardClass(enemy.enemyClass)));
    }

    /** Faction rank of a hero: title + chevron count (elite 2, capital 3, boss 4). */
    enemyFactionRank(enemy, faction) {
        const tier = enemy.isBoss ? 2 : (String(enemy.enemyClass || '').toLowerCase() === 'capital' ? 1 : 0);
        const titles = {
            terran: ['LIEUTENANT', 'COMMANDER', 'ADMIRAL'],
            kronax: ['PACKLEADER', 'WARCHIEF', 'CLAWMASTER'],
            voidborn: ['HOLLOW', 'RINGWARDEN', 'ECHO'],
            pirate: ['FIRST MATE', 'CAPTAIN', 'WARLORD'],
            machine: ['NODE', 'OVERSEER', 'PRIME']
        };
        const list = titles[faction] || ['OFFICER', 'COMMANDER', 'WARLORD'];
        return { title: list[tier], pips: tier + 2 };
    }

    buildEnemyCard(enemy) {
        const isChampion = enemy.key === 'champion';
        const isHero = this.isHeroEnemy(enemy);
        const card = document.createElement('div');
        card.className = 'health-bar enemy-health enemy-card-v' + (isChampion ? ' is-champion' : ' is-side') + (enemy.isBoss ? ' is-boss' : '') + (isHero ? ' is-hero' : ' is-line');
        card.dataset.enemyKey = enemy.key;
        card.dataset.faction = enemy.factionId || '';

        const model = enemy.model
            || (typeof enemyConfigManager !== 'undefined' && enemyConfigManager.getMergedModel
                ? enemyConfigManager.getMergedModel(enemy.type) : null);
        const name = String((model && (model.name || model.id || model.type)) || enemy.type || enemy.factionLabel || 'ENEMY')
            .replace(/_/g, ' ').toUpperCase();
        const faction = String(enemy.faction || enemy.factionId || 'pirate').toLowerCase();
        const style = (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle)
            ? factionShipStyles.getFactionStyle(faction) : null;
        const accent = (style && (style.accent || style.hull)) || null;

        const portrait = document.createElement('div');
        portrait.className = 'enemy-portrait';
        portrait.setAttribute('data-ui-tip', name);
        const faceWrap = document.createElement('div');
        faceWrap.className = 'enemy-portrait-face';
        let face = '';
        try {
            // Line ships have no pilot portrait: their card shows the hull, so they never pass for a hero.
            if (isHero && typeof heroPortrait !== 'undefined' && heroPortrait.html) {
                face = heroPortrait.html({ faction: faction, v: this.enemyFaceVariant(enemy.key, faction) }, accent);
            }
        } catch (err) { face = ''; }
        if (face) {
            faceWrap.innerHTML = face;
        } else {
            // No portrait renderer: fall back to the ship icon.
            const icon = document.createElement('canvas');
            icon.className = 'health-ship-icon';
            icon.width = 88;
            icon.height = 88;
            faceWrap.appendChild(icon);
            this.renderEnemyHealthIcon(icon, enemy);
        }
        portrait.appendChild(faceWrap);
        const shieldRing = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        shieldRing.setAttribute('class', 'enemy-shield-ring');
        shieldRing.setAttribute('viewBox', '0 0 100 100');
        shieldRing.setAttribute('preserveAspectRatio', 'none');
        shieldRing.setAttribute('aria-hidden', 'true');
        const mkRect = (cls) => {
            const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            r.setAttribute('class', cls);
            r.setAttribute('x', '5');
            r.setAttribute('y', '5');
            r.setAttribute('width', '90');
            r.setAttribute('height', '90');
            r.setAttribute('pathLength', '100');
            return r;
        };
        shieldRing.appendChild(mkRect('enemy-shield-track'));
        shieldRing.appendChild(mkRect('enemy-shield-fill'));
        portrait.appendChild(shieldRing);
        const shieldTag = document.createElement('span');
        shieldTag.className = 'enemy-vital-tag is-shield';
        shieldTag.textContent = '';
        const crestHtml = (typeof profileSelectionManager !== 'undefined' && profileSelectionManager.getFactionEmblemHtml)
            ? profileSelectionManager.getFactionEmblemHtml(faction, 24) : '';
        if (crestHtml) {
            const crest = document.createElement('span');
            crest.className = 'enemy-crest';
            crest.innerHTML = crestHtml;
            portrait.appendChild(crest);
        }
        if (accent) card.style.setProperty('--enemy-accent', accent);
        if (isHero) {
            const rank = this.enemyFactionRank(enemy, faction);
            const rankEl = document.createElement('span');
            rankEl.className = 'enemy-rank';
            rankEl.innerHTML = '<span class="enemy-rank-pips">' + '<i></i>'.repeat(rank.pips) + '</span>' +
                '<span class="enemy-rank-title"></span>';
            rankEl.lastChild.textContent = rank.title;
            portrait.appendChild(rankEl);
        }

        const nameEl = document.createElement('div');
        nameEl.className = 'enemy-name';
        const lineClass = String(enemy.enemyClass || 'line').toUpperCase();
        nameEl.textContent = (enemy.isBoss ? 'BOSS · ' : '') + (isHero ? '' : lineClass + ' · ') + name;

        const bars = document.createElement('div');
        bars.className = 'enemy-vbars';
        const hull = document.createElement('div');
        hull.className = 'enemy-vbar is-hull';
        const hullTag = document.createElement('span');
        hullTag.className = 'enemy-vital-tag is-hull';
        hullTag.textContent = '';
        const fill = document.createElement('div');
        fill.className = 'health-fill';
        fill.dataset.enemyKey = enemy.key;
        const hpText = document.createElement('span');
        hpText.className = 'enemy-hp-text';
        fill.appendChild(hpText);
        hull.appendChild(fill);
        hull.appendChild(hullTag);
        // Shield above hull, both as wide bars with their numbers on them.
        const shieldBar = document.createElement('div');
        shieldBar.className = 'enemy-vbar is-shield';
        shieldBar.hidden = !(enemy.shieldMax > 0);
        shieldBar.appendChild(shieldTag);
        bars.appendChild(shieldBar);
        bars.appendChild(hull);
        // Narrow halves: an icon names each bar, the text is only the numbers.
        if (typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml) {
            shieldBar.insertAdjacentHTML('afterbegin', iconRenderer.imgHtml('statShield', 10, 'enemy-vbar-ico', '#ffffff', false));
            hull.insertAdjacentHTML('beforeend', iconRenderer.imgHtml('statHealth', 10, 'enemy-vbar-ico', '#ffffff', false));
        }
        // What it takes and what it deals: armor and damage per shot.
        const cfg = typeof enemyConfigManager !== 'undefined' && enemyConfigManager.getConfig
            ? enemyConfigManager.getConfig(enemy.type) : null;
        const ico = (name, color) => (typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml
            ? iconRenderer.imgHtml(name, 12, 'hs-pixel', color, false) : '');
        const stats = document.createElement('div');
        stats.className = 'enemy-stats';
        const dmg = Math.round(((cfg && cfg.weaponDamage) || 6) * (enemy.damageMul != null ? enemy.damageMul : 1));
        stats.innerHTML = '<span class="is-armor" title="ARMOR">' + ico('statArmor', window.vfStats.color('armor')) + '<b>' + Math.round(enemy.armor || 0) + '</b></span>' +
            '<span class="is-damage" title="DAMAGE PER SHOT">' + ico('statDamage', window.vfStats.color('damage')) + '<b>' + dmg + '</b></span>';
        card.appendChild(stats);
        if (!(enemy.shieldMax > 0)) portrait.classList.add('is-no-shield');
        else {
            portrait.style.setProperty('--shield-pct', '100%');
            const fillEl = shieldRing.querySelector('.enemy-shield-fill');
            if (fillEl) fillEl.setAttribute('stroke-dasharray', '100 100');
        }

        card.appendChild(portrait);
        card.appendChild(bars);
        card.appendChild(nameEl);
        return card;
    }

    /** HUD portrait for a live enemy — same faction visual path as the playfield. */
    renderEnemyHealthIcon(canvas, enemy) {
        if (!canvas || !enemy) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.imageSmoothingEnabled = false;
        if (ctx.mozImageSmoothingEnabled !== undefined) ctx.mozImageSmoothingEnabled = false;
        if (ctx.webkitImageSmoothingEnabled !== undefined) ctx.webkitImageSmoothingEnabled = false;
        if (ctx.msImageSmoothingEnabled !== undefined) ctx.msImageSmoothingEnabled = false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const pad = 4;
        const boxW = Math.max(8, canvas.width - pad * 2);
        const boxH = Math.max(8, canvas.height - pad * 2);
        // Keep the live footprint aspect so capitals don't look like scouts.
        let ew = Number(enemy.width) || 0;
        let eh = Number(enemy.height) || 0;
        if (!(ew > 0 && eh > 0) && enemy.model) {
            ew = enemy.model.width || 18;
            eh = enemy.model.height || 14;
        }
        if (!(ew > 0 && eh > 0)) {
            ew = 18;
            eh = 14;
        }
        const fit = Math.min(boxW / ew, boxH / eh);
        const dw = Math.max(8, Math.round(ew * fit));
        const dh = Math.max(8, Math.round(eh * fit));
        const dx = Math.floor((canvas.width - dw) / 2);
        const dy = Math.floor((canvas.height - dh) / 2);

        const ghost = {
            x: dx,
            y: dy,
            width: dw,
            height: dh,
            type: enemy.type,
            faction: enemy.faction || enemy.factionId,
            enemyClass: enemy.enemyClass,
            tier: enemy.tier,
            level: enemy.level
        };

        if (typeof graphicsManager !== 'undefined' && graphicsManager.renderEnemyShip) {
            const prev = graphicsManager.currentEnemyModel;
            if (enemy.model) graphicsManager.currentEnemyModel = enemy.model;
            // The playfield renderer keeps its own size and voxel grid, so the ship comes out small and off
            // centre: paint it on a roomy buffer, then blow the painted pixels up to fill the portrait.
            const art = this._portraitBuffer || (this._portraitBuffer = document.createElement('canvas'));
            art.width = canvas.width * 3;
            art.height = canvas.height * 3;
            const actx = art.getContext('2d', { willReadFrequently: true });
            actx.imageSmoothingEnabled = false;
            try {
                graphicsManager.renderEnemyShip(actx, Object.assign({}, ghost, { x: dx + canvas.width, y: dy + canvas.height }), 1);
            } finally {
                graphicsManager.currentEnemyModel = prev;
            }
            const d = actx.getImageData(0, 0, art.width, art.height).data;
            let x0 = art.width, y0 = art.height, x1 = -1, y1 = -1;
            for (let y = 0; y < art.height; y++) for (let x = 0; x < art.width; x++) {
                if (d[(y * art.width + x) * 4 + 3] > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
            }
            if (x1 < 0) return;
            const w = x1 - x0 + 1, h = y1 - y0 + 1, k = Math.min(boxW / w, boxH / h);
            ctx.drawImage(art, x0, y0, w, h, Math.round((canvas.width - w * k) / 2), Math.round((canvas.height - h * k) / 2), Math.round(w * k), Math.round(h * k));
            return;
        }
        this.renderHealthShipIcon(canvas, enemy.model);
    }

    renderHealthShipIcon(canvas, shipModel) {
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        // Player HUD icon: 48×48 1:1. Enemy portraits keep their own backing size.
        if (canvas.id === 'playerShipIcon') {
            if (canvas.width !== 48) canvas.width = 48;
            if (canvas.height !== 48) canvas.height = 48;
        }
        ctx.imageSmoothingEnabled = false;
        if (ctx.mozImageSmoothingEnabled !== undefined) ctx.mozImageSmoothingEnabled = false;
        if (ctx.webkitImageSmoothingEnabled !== undefined) ctx.webkitImageSmoothingEnabled = false;
        if (ctx.msImageSmoothingEnabled !== undefined) ctx.msImageSmoothingEnabled = false;
        if (ctx.imageSmoothingQuality) ctx.imageSmoothingQuality = 'low';
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (!shipModel) return;

        const loader = (typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader)
            || (typeof shipAssetLoader !== 'undefined' ? shipAssetLoader : null);
        if (loader && loader.renderShip) {
            const shipW = Math.max(1, shipModel.width || 16);
            const shipH = Math.max(1, shipModel.height || 12);
            // Integer base render, then nearest-neighbor stretch to fill the icon box
            // (wide hulls used to sit tiny at fit=1 next to full-bleed 48px stat icons).
            const baseFit = Math.max(1, Math.floor(Math.min(24 / shipW, 24 / shipH)) || 1);
            const bw = Math.max(1, Math.round(shipW * baseFit));
            const bh = Math.max(1, Math.round(shipH * baseFit));
            const base = document.createElement('canvas');
            base.width = bw;
            base.height = bh;
            const bctx = base.getContext('2d');
            if (!bctx) return;
            bctx.imageSmoothingEnabled = false;
            loader.renderShip(bctx, shipModel, 0, 0, baseFit, null, 0);
            const scale = Math.min(canvas.width / bw, canvas.height / bh);
            const rw = Math.max(1, Math.round(bw * scale));
            const rh = Math.max(1, Math.round(bh * scale));
            const ox = Math.floor((canvas.width - rw) / 2);
            const oy = Math.floor((canvas.height - rh) / 2);
            ctx.drawImage(base, 0, 0, bw, bh, ox, oy, rw, rh);
            return;
        }

        if (typeof shipRenderer !== 'undefined' && shipRenderer.renderShipPreview) {
            shipRenderer.renderShipPreview(canvas, shipModel, 1);
        }
    }

    updateShotTypeDisplay(shotType) {
        const shotTypeElement = document.getElementById('shotType');
        if (shotTypeElement) {
            shotTypeElement.textContent = shotType.toUpperCase();
        }
    }

    handleGameOverInput(event) {
        event.preventDefault();
        if (this.endScreenKeyLocked(event)) return;

        switch (event.key) {
            case 'ArrowUp':
            case 'ArrowLeft':
                this.gameOverMenuIndex = (this.gameOverMenuIndex - 1 + this.gameOverMenuItems.length) % this.gameOverMenuItems.length;
                this.updateGameOverMenuDisplay();
                break;
            case 'ArrowDown':
            case 'ArrowRight':
                this.gameOverMenuIndex = (this.gameOverMenuIndex + 1) % this.gameOverMenuItems.length;
                this.updateGameOverMenuDisplay();
                break;
            case 'Enter':
            case ' ':
                this.selectGameOverOption();
                break;
            case 'Escape':
                if (typeof game !== 'undefined') {
                    game.showLevelSelection();
                }
                break;
        }
    }
}
