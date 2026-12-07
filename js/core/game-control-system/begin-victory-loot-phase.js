"use strict";

// GameControlSystem methods, split from game-control-system.js.
extendClass(GameControlSystem, {
    beginVictoryLootPhase() {
        let grace = (typeof economyConfig !== 'undefined' && economyConfig.getVictoryLootGraceMs)
            ? economyConfig.getVictoryLootGraceMs()
            : 10000;
        // Boss: slightly longer safety net only — victory ends as soon as the
        // field is clear (map-wide vacuum pulls remaining drops in).
        const lvl = this.coreLevelManager && this.coreLevelManager.getCurrentLevel
            ? this.coreLevelManager.getCurrentLevel() : null;
        if (lvl && lvl.isBoss) grace = Math.max(grace, 12000);
        this._victoryLootPhase = true;
        this._victoryLootTimer = grace;
        this._victoryLootElapsed = 0;
        this._victoryLootMinMs = 280;
        this._victoryLootLastCount = -1;
        this._victoryLootIdleMs = 0;
        this.lastVictoryLoot = null;

        if (typeof enemyManager !== 'undefined') {
            enemyManager.spawnFrozen = true;
        }
        if (typeof pickupManager !== 'undefined' && pickupManager.beginLootPhase) {
            pickupManager.beginLootPhase(grace + 3000);
        }
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
            const secs = Math.ceil(grace / 1000);
            levelInfoManager.showLootNotice('COLLECT RESOURCES — ' + secs + 's');
        }

        // Mark stage cleared early so progress is safe if the tab closes mid-loot
        try {
            const currentLevel = this.coreLevelManager && this.coreLevelManager.getCurrentLevel
                ? this.coreLevelManager.getCurrentLevel()
                : null;
            if (currentLevel && typeof profileManager !== 'undefined' && profileManager.hasActiveProfile()) {
                const planetId = currentLevel.planetId
                    || (currentLevel.id && String(currentLevel.id).split('-')[0])
                    || null;
                const stageKey = currentLevel.stageKey
                    || (currentLevel.isBoss ? 'boss' : String(currentLevel.stageIndex || 1));
                if (planetId) {
                    profileManager.markStageCleared(planetId, stageKey);
                    // Active mission on this planet: pay its bounty.
                    const paid = profileManager.completeMissionFor
                        ? profileManager.completeMissionFor(planetId) : null;
                    if (paid && typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
                        levelInfoManager.showLootNotice('MISSION COMPLETE — BOUNTY PAID');
                    }
                    if (profileManager.discover) profileManager.discover('planets', planetId);
                    this._victoryStageMarked = true;
                    profileManager.save();
                }
            }
        } catch (e) {
            console.warn('Progress save failed', e);
        }

        // Ship already inside the sluice: it cannot scoop anything, so bank the rest and go straight to the win screen.
        if (typeof objectiveManager !== 'undefined' && objectiveManager.enter) {
            this.finalizeVictory();
        }
    },

    updateVictoryLootPhase(deltaTime) {
        if (!this._victoryLootPhase) return;
        const dt = Math.max(0, Number(deltaTime) || 0);
        this._victoryLootTimer -= dt;
        this._victoryLootMinMs -= dt;
        this._victoryLootElapsed = (this._victoryLootElapsed || 0) + dt;

        const remaining = Math.max(0, this._victoryLootTimer);
        if (typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice
            && Math.floor(remaining / 1000) !== Math.floor((remaining + dt) / 1000)) {
            const secs = Math.ceil(remaining / 1000);
            if (secs > 0) {
                levelInfoManager.showLootNotice('COLLECT RESOURCES — ' + secs + 's');
            }
        }

        let resourceCount = 0;
        if (typeof pickupManager !== 'undefined' && pickupManager.pickups) {
            for (let i = 0; i < pickupManager.pickups.length; i++) {
                if (!pickupManager.pickups[i].powerUp) resourceCount++;
            }
        }
        const noPickups = resourceCount === 0;
        const minElapsed = this._victoryLootMinMs <= 0;

        // If the count has not dropped for a bit, bank leftovers and finish —
        // stranded / cargo-capped drops must not hold the victory screen.
        if (resourceCount === this._victoryLootLastCount) {
            this._victoryLootIdleMs = (this._victoryLootIdleMs || 0) + dt;
        } else {
            this._victoryLootIdleMs = 0;
            this._victoryLootLastCount = resourceCount;
        }
        if (!noPickups && this._victoryLootElapsed >= 900 && this._victoryLootIdleMs >= 700) {
            if (typeof pickupManager !== 'undefined' && pickupManager.collectAll) {
                // Only vacuum resources; leave power-ups alone.
                for (let i = pickupManager.pickups.length - 1; i >= 0; i--) {
                    const p = pickupManager.pickups[i];
                    if (p.powerUp) continue;
                    pickupManager.collectOne(p);
                    pickupManager.pickups.splice(i, 1);
                }
            }
            this.finalizeVictory();
            return;
        }

        // Done as soon as the field is clear (tiny min delay for juice).
        // Timer is only a hard safety net.
        if ((noPickups && minElapsed) || this._victoryLootTimer <= 0) {
            this.finalizeVictory();
        }
    },

    finalizeVictory() {
        if (this._victoryFinalizing) return;
        this._victoryFinalizing = true;
        this._victoryLootPhase = false;
        this._victoryLootTimer = 0;

        if (typeof pickupManager !== 'undefined' && pickupManager.endLootPhase) {
            pickupManager.endLootPhase();
        }
        if (typeof enemyManager !== 'undefined') {
            enemyManager.spawnFrozen = false;
        }

        this.gameState.stopGame();
        this.lastVictoryLoot = null;

        try {
            const currentLevel = this.coreLevelManager && this.coreLevelManager.getCurrentLevel
                ? this.coreLevelManager.getCurrentLevel()
                : null;
            if (currentLevel && typeof profileManager !== 'undefined' && profileManager.hasActiveProfile()) {
                const planetId = currentLevel.planetId
                    || (currentLevel.id && String(currentLevel.id).split('-')[0])
                    || null;
                const stageKey = currentLevel.stageKey
                    || (currentLevel.isBoss ? 'boss' : String(currentLevel.stageIndex || 1));
                if (planetId) {
                    if (!this._victoryStageMarked) {
                        profileManager.markStageCleared(planetId, stageKey);
                        if (profileManager.discover) {
                            profileManager.discover('planets', planetId);
                        }
                    }
                    if (typeof pickupManager !== 'undefined' && pickupManager.collectAll) {
                        pickupManager.collectAll();
                        const granted = pickupManager.getCollectedThisRun
                            ? pickupManager.getCollectedThisRun()
                            : null;
                        this.lastVictoryLoot = granted && Object.keys(granted).length ? granted : null;
                        if (granted && typeof levelInfoManager !== 'undefined' && levelInfoManager.showLootNotice) {
                            const parts = Object.keys(granted).map((id) => {
                                const label = (this.victoryLootLabel)
                                    ? this.victoryLootLabel(id)
                                    : ((typeof economyConfig !== 'undefined')
                                        ? economyConfig.getResourceLabel(id)
                                        : id.toUpperCase());
                                return granted[id] + ' ' + label;
                            });
                            if (parts.length) {
                                levelInfoManager.showLootNotice('LOOT: ' + parts.join(', '));
                            }
                        }
                    } else if (profileManager.grantPlanetResources) {
                        const granted = profileManager.grantPlanetResources(planetId);
                        this.lastVictoryLoot = granted && Object.keys(granted).length ? granted : null;
                    }
                    // Resources auto-bank; found parts/blueprints stay in cargo, pending a
                    // take-or-sell choice on the victory screen (show-victory-overlay.js).
                    if (profileManager.teleportCargoResourcesToStation) {
                        profileManager.teleportCargoResourcesToStation();
                    }
                    profileManager.save();
                    try {
                        if (currentLevel.isBoss
                            && typeof factionManager !== 'undefined'
                            && factionManager.recordMissionVictory) {
                            factionManager.recordMissionVictory(planetId);
                        }
                    } catch (factionErr) {
                        console.warn('Faction victory record failed', factionErr);
                    }
                }
            }
        } catch (e) {
            console.warn('Progress save failed', e);
        }

        this._victoryStageMarked = false;
        this._victoryFinalizing = false;
        this.showVictoryOverlay();

        if (typeof soundManager !== 'undefined') {
            // playVictory clears combat context and crossfades into the victory motif.
            soundManager.playVictory();
        }
    },

    // UI overlay management
    showPauseOverlay() {
        const pauseOverlay = document.getElementById('pauseOverlay');
        if (pauseOverlay) {
            pauseOverlay.classList.remove('hidden');
        }
        if (typeof uiManager !== 'undefined') {
            uiManager.pauseMenuIndex = 0;
            uiManager.updatePauseMenuDisplay();
        }
    },

    hidePauseOverlay() {
        const pauseOverlay = document.getElementById('pauseOverlay');
        if (pauseOverlay) {
            pauseOverlay.classList.add('hidden');
        }
    },

    showGameOverOverlay() {
        const gameOverOverlay = document.getElementById('gameOver');
        if (gameOverOverlay) {
            const lost = (typeof pickupManager !== 'undefined' && pickupManager.forfeitRun)
                ? pickupManager.forfeitRun()
                : {};
            this.applyGameOverFaction(gameOverOverlay, lost);
            gameOverOverlay.classList.remove('hidden');
            if (typeof VFGameOverWreck !== 'undefined') VFGameOverWreck.start(gameOverOverlay);
            if (typeof VFBgMouseParallax !== 'undefined' && VFBgMouseParallax.refresh) {
                VFBgMouseParallax.refresh();
            }
            this.persistEndScreen('gameover', { endLoot: lost || {} });
        }
    },

    /** Faction wording + lost-resources list on the death screen. */
    applyGameOverFaction(overlay, lost) {
        const faction = String(document.documentElement.dataset.faction || 'terran').toLowerCase();
        const lines = {
            terran: ['GAME OVER', 'Mission Failed', 'HULL BREACH · CREW EVACUATED'],
            kronax: ['DISHONOR', 'The blade was broken', 'THE CLAN WILL FORGE ANOTHER'],
            voidborn: ['DISSOLVED', 'The void reclaims you', 'THE SHELL RETURNS TO SILENCE'],
            pirate: ['SUNK', 'Ship scuttled, loot lost', 'DEAD MEN TELL NO TALES'],
            machine: ['SYSTEM FAILURE', 'Unit terminated', 'CHASSIS 0x00 · REBOOT PENDING']
        };
        const pick = lines[faction] || lines.terran;
        // Same markup as the victory screen (index.html #gameOver).
        const content = overlay.querySelector('.victory-content');
        if (!content) return;
        const h = content.querySelector('.victory-title');
        const p = content.querySelector('.victory-subtitle');
        if (h) h.textContent = pick[0];
        if (p) p.textContent = pick[1];
        const ep = content.querySelector('.game-over-epitaph');
        if (ep) ep.textContent = pick[2] || '';
        overlay.dataset.faction = faction;
        if (this.applyOutcomeStepper) this.applyOutcomeStepper(content.querySelector('.victory-header'), 'lost');
        // Big, badly wounded pilot portrait on the right (voxel portrait state 1 = wounded).
        try {
            content.querySelectorAll(':scope > .game-over-pilot').forEach((n) => n.remove());
            if (!document.getElementById('vf-holo-defs')) {
                const d = document.createElement('div');
                d.id = 'vf-holo-defs';
                d.setAttribute('aria-hidden', 'true');
                d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
                d.innerHTML = '<svg width="0" height="0"><filter id="vf-holo" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">' +
                    '<feColorMatrix type="matrix" values="0.4 0.5 0.1 0 0  0.4 0.5 0.1 0 0  0.4 0.5 0.1 0 0  0 0 0 1 0" result="g"/>' +
                    '<feComponentTransfer in="g" result="g2"><feFuncR type="linear" slope="2.1" intercept="0.12"/><feFuncG type="linear" slope="2.1" intercept="0.12"/><feFuncB type="linear" slope="2.1" intercept="0.12"/></feComponentTransfer>' +
                    '<feFlood flood-color="currentColor" result="c"/><feBlend in="g2" in2="c" mode="multiply" result="m"/>' +
                    '<feComposite in="m" in2="SourceAlpha" operator="in"/></filter></svg>';
                document.body.appendChild(d);
            }
            const prof = (typeof profileManager !== 'undefined' && profileManager.getActiveProfile) ? profileManager.getActiveProfile() : null;
            if (typeof heroPortrait !== 'undefined') {
                const fss = typeof factionShipStyles !== 'undefined' ? factionShipStyles : null;
                const accent = fss && fss.getFactionStyle ? (fss.getFactionStyle(faction) || {}).accent : null;
                const look = (prof && prof.portrait) || heroPortrait.heroLook(faction);
                const box = document.createElement('div');
                box.className = 'game-over-pilot';
                box.innerHTML = heroPortrait.html(look, accent, { nobg: true, state: 1 });
                content.appendChild(box);
                // Higher resolution: the voxel face is only ~48x54, so mirror it into a view canvas upscaled 4x with Scale2x (EPX) twice: edges stay hard but diagonals smooth out.
                const src = box.querySelector('canvas');
                if (src) {
                    const view = document.createElement('canvas');
                    view.className = 'gop-view';
                    box.insertBefore(view, src);
                    const epx = (img) => {
                        const w = img.width, h = img.height, a = new Uint32Array(img.data.buffer), out = new ImageData(w * 2, h * 2), o = new Uint32Array(out.data.buffer);
                        const at = (x, y) => a[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
                        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
                            const P = a[y * w + x], A = at(x, y - 1), B = at(x + 1, y), C = at(x - 1, y), D = at(x, y + 1);
                            let e0 = P, e1 = P, e2 = P, e3 = P;
                            if (C === A && C !== D && A !== B) e0 = A;
                            if (A === B && A !== C && B !== D) e1 = B;
                            if (D === C && D !== B && C !== A) e2 = C;
                            if (B === D && B !== A && D !== C) e3 = D;
                            const i = (y * 2) * w * 2 + x * 2;
                            o[i] = e0; o[i + 1] = e1; o[i + w * 2] = e2; o[i + w * 2 + 1] = e3;
                        }
                        return out;
                    };
                    let n = 0;
                    const tick = () => {
                        if (!box.isConnected || (n++ > 3 && overlay.classList.contains('hidden'))) return;
                        try {
                            if (src.width > 1 && src.height > 1) {
                                const cx = src.getContext('2d', { willReadFrequently: true });
                                const big = epx(epx(cx.getImageData(0, 0, src.width, src.height)));
                                if (view.width !== big.width) { view.width = big.width; view.height = big.height; }
                                view.getContext('2d').putImageData(big, 0, 0);
                            }
                        } catch (err) { /* source not ready yet */ }
                        setTimeout(tick, 100);
                    };
                    tick();
                }
            }
        } catch (e) { /* portrait is decoration only */ }
        const list = content.querySelector('.game-over-loss .victory-loot-list');
        if (list) {
            const ids = Object.keys(lost || {}).filter((id) => lost[id] > 0);
            list.innerHTML = ids.length && this.renderVictoryLootHtml
                ? this.renderVictoryLootHtml(lost).replace(/class="victory-loot-amount">/g, 'class="victory-loot-amount">−')
                : '<div class="victory-loot-empty">NOTHING LOST</div>';
        }
        if (this.applyVictoryPixelIcons) this.applyVictoryPixelIcons(overlay);
        // Hover moves the keyboard selection too, so only one button is lit.
        if (!overlay.dataset.bound) {
            overlay.dataset.bound = '1';
            overlay.querySelectorAll('.game-over-button').forEach((button) => {
                button.addEventListener('mouseenter', () => {
                    if (typeof uiManager === 'undefined') return;
                    uiManager.gameOverMenuIndex = parseInt(button.dataset.index, 10) || 0;
                    uiManager.updateGameOverMenuDisplay();
                });
            });
        }
        if (typeof uiManager !== 'undefined') {
            uiManager.gameOverMenuIndex = 0;
            uiManager.updateGameOverMenuDisplay();
        }
    },

    hideGameOverOverlay() {
        const gameOverOverlay = document.getElementById('gameOver');
        if (gameOverOverlay) {
            gameOverOverlay.classList.add('hidden');
        }
        if (typeof VFGameOverWreck !== 'undefined') VFGameOverWreck.stop();
    },
});
