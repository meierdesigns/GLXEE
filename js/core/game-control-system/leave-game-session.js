"use strict";

// GameControlSystem methods, split from game-control-system.js.
extendClass(GameControlSystem, {
    leaveGameSession() {
        this.stopGame();
        this.hideAllOverlays();
        // Next planet entry is a fresh arrival: launch from the home station again.
        if (typeof objectiveManager !== 'undefined') objectiveManager.arrivalPlanetId = null;
        if (typeof soundManager !== 'undefined') {
            // Keep tracker bus for combat→menu crossfade (startMenuMusic forces hub).
            if (soundManager.stopPlanetAmbientNodesOnly) {
                soundManager.stopPlanetAmbientNodesOnly({ keepTracker: true });
            } else if (soundManager.stopPlanetAmbient) {
                soundManager.stopPlanetAmbient();
            }
            if (soundManager.ambientPlanetId != null) soundManager.ambientPlanetId = null;
            if (soundManager.clearMusicContext) soundManager.clearMusicContext();
            // Back to station / map — restore hub soundtrack (forced swap).
            if (soundManager.startMenuMusic) soundManager.startMenuMusic();
        }

        if (typeof planetEditorUI !== 'undefined' && planetEditorUI.visible) {
            planetEditorUI.returnTo = null;
            planetEditorUI.hide();
        }
        if (typeof enemyEditorUI !== 'undefined' && enemyEditorUI.visible) {
            enemyEditorUI.returnTo = null;
            enemyEditorUI.hide();
        }
        if (typeof shipEditorUI !== 'undefined' && shipEditorUI.visible) {
            shipEditorUI.returnTo = null;
            shipEditorUI.hide();
        }
        if (typeof planetViewerUI !== 'undefined' && planetViewerUI.visible) {
            planetViewerUI.hide();
        }
        if (typeof enemyViewerUI !== 'undefined' && enemyViewerUI.visible) {
            enemyViewerUI.hide();
        }
        if (typeof shipViewerUI !== 'undefined' && shipViewerUI.visible) {
            shipViewerUI.hide();
        }
        if (typeof abilityViewerUI !== 'undefined' && abilityViewerUI.visible) {
            abilityViewerUI.hide();
        }
        if (typeof weaponViewerUI !== 'undefined' && weaponViewerUI.visible) {
            weaponViewerUI.hide();
        }
        if (typeof defenseViewerUI !== 'undefined' && defenseViewerUI.visible) {
            defenseViewerUI.hide();
        }
        if (typeof factionViewerUI !== 'undefined' && factionViewerUI.visible) {
            factionViewerUI.hide();
        }
        if (typeof abilityEditorUI !== 'undefined' && abilityEditorUI.visible) {
            abilityEditorUI.returnTo = null;
            abilityEditorUI.hide();
        }
        if (typeof shotBehaviorEditorUI !== 'undefined' && shotBehaviorEditorUI.visible) {
            shotBehaviorEditorUI.returnTo = null;
            shotBehaviorEditorUI.hide();
        }

        if (typeof themeContextManager !== 'undefined') {
            themeContextManager.restoreAppTheme();
        }

        const gameContainer = document.querySelector('.game-container');
        if (gameContainer) {
            gameContainer.style.display = 'none';
            try { document.documentElement.classList.remove('vf-game-shown'); } catch (e) { /* ignore */ }
        }

        const leftCluster = document.getElementById('gameLeftCluster');
        if (leftCluster) {
            leftCluster.style.display = 'none';
        }

        const rightCluster = document.getElementById('gameRightCluster');
        if (rightCluster) {
            rightCluster.style.display = 'none';
        }
    },

    // Level selection (planet map) — default exit after a run
    showLevelSelection() {
        if (typeof inStageShop !== 'undefined') {
            if (inStageShop.close) inStageShop.close();
            if (inStageShop.refundPending) inStageShop.refundPending();
        }
        // The planet just fought on: the map opens with it already selected.
        let foughtPlanet = null;
        try {
            const lvl = this.coreLevelManager && this.coreLevelManager.getCurrentLevel
                ? this.coreLevelManager.getCurrentLevel() : null;
            const pid = lvl && String(lvl.planetId || (lvl.id && String(lvl.id).split('-')[0]) || '').toLowerCase();
            if (pid && pid.indexOf('ambush_') !== 0) foughtPlanet = pid;
        } catch (e) { foughtPlanet = null; }
        this.leaveGameSession();

        if (typeof startScreenManager !== 'undefined') {
            startScreenManager.hide();
        }
        const startScreen = document.getElementById('startScreen');
        if (startScreen) {
            startScreen.classList.add('hidden');
        }

        // Planets this run unlocked; they render locked until the map's reveal tour lights them up.
        let freshUnlocked = [];
        const pre = typeof galaxyMapManager !== 'undefined' ? galaxyMapManager._preRunUnlocked : null;
        if (pre) {
            galaxyMapManager._preRunUnlocked = null;
            if (pre.galaxyId === galaxyMapManager.galaxyId && galaxyMapManager.map && galaxyMapManager.revealUnlockedPlanets) {
                freshUnlocked = (galaxyMapManager.map.nodes || [])
                    .filter((n) => galaxyMapManager.isUnlocked(n.planetId) && pre.ids.indexOf(n.planetId) === -1)
                    .map((n) => n.planetId);
                galaxyMapManager._revealPending = {};
                freshUnlocked.forEach((id) => { galaxyMapManager._revealPending[id] = true; });
            }
        }

        if (typeof homeStationUI !== 'undefined') {
            homeStationUI.show({
                tab: 'play',
                onClose: () => {
                    if (typeof startScreenManager !== 'undefined') {
                        startScreenManager.returnToHub();
                    }
                }
            });
            if (foughtPlanet && typeof galaxyMapManager !== 'undefined') {
                const selectFought = () => {
                    if (galaxyMapManager.nodeById && galaxyMapManager.nodeById[foughtPlanet] && galaxyMapManager.selectPlanet) {
                        galaxyMapManager.selectPlanet(foughtPlanet);
                        if (galaxyMapManager.markUserPicked) galaxyMapManager.markUserPicked();
                        if (galaxyMapManager.frameSelectionCamera) galaxyMapManager.frameSelectionCamera('follow');
                        return true;
                    }
                    return false;
                };
                if (!selectFought()) requestAnimationFrame(selectFought);
            }
            // Back from a run the keyboard steers the planet map, not the nav bar
            // (again after the deferred focus restore, which can land on the tabs).
            const enterMap = () => {
                if (homeStationUI.tab === 'play' && homeStationUI.enterPlayMap) homeStationUI.enterPlayMap();
            };
            enterMap();
            requestAnimationFrame(() => requestAnimationFrame(enterMap));
            // Planets the run unlocked: the camera zooms over and lights them up.
            if (freshUnlocked.length) {
                requestAnimationFrame(() => requestAnimationFrame(() => galaxyMapManager.revealUnlockedPlanets(freshUnlocked)));
            }
            // Ambush lost: show the flight back to the last station.
            if (typeof galaxyMapManager !== 'undefined' && galaxyMapManager._ambushLost
                && galaxyMapManager._postAmbushFlight && galaxyMapManager.retreatAfterAmbush) {
                const f = galaxyMapManager._postAmbushFlight;
                galaxyMapManager._postAmbushFlight = null;
                galaxyMapManager._ambushLost = false;
                galaxyMapManager.retreatAfterAmbush(f);
            }
            // Ambush won: carry on from the fight spot along the route.
            else if (typeof galaxyMapManager !== 'undefined' && galaxyMapManager._postAmbushFlight
                && galaxyMapManager.resumeAfterAmbush) {
                const f = galaxyMapManager._postAmbushFlight;
                galaxyMapManager._postAmbushFlight = null;
                galaxyMapManager.resumeAfterAmbush(f);
            }
        } else if (typeof combinedSelectionManager !== 'undefined') {
            combinedSelectionManager.show();
        } else if (typeof planetSelectionManager !== 'undefined') {
            planetSelectionManager.show();
        }
    },

    // Main menu
    quitToMainMenu() {
        this.leaveGameSession();

        const startScreen = document.getElementById('startScreen');
        if (startScreen) {
            startScreen.classList.add('hidden');
        }

        if (typeof startScreenManager !== 'undefined') {
            startScreenManager.returnToHub({ tab: 'play' });
        }

        if (typeof menuStateManager !== 'undefined') {
            if (typeof profileManager !== 'undefined' && profileManager.hasActiveProfile()) {
                menuStateManager.setScreen('home-station', { tab: 'play' });
            } else {
                menuStateManager.setScreen('start');
            }
        }
    },

    syncVictoryStatsFromLiveSources() {
        const lim = this.systemManager.getSubsystem('levelInfoManager')
            || (typeof levelInfoManager !== 'undefined' ? levelInfoManager : null);
        const liveScore = (typeof game !== 'undefined' && typeof game.score === 'number')
            ? game.score
            : (lim && lim.stats ? lim.stats.score : 0);
        let levelTime = 0;
        let enemiesKilled = 0;
        if (lim && lim.stats) {
            if (lim.stats.startTime) {
                lim.stats.levelTime = Math.floor((Date.now() - lim.stats.startTime) / 1000);
            }
            levelTime = lim.stats.levelTime || 0;
            enemiesKilled = lim.stats.enemiesKilled || 0;
            lim.stats.score = liveScore;
        }
        this.gameState.updateStats({
            score: liveScore || 0,
            levelTime: levelTime,
            enemiesKilled: enemiesKilled
        });
        return this.gameState.getStats();
    },

    updateVictoryStats() {
        const stats = this.syncVictoryStatsFromLiveSources();

        const scoreElement = document.getElementById('victoryScore');
        if (scoreElement) {
            scoreElement.textContent = String(stats.score || 0);
        }

        const timeElement = document.getElementById('victoryTime');
        if (timeElement) {
            const levelTime = stats.levelTime || 0;
            const minutes = Math.floor(levelTime / 60);
            const seconds = levelTime % 60;
            timeElement.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        }

        const enemiesElement = document.getElementById('victoryEnemies');
        if (enemiesElement) {
            enemiesElement.textContent = String(stats.enemiesKilled || 0);
        }

        // The fitted slot size stays across re-renders (a drop must not shrink and regrow the grids);
        // showVictoryOverlay resets it for a fresh screen.
        const lootList = document.getElementById('victoryLootList');
        if (lootList) {
            lootList.innerHTML = this.renderVictoryLootHtml();
        }

        const loadoutList = document.getElementById('victoryLoadoutList');
        if (loadoutList && this.renderVictoryLoadoutHtml) {
            loadoutList.innerHTML = this.renderVictoryLoadoutHtml();
        }
        const loadoutTitle = document.querySelector('#victoryLoadout .victory-loot-title span');
        if (loadoutTitle) loadoutTitle.textContent = 'INVENTORY';

        const victoryOverlay = document.getElementById('victoryOverlay');
        if (victoryOverlay && this.bindVictoryCargoDrag) {
            this.bindVictoryCargoDrag(victoryOverlay);
        }
        if (victoryOverlay && this.bindVictoryShipGridDrag) {
            this.bindVictoryShipGridDrag(victoryOverlay);
        }
        if (this.fitVictoryGrids) this.fitVictoryGrids();

        const creditsElement = document.getElementById('victoryLootCredits');
        if (creditsElement) {
            const credits = typeof profileManager !== 'undefined' && profileManager.getCredits
                ? profileManager.getCredits()
                : 0;
            creditsElement.textContent = credits + 'c';
        }

        // Pending found loot → sell value if left behind (right of this is the loot grid).
        const sellEl = document.getElementById('victoryLootSellValue');
        if (sellEl) {
            const total = this.getPendingCargoSellValue ? this.getPendingCargoSellValue() : 0;
            sellEl.textContent = total + 'c';
            const wrap = document.getElementById('victoryLootSell');
            if (wrap) wrap.classList.toggle('is-empty', total <= 0);
        }
    },

    /** Credits you'd get if every still-pending found part/blueprint were sold. */
    getPendingCargoSellValue() {
        if (typeof profileManager === 'undefined' || !profileManager.getActiveProfile) return 0;
        const profile = profileManager.getActiveProfile();
        if (!profile || !profile.cargo) return 0;
        let total = 0;
        const add = (bucket) => {
            Object.keys(bucket || {}).forEach((key) => {
                const n = Math.max(0, Math.round(Number(bucket[key]) || 0));
                if (n <= 0) return;
                const unit = profileManager.getCargoPartSellValue
                    ? profileManager.getCargoPartSellValue(key) : 0;
                total += unit * n;
            });
        };
        add(profile.cargo.parts);
        add(profile.cargo.blueprints);
        return Math.max(0, Math.round(total));
    },

    /** Remember an end screen so a page refresh lands on it again (menu-state/restore.js). */
    persistEndScreen(kind, extra) {
        if (typeof menuStateManager === 'undefined') return;
        const stats = this.gameState.getStats ? this.gameState.getStats() : {};
        menuStateManager.setScreen('endscreen', Object.assign({
            endKind: kind,
            levelId: this.getRestartLevelId(),
            endStats: { score: stats.score || 0, levelTime: stats.levelTime || 0, enemiesKilled: stats.enemiesKilled || 0 },
            endLoot: null
        }, extra || {}));
    },

    /**
     * Refresh on a victory / game-over screen: load the level (no match), put the
     * saved numbers back and show the same overlay again. Returns false if impossible.
     */
    restoreEndScreen(s) {
        if (!s || !s.levelId || (s.endKind !== 'victory' && s.endKind !== 'gameover')) return false;
        const gameContainer = document.querySelector('.game-container');
        if (gameContainer) gameContainer.style.display = 'flex';
        if (gameContainer) document.documentElement.classList.add('vf-game-shown');
        if (typeof window.viewportFit !== 'undefined' && window.viewportFit.update) window.viewportFit.update();
        if (!this.coreLevelManager.startLevel(s.levelId)) return false;
        const stats = s.endStats || {};
        const lim = this.systemManager.getSubsystem('levelInfoManager');
        if (typeof game !== 'undefined') game.score = stats.score || 0;
        if (lim && lim.stats) {
            lim.stats.score = stats.score || 0;
            lim.stats.levelTime = stats.levelTime || 0;
            lim.stats.enemiesKilled = stats.enemiesKilled || 0;
            lim.stats.startTime = null;
        }
        if (s.endKind === 'victory') {
            this.lastVictoryLoot = s.endLoot || null;
            this.showVictoryOverlay();
            if (typeof soundManager !== 'undefined' && soundManager.playVictory) {
                soundManager.playVictory();
            }
            const reopenShop = () => {
                if (typeof inStageShop === 'undefined' || !inStageShop.tryRestoreAfterVictoryBoot) return;
                if (inStageShop.tryRestoreAfterVictoryBoot()) return;
                if (s.issShopOpen && inStageShop.showFromVictory) {
                    inStageShop.showFromVictory();
                }
            };
            requestAnimationFrame(() => requestAnimationFrame(reopenShop));
        } else {
            const overlay = document.getElementById('gameOver');
            if (!overlay) return false;
            this.applyGameOverFaction(overlay, s.endLoot || {});
            overlay.classList.remove('hidden');
            if (typeof VFGameOverWreck !== 'undefined') VFGameOverWreck.start(overlay);
            if (typeof soundManager !== 'undefined' && soundManager.playGameOver) {
                soundManager.playGameOver();
            }
        }
        return true;
    },
});
