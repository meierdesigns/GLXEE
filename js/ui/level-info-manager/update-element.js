"use strict";

// LevelInfoManager methods, split from level-info-manager.js.
extendClass(LevelInfoManager, {
    updateElement(id, value) {
        const element = document.getElementById(id);
        if (element) {
            element.textContent = value;
        }
    },

    updateStats(stats) {
        this.stats = { ...this.stats, ...stats };
        this.updateElement('currentScore', this.stats.score);
        this.updateElement('enemiesKilled', this.stats.enemiesKilled);
    },

    startLevel() {
        this.stats.startTime = Date.now();
        this.stats.levelTime = 0;
        this._timeString = '00:00';
        this.prepareForCombat();
        this.updateElement('levelTime', this._timeString);
    },

    endLevel() {
        this.stopUpdateLoop();
        // Keep the panel mounted during game-over / transition so the next
        // mission start does not flash an empty vitals-only HUD.
    },

    startUpdateLoop() {
        this.stopUpdateLoop();
        this.updateInterval = setInterval(() => {
            if (typeof game !== 'undefined' && typeof game.score === 'number') {
                this.stats.score = game.score;
                this.updateElement('currentScore', this.stats.score);
            }
            if (this.stats.startTime) {
                this.stats.levelTime = Math.floor((Date.now() - this.stats.startTime) / 1000);
                const minutes = Math.floor(this.stats.levelTime / 60);
                const seconds = this.stats.levelTime % 60;
                this._timeString = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
                this.updateElement('levelTime', this._timeString);
            }
            if (typeof objectiveManager !== 'undefined') {
                this.updateTransitMap();
            }
            if (typeof objectiveManager !== 'undefined' || typeof dailyTracker !== 'undefined') {
                const objVal = document.getElementById('objectiveHudValue');
                const dailyVal = document.getElementById('dailyHudValue');
                if (objVal) {
                    const obj = this.getObjectiveBits();
                    const next = String(obj.progress).toUpperCase();
                    if (objVal.textContent !== next) objVal.textContent = next;
                }
                if (dailyVal) {
                    const daily = this.getDailyBits();
                    const next = daily.active ? daily.progress : '—';
                    if (dailyVal.textContent !== next) dailyVal.textContent = next;
                }
                // Only refresh loot chips when the bag actually changed — a full
                // updateDisplay()/renderBody() every second rebuilt the whole GI panel.
                if (this.levelData) {
                    const resources = this.collectRunResources();
                    const sig = (resources || []).map((r) => r.id + ':' + r.amount).join('|');
                    if (sig !== this._resourceSig) {
                        this._resourceSig = sig;
                        this.levelData.resources = resources;
                        this.updateDisplay();
                    }
                }
            }
        }, 1000);
    },

    stopUpdateLoop() {
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
            this.updateInterval = null;
        }
    },

    collectPlanetObstacles(planetId) {
        if (typeof planetConfigManager === 'undefined' || !planetId) return [];
        const cfg = planetConfigManager.getConfig(planetId);
        if (!cfg) return [];
        const types = (Array.isArray(cfg.obstacles) && cfg.obstacles.length)
            ? cfg.obstacles.map((o) => (o && (o.type || o.id)) || o)
            : (cfg.obstacleTypes || []);
        // One chip per obstacle kind (small/medium asteroid -> ASTEROID);
        // the sizes go into the chip tooltip.
        const kinds = {};
        const order = [];
        types.forEach((t) => {
            if (!t) return;
            const parts = String(t).toLowerCase().split('_');
            const kind = parts[parts.length - 1];
            const size = parts.slice(0, -1).join(' ');
            if (!kinds[kind]) { kinds[kind] = []; order.push(kind); }
            if (size && kinds[kind].indexOf(size) === -1) kinds[kind].push(size);
        });
        return order.map((kind) => ({
            name: kind.charAt(0).toUpperCase() + kind.slice(1),
            sizes: kinds[kind]
        }));
    },

    collectEquippedWeapons() {
        if (typeof shipLoadoutManager === 'undefined' || typeof profileManager === 'undefined'
            || !profileManager.getActiveShipId) return [];
        const ids = (shipLoadoutManager.getLoadout(profileManager.getActiveShipId()).weapons || []);
        const seen = {};
        return ids.filter((id) => id && !seen[id] && (seen[id] = true)).map((id) => {
            const w = typeof weaponConfigManager !== 'undefined' ? weaponConfigManager.getWeapon(id) : null;
            return { name: (w && w.name) || id, id: id, count: ids.filter((x) => x === id).length };
        });
    },

    collectRunResources() {
        const bag = (typeof pickupManager !== 'undefined' && pickupManager.collectedThisRun)
            ? pickupManager.collectedThisRun
            : {};
        const ids = (typeof economyConfig !== 'undefined' && economyConfig.resourceIds)
            ? economyConfig.resourceIds
            : Object.keys(bag);
        return ids.map((id) => ({
            id: id,
            name: (typeof economyConfig !== 'undefined' && economyConfig.getResourceLabel)
                ? economyConfig.getResourceLabel(id)
                : String(id).toUpperCase(),
            amount: Number(bag[id]) || 0
        }));
    },

    collectLevelData() {
        const levelData = {
            name: 'MARS — STAGE 1/3',
            difficulty: 'EASY',
            enemyType: 'enemyBasic',
            enemySpeed: '0.8',
            enemyHealth: '100',
            enemyCount: '5',
            obstacles: [],
            obstacleSpawnRate: 1000,
            playerShipType: 'Starfighter',
            playerSpeed: '1.0',
            playerMaxHealth: '100',
            currentWeapon: 'Laser',
            weapons: [],
            resources: []
        };

        const coreLM = (typeof game !== 'undefined' && (game.coreLevelManager || game.levelManager))
            || (typeof gameCore !== 'undefined' && (gameCore.coreLevelManager || gameCore.levelManager))
            || null;
        const current = coreLM && coreLM.getCurrentLevel ? coreLM.getCurrentLevel() : null;
        if (current) {
            levelData.name = current.name || levelData.name;
            levelData.difficulty = current.difficulty || levelData.difficulty;
            levelData.enemyType = current.enemyType || levelData.enemyType;
            levelData.enemySpeed = current.enemySpeed != null ? String(current.enemySpeed) : levelData.enemySpeed;
            levelData.enemyHealth = current.enemyHealth != null ? String(current.enemyHealth) : levelData.enemyHealth;
            levelData.enemyCount = current.enemyCount != null ? String(current.enemyCount) : levelData.enemyCount;
            levelData.obstacles = current.obstacles || levelData.obstacles;
            levelData.obstacleSpawnRate = current.obstacleSpawnRate || levelData.obstacleSpawnRate;
            levelData.stageLabel = current.stageLabel || '';
            levelData.planetName = current.planetName || levelData.planetName || '';
            levelData.isBoss = !!current.isBoss;
            levelData.planetId = current.planetId || levelData.planetId;
            levelData.objective = current.objective || null;
            if (current.weapons) levelData.weapons = current.weapons;
        }
        // FIELD shows only what this run really has: the planet's obstacle
        // types and the weapons equipped on the flying ship.
        levelData.obstacles = this.collectPlanetObstacles(levelData.planetId);
        levelData.weapons = this.collectEquippedWeapons();
        levelData.resources = this.collectRunResources();

        if (typeof enemyManager !== 'undefined' && enemyManager.getEnemy()) {
            const enemy = enemyManager.getEnemy();
            levelData.enemySpeed = enemy.speed?.toFixed(1) || levelData.enemySpeed;
            levelData.enemyHealth = enemyManager.maxHealth || levelData.enemyHealth;
        }

        if (typeof playerManager !== 'undefined') {
            levelData.playerSpeed = playerManager.player?.speed?.toFixed(1) || '1.0';
            levelData.playerMaxHealth = playerManager.maxHealth || '100';
        }

        if (typeof obstacleManager !== 'undefined') {
            levelData.obstacleSpawnRate = obstacleManager.spawnInterval || levelData.obstacleSpawnRate;
        }

        if (typeof game !== 'undefined' && game.gameState) {
            levelData.obstacleSpawnRate = game.gameState.obstacleSpawnInterval || levelData.obstacleSpawnRate;
        }

        if (typeof graphicsManager !== 'undefined' && graphicsManager.currentPlayerModel) {
            levelData.playerShipType = graphicsManager.currentPlayerModel.name || 'Starfighter';
        }

        if (typeof game !== 'undefined' && game.currentWeaponName) {
            levelData.currentWeapon = game.currentWeaponName;
        } else {
            const weaponLabel = document.querySelector('.weapon-display #currentWeapon');
            if (weaponLabel && weaponLabel.textContent) {
                levelData.currentWeapon = weaponLabel.textContent.trim();
            }
        }

        return levelData;
    },

    /** Icon key for a toast, from its text (fallback when the caller passes none). */
    lootNoticeIcon(msg) {
        const t = String(msg).toUpperCase();
        const rules = [
            [/AEGIS|BARRIER|SHIELD|ARMOR|DOME/, 'statArmor'], [/REPAIR|HULL|STIM|PATCH/, 'statArmor'],
            [/RAPID|SPRAY|TURBO|AFTERBURNER|SPEED/, 'shotRapid'], [/POWER SHOT|OVERCHARGE|FOCUS|NOVA/, 'shotNova'],
            [/MAGNET|SCRAPPER|LOOT|SOLD|CREDIT|COLLECT|STORED|BOUNTY/, 'hsStores'], [/BOMB|FAKE|WIPE/, 'statAbilities'],
            [/SHOTS|WEAPON/, 'statWeapon'], [/ENERGY/, 'statEnergy']
        ];
        const hit = rules.find((r) => r[0].test(t));
        return hit ? hit[1] : 'statAbilities';
    },

    showLootNotice(text, opts) {
        const msg = String(text || '').trim();
        if (!msg) return;
        const o = opts || {};
        const color = o.color || '#b8f0c0';
        let el = document.getElementById('vfLootNotice');
        if (!el) {
            el = document.createElement('div');
            el.id = 'vfLootNotice';
            el.style.cssText = [
                'position:fixed',
                'top:12%',
                'left:50%',
                'transform:translateX(-50%)',
                'z-index:9999',
                'padding:10px 18px',
                'background:rgba(0,0,0,0.85)',
                'color:#b8f0c0',
                'font-weight:bold',
                'text-shadow:0 0 6px #b8f0c0',
                'font-family:monospace',
                'font-size:var(--font-text)',
                'letter-spacing:0.04em',
                'pointer-events:none',
                'border:calc(var(--ui-border-width) * 2) solid rgba(184,240,192,0.85)'
            ].join(';');
            document.body.appendChild(el);
        }
        const key = o.icon || this.lootNoticeIcon(msg);
        const icon = (typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml)
            ? String(iconRenderer.imgHtml(key, 16, 'hs-pixel', color, false) || '').replace(/\s(?:data-ui-tip|title)="[^"]*"/g, '') : '';
        el.style.display = 'flex';
        el.style.alignItems = 'center';
        el.style.gap = '10px';
        el.style.color = color;
        el.style.textShadow = '0 0 6px ' + color;
        el.style.borderColor = color;
        el.textContent = '';
        if (icon) {
            const ic = document.createElement('span');
            ic.style.cssText = 'display:inline-flex;width:20px;height:20px;flex:0 0 auto;image-rendering:pixelated;filter:drop-shadow(0 0 1px #05060a)';
            ic.innerHTML = icon;
            const im = ic.firstElementChild;
            if (im) { im.style.width = '20px'; im.style.height = '20px'; }
            el.appendChild(ic);
        }
        const tx = document.createElement('span');
        tx.textContent = msg;
        el.appendChild(tx);
        el.style.opacity = '1';
        clearTimeout(this._lootNoticeTimer);
        this._lootNoticeTimer = setTimeout(() => {
            if (el) el.style.opacity = '0';
        }, 2800);
    },

    showEventAnnounce(text, options) {
        const msg = String(text || '').trim();
        if (!msg) return;
        const opts = options || {};
        const accent = opts.accent || '#e8c060';
        const holdMs = Math.max(2000, Math.round(Number(opts.holdMs != null ? opts.holdMs : 2600)));
        let el = document.getElementById('vfEventAnnounce');
        if (!el) {
            el = document.createElement('div');
            el.id = 'vfEventAnnounce';
            el.className = 'vf-event-announce';
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.style.setProperty('--ev', accent);
        el.style.opacity = '1';
        // Restart the pop-in animation on every announce.
        el.classList.remove('vf-event-announce-pulse');
        void el.offsetWidth;
        el.classList.add('vf-event-announce-pulse');
        let flash = document.getElementById('vfEventFlash');
        if (!flash) {
            flash = document.createElement('div');
            flash.id = 'vfEventFlash';
            flash.className = 'vf-event-flash';
            document.body.appendChild(flash);
        }
        flash.style.setProperty('--ev', accent);
        flash.classList.remove('vf-event-flash-go');
        void flash.offsetWidth;
        flash.classList.add('vf-event-flash-go');
        clearTimeout(this._eventAnnounceTimer);
        this._eventAnnounceTimer = setTimeout(() => {
            if (el) {
                el.style.opacity = '0';
                el.classList.remove('vf-event-announce-pulse');
            }
        }, holdMs);
        // Transit rail: pop the matching contact icon as soon as the event is announced.
        if (this.revealTransitEvent) {
            this.revealTransitEvent({
                id: opts.id || opts.eventId || null,
                role: opts.role || opts.catalogId || null,
                type: opts.type || null,
                accent: accent
            });
        }
    },
});
