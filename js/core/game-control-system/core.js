"use strict";

/**
 * Game Control System
 * Handles game flow, level transitions, and game state changes
 */
class GameControlSystem {
    constructor(gameState, coreLevelManager, systemManager) {
        this.gameState = gameState;
        this.coreLevelManager = coreLevelManager;
        this.systemManager = systemManager;
        this.lastVictoryLoot = null;
        this._victoryLootPhase = false;
        this._victoryLootTimer = 0;
        this._victoryLootMinMs = 0;
        this._victoryStageMarked = false;
        this._victoryFinalizing = false;
    }

    /**
     * Every mission flies the profile's active hangar ship with its fitted
     * loadout. Paths like restart / next stage / page restore never picked a
     * ship, so the default hull ("Player Fighter", spread gun) or a stale
     * loadout could slip in.
     */
    ensureActiveHangarShip() {
        if (typeof graphicsManager === 'undefined' || !graphicsManager.setPlayerShipModel) return;
        const shipId = (typeof profileManager !== 'undefined' && profileManager.getActiveShipId)
            ? profileManager.getActiveShipId() : null;
        if (!shipId) return;
        // Always rebuild: the same hull id can carry an older loadout (weapon swapped in the hangar since).
        let ship = null;
        if (typeof homeStationUI !== 'undefined' && homeStationUI.getHangarShipModel) {
            ship = homeStationUI.getHangarShipModel(shipId);
        } else if (typeof shipConfigManager !== 'undefined' && shipConfigManager.getMergedModel) {
            ship = shipConfigManager.getMergedModel(shipId);
        }
        if (!ship) return;
        if (!ship.id) ship.id = shipId;
        if (!ship.type) ship.type = shipId;
        graphicsManager.setPlayerShipModel(ship);
    }

    // Game flow control
    startGame(levelId = 'mars') {
        // Combat systems live in deferred-combat.js — block until loaded.
        if (typeof window.vfCombatReady === 'function' && !window.vfCombatReady()) {
            if (typeof window.ensureVfCombat === 'function') {
                const self = this;
                const id = levelId;
                window.ensureVfCombat(function (err) {
                    if (err) {
                        console.error('[combat] bundle failed:', err);
                        return;
                    }
                    self.startGame(id);
                });
                return true;
            }
        }
        this.cancelVictoryLootPhase();
        this.ensureActiveHangarShip();
        if (typeof profileManager !== 'undefined' && profileManager.resetRunDrops) profileManager.resetRunDrops();

        if (typeof menuStateManager !== 'undefined') {
            // levelId lets a page refresh start the same match again
            menuStateManager.setScreen('ingame', { levelId: levelId, endKind: null, endStats: null, endLoot: null });
        }

        if (typeof soundManager !== 'undefined') {
            if (soundManager.markAudioUnlocked) soundManager.markAudioUnlocked();
            if (soundManager.ensureContext) soundManager.ensureContext();
            // Soft-leave hub sources only — do NOT hard-stop the tracker.
            // A hard stop made every stage boot restart the combat motif from
            // bar 1 (same DNA as the old intro fanfare), so it felt like the
            // fanfare kept coming back. setStageContext crossfades instead.
            if (typeof youtubeSoundtrackManager !== 'undefined') youtubeSoundtrackManager.stop();
            if (typeof localAudioManager !== 'undefined') {
                if (localAudioManager.fadeOut) localAudioManager.fadeOut();
                else localAudioManager.stop();
            }
        }

        // Always clear pause/settings overlays before combat HUD shows
        this.hideAllOverlays();

        // Hide start screen
        const startScreen = document.getElementById('startScreen');
        if (startScreen) {
            startScreen.classList.add('hidden');
        }

        // Hide StartScreenManager
        if (typeof startScreenManager !== 'undefined') {
            startScreenManager.hide();
        }

        // Show left HUD cluster (info panel + vitals)
        const leftCluster = document.getElementById('gameLeftCluster');
        if (leftCluster) {
            leftCluster.style.display = '';
        }

        const rightCluster = document.getElementById('gameRightCluster');
        if (rightCluster) {
            rightCluster.style.display = '';
        }

        // Show game container
        const gameContainer = document.querySelector('.game-container');
        if (gameContainer) {
            gameContainer.style.display = 'flex';
            document.documentElement.classList.add('vf-game-shown');
        }

        if (typeof window.viewportFit !== 'undefined' && window.viewportFit.update) {
            window.viewportFit.update();
        }

        // Set up the level (applies map size → canvas bitmap = full level)
        if (!this.coreLevelManager.startLevel(levelId)) {
            console.error('Failed to start level:', levelId);
            return false;
        }

        // Re-fit after HUD is visible so the full map stays in frame
        if (typeof window.viewportFit !== 'undefined' && window.viewportFit.update) {
            window.viewportFit.update();
        }

        if (typeof profileManager !== 'undefined' && profileManager.discover) {
            const pid = String(levelId || '').toLowerCase().split('-')[0];
            if (pid) profileManager.discover('planets', pid);
        }

        // Reset game state
        this.gameState.resetStats();
        this.gameState.startGame();
        if (typeof game !== 'undefined') {
            game.score = 0;
        }
        const lim = this.systemManager.getSubsystem('levelInfoManager');
        if (lim && lim.stats) {
            lim.stats.score = 0;
            lim.stats.enemiesKilled = 0;
            lim.stats.levelTime = 0;
            lim.stats.startTime = null;
            lim._timeString = '00:00';
        }

        if (typeof missionStartManager !== 'undefined') {
            missionStartManager.arm();
        }
        if (typeof playerManager !== 'undefined' && playerManager.reset) {
            playerManager.reset();
        }
        if (typeof bulletManager !== 'undefined' && bulletManager.reset) {
            bulletManager.reset();
        }
        if (typeof obstacleManager !== 'undefined' && obstacleManager.reset) {
            obstacleManager.reset();
        }
        if (typeof pickupManager !== 'undefined' && pickupManager.reset) {
            pickupManager.reset(true);
        }
        if (typeof inStageShop !== 'undefined' && inStageShop.close) {
            inStageShop.close();
        }
        if (typeof inStageShop !== 'undefined' && inStageShop.applyPending) {
            inStageShop.applyPending();
        }
        if (typeof explosionSystem !== 'undefined' && explosionSystem.clear) {
            explosionSystem.clear();
        }

        // Start all systems
        this.systemManager.startAll();

        // Initialize enemy manager, then run FIRE TO START → countdown → fly-in
        if (typeof enemyManager !== 'undefined') {
            enemyManager.init().then(() => {
                if (typeof missionStartManager !== 'undefined') {
                    missionStartManager.begin();
                }
            }).catch(error => {
                console.error('Failed to initialize enemy manager:', error);
                if (typeof missionStartManager !== 'undefined') {
                    missionStartManager.begin();
                }
            });
        } else if (typeof missionStartManager !== 'undefined') {
            missionStartManager.begin();
        }

        // Update level info (timer starts after fly-in via missionStartManager.complete)
        this.updateLevelInfo();

        if (typeof window.viewportFit !== 'undefined' && window.viewportFit.scheduleUpdate) {
            window.viewportFit.scheduleUpdate();
        }

        return true;
    }

    /** Id that restarts the current level (boss stages carry stageIndex = stages + 1, so use their boss id). */
    getRestartLevelId() {
        const currentLevel = this.coreLevelManager.getCurrentLevel();
        // Boss stages carry stageIndex = stages + 1, which parseLevelId would
        // clamp to the last regular stage — restart them by their boss id.
        return currentLevel && currentLevel.isBoss && currentLevel.planetId
            ? `${currentLevel.planetId}-boss`
            : currentLevel
            ? (currentLevel.planetId && Number.isFinite(Number(currentLevel.stageIndex))
                ? `${currentLevel.planetId}-${currentLevel.stageIndex}`
                : (currentLevel.id
                || currentLevel.levelId
                || currentLevel.stageId
                || currentLevel.planetId
                || 'mars-1'))
            : 'mars-1';
    }

    restartGame() {

        // Stop current game
        this.stopGame();

        // Hide victory overlay
        this.hideVictoryOverlay();

        const levelId = this.getRestartLevelId();

        return this.startGame(levelId);
    }

    stopGame() {
        this.cancelVictoryLootPhase();

        // Stop all systems
        this.systemManager.stopAll();

        // Stop game state
        this.gameState.stopGame();

        if (typeof missionStartManager !== 'undefined') {
            missionStartManager.cancel();
        }

        // Hide overlays
        this.hideAllOverlays();

    }

    pauseGame() {
        this.gameState.pauseGame();
        this.systemManager.pauseAll();
        this.showPauseOverlay();
    }

    resumeGame() {
        this.gameState.resumeGame();
        this.systemManager.resumeAll();
        this.hidePauseOverlay();
    }

    // Level transitions
    nextLevel() {
        if (typeof galaxyMapManager !== 'undefined'
            && galaxyMapManager._postAmbushFlight
            && galaxyMapManager.continueAfterAmbush) {
            const interrupted = galaxyMapManager._postAmbushFlight;
            this.stopGame();
            this.hideVictoryOverlay();
            galaxyMapManager._postAmbushFlight = null;
            this.showLevelSelection();
            if (interrupted && galaxyMapManager.resumeAfterAmbush) {
                galaxyMapManager.resumeAfterAmbush(interrupted);
            }
            return true;
        }
        const currentLevel = this.coreLevelManager.getCurrentLevel();
        if (!currentLevel) {
            return false;
        }

        const isAmbushLevel = [
            currentLevel.id,
            currentLevel.levelId,
            currentLevel.stageId,
            currentLevel.planetId
        ].some((value) => String(value || '').toLowerCase().indexOf('ambush_') === 0);
        if (isAmbushLevel) {
            if (typeof galaxyMapManager !== 'undefined' &&
                galaxyMapManager.continueAfterAmbush &&
                galaxyMapManager.continueAfterAmbush()) {
                this.hideVictoryOverlay();
                if (this.gameState && this.gameState.resumeGame) this.gameState.resumeGame();
                if (this.systemManager && this.systemManager.resumeAll) this.systemManager.resumeAll();
                return true;
            }
            this.showLevelSelection();
            return false;
        }

        // Boss down = planet cleared: back to the map, never auto-start the next planet.
        if (currentLevel.isBoss) {
            this.showLevelSelection();
            return true;
        }

        // Same id the victory "BOSS ROOM" / "NEXT STAGE" label uses — never fall
        // back to level.name (e.g. "MARS — STAGE 2/3"), which fails parseLevelId
        // and wrongly opens planet select instead of the boss.
        const currentId = (typeof this.getVictoryCurrentLevelId === 'function'
            ? this.getVictoryCurrentLevelId()
            : null)
            || (currentLevel.planetId && Number.isFinite(Number(currentLevel.stageIndex))
                ? `${currentLevel.planetId}-${currentLevel.isBoss ? 'boss' : currentLevel.stageIndex}`
                : (currentLevel.id
                    || currentLevel.levelId
                    || currentLevel.stageId
                    || currentLevel.planetId
                    || currentLevel.background));
        const meta = currentId && typeof this.coreLevelManager.getNextLevelMeta === 'function'
            ? this.coreLevelManager.getNextLevelMeta(currentId)
            : null;
        const nextLevelId = (meta && meta.id)
            || (currentId && this.coreLevelManager.getNextLevel(currentId))
            || null;
        if (!nextLevelId) {
            this.showLevelSelection();
            return false;
        }

        this.stopGame();
        this.hideVictoryOverlay();
        return this.startGame(nextLevelId);
    }

    previousLevel() {
        const currentLevel = this.coreLevelManager.getCurrentLevel();
        if (!currentLevel) return false;

        const prevLevelId = this.coreLevelManager.getPreviousLevel(currentLevel.id);
        if (!prevLevelId) {
            return false;
        }

        return this.startGame(prevLevelId);
    }

    // Game over handling
    gameOver() {
        // Lost a flight ambush: back to the last station (see showLevelSelection).
        if (typeof galaxyMapManager !== 'undefined' && galaxyMapManager._postAmbushFlight) {
            galaxyMapManager._ambushLost = true;
        }

        this.gameState.stopGame();
        this.showGameOverOverlay();

        // Hide level info panel
        const levelInfoManager = this.systemManager.getSubsystem('levelInfoManager');
        if (levelInfoManager) {
            levelInfoManager.endLevel();
        }

        // Play game over sound
        if (typeof soundManager !== 'undefined') {
            // playGameOver clears combat context and crossfades into the defeat motif.
            soundManager.playGameOver();
        }
    }

    playerWins() {
        if (typeof galaxyMapManager !== 'undefined') galaxyMapManager._ambushLost = false;
        if (this._victoryLootPhase || this._victoryFinalizing) return;
        this.beginVictoryLootPhase();
    }

    cancelVictoryLootPhase() {
        this._victoryLootPhase = false;
        this._victoryLootTimer = 0;
        this._victoryLootMinMs = 0;
        this._victoryStageMarked = false;
        this._victoryFinalizing = false;
        if (typeof pickupManager !== 'undefined' && pickupManager.endLootPhase) {
            pickupManager.endLootPhase();
        }
        if (typeof enemyManager !== 'undefined') {
            enemyManager.spawnFrozen = false;
        }
    }
}
