"use strict";

// MenuStateManager methods, split from menu-state.js.
extendClass(MenuStateManager, {
    /**
     * Restore UI after boot. Returns true if a non-default menu was opened.
     */
    restore() {
        const s = this.state;
        if (s && s.screen === 'ingame' && s.levelId && typeof game !== 'undefined' && game.startGame) {
            // Refresh during a match: the same match starts again
            this.hideStartShell();
            if (game.startGame(s.levelId)) return true;
        }
        if (s && s.screen === 'endscreen' && typeof game !== 'undefined' && game.gameControl) {
            // Refresh on a victory / game-over screen: show it again
            this.hideStartShell();
            if (game.gameControl.restoreEndScreen(s)) return true;
        }
        if (!s || !s.screen || s.screen === 'ingame' || s.screen === 'endscreen' || s.screen === 'start') {
            if (s && (s.screen === 'ingame' || s.screen === 'endscreen')) {
                this.setScreen('start');
            }
            return false;
        }

        switch (s.screen) {
            case 'planet-viewer':
                if (this.restoreViewer(
                    typeof planetViewerUI !== 'undefined' ? planetViewerUI : null,
                    { planetId: s.planet || 'mars' },
                    'planets'
                )) return true;
                break;
            case 'enemy-viewer':
                if (this.restoreViewer(
                    typeof enemyViewerUI !== 'undefined' ? enemyViewerUI : null,
                    { enemyType: s.enemyType || 'enemyBasic' },
                    'enemies'
                )) return true;
                break;
            case 'planet-editor':
                if (typeof planetEditorUI !== 'undefined') {
                    if (typeof startScreenManager !== 'undefined') {
                        startScreenManager.show({ skipPersist: true });
                    }
                    planetEditorUI.returnTo = s.returnTo || null;
                    planetEditorUI.show(s.planet || 'mars', s.tab || 'background', true);
                    return true;
                }
                break;
            case 'enemy-editor':
                if (typeof enemyEditorUI !== 'undefined') {
                    if (typeof startScreenManager !== 'undefined') {
                        startScreenManager.show({ skipPersist: true });
                    }
                    enemyEditorUI.returnTo = s.returnTo || null;
                    enemyEditorUI.show(s.enemyType || 'enemyBasic', s.tab || 'stats', true);
                    return true;
                }
                break;
            case 'ship-viewer':
                if (this.restoreViewer(
                    typeof shipViewerUI !== 'undefined' ? shipViewerUI : null,
                    { shipId: s.shipId || 'player' },
                    'ships'
                )) return true;
                break;
            case 'ship-editor':
                if (typeof shipEditorUI !== 'undefined') {
                    if (typeof startScreenManager !== 'undefined') {
                        startScreenManager.show({ skipPersist: true });
                    }
                    shipEditorUI.returnTo = s.returnTo || null;
                    shipEditorUI.show(s.shipId || 'player', s.tab || 'stats', true);
                    return true;
                }
                break;
            case 'ability-viewer':
                if (this.restoreViewer(
                    typeof abilityViewerUI !== 'undefined' ? abilityViewerUI : null,
                    { abilityId: s.abilityId || 'player_control' },
                    'abilities'
                )) return true;
                break;
            case 'weapon-viewer':
                if (this.restoreViewer(
                    typeof weaponViewerUI !== 'undefined' ? weaponViewerUI : null,
                    { weaponId: s.weaponId || 'laser' },
                    'weapons'
                )) return true;
                break;
            case 'defense-viewer':
                if (this.restoreViewer(
                    typeof defenseViewerUI !== 'undefined' ? defenseViewerUI : null,
                    { defenseId: s.defenseId || 'heavy_armor' },
                    'defenses'
                )) return true;
                break;
            case 'explosion-viewer':
                if (this.restoreViewer(
                    typeof explosionViewerUI !== 'undefined' ? explosionViewerUI : null,
                    { explosionId: s.explosionId || 'default' },
                    'explosions'
                )) return true;
                break;
            case 'faction-viewer':
                if (this.restoreViewer(
                    typeof factionViewerUI !== 'undefined' ? factionViewerUI : null,
                    { factionId: s.factionId || 'terran' },
                    'factions'
                )) return true;
                break;
            case 'event-viewer':
                if (this.restoreViewer(
                    typeof eventViewerUI !== 'undefined' ? eventViewerUI : null,
                    { eventId: s.eventId || 'repair' },
                    'events'
                )) return true;
                break;
            case 'ability-editor':
                if (typeof abilityEditorUI !== 'undefined') {
                    if (typeof startScreenManager !== 'undefined') {
                        startScreenManager.show({ skipPersist: true });
                    }
                    abilityEditorUI.returnTo = s.returnTo || null;
                    abilityEditorUI.show(s.abilityId || 'player_control', true);
                    return true;
                }
                break;
            case 'shot-behavior-editor':
                if (typeof shotBehaviorEditorUI !== 'undefined') {
                    if (typeof startScreenManager !== 'undefined') {
                        startScreenManager.show({ skipPersist: true });
                    }
                    shotBehaviorEditorUI.returnTo = s.returnTo || null;
                    shotBehaviorEditorUI.show(s.weaponId || 'laser', true);
                    return true;
                }
                break;
            case 'settings':
                if (typeof startScreenManager !== 'undefined') {
                    startScreenManager.showSettings = true;
                    startScreenManager.showCredits = false;
                    if (typeof profileManager !== 'undefined' && profileManager.hasActiveProfile()
                        && typeof homeStationUI !== 'undefined') {
                        this.hideStartShell();
                        homeStationUI.show({
                            skipPersist: true,
                            tab: s.tab || 'station',
                            shopCategory: s.shopCategory || 'ships'
                        });
                        startScreenManager.show({
                            asOverlay: true,
                            showSettings: true,
                            skipPersist: true
                        });
                    } else {
                        startScreenManager.show({ skipPersist: true, forceMenu: true });
                    }
                    return true;
                }
                break;
            case 'theme-editor':
                if (typeof themeEditorUI !== 'undefined') {
                    this.hideStartShell();
                    themeEditorUI.show({
                        paletteId: s.palette || null,
                        returnToSettings: true,
                        skipPersist: true
                    });
                    return true;
                }
                break;
            case 'asset-gen': {
                const openAssetGen = () => {
                    if (typeof assetGenUI === 'undefined') return false;
                    if (typeof startScreenManager !== 'undefined') {
                        if (s.returnToSettings !== false) {
                            startScreenManager.showSettings = true;
                            startScreenManager.showCredits = false;
                        }
                        if (typeof profileManager !== 'undefined' && profileManager.hasActiveProfile()
                            && typeof homeStationUI !== 'undefined') {
                            this.hideStartShell();
                            homeStationUI.show({ skipPersist: true });
                        } else {
                            startScreenManager.show({ skipPersist: true, forceMenu: true });
                        }
                    }
                    assetGenUI.show({
                        typeId: s.typeId === 'factionShip' ? 'faction' : (s.typeId && s.typeId !== 'mount' ? s.typeId : 'weapon'),
                        selectedId: s.selectedId || null,
                        mainTab: s.mainTab || 'library',
                        returnToSettings: s.returnToSettings !== false,
                        factionCategory: s.factionCategory || null,
                        skipPersist: true
                    });
                    return true;
                };
                if (openAssetGen()) return true;
                // Editors bundle still loading — open once it lands (don't wipe menu state).
                if (typeof window.ensureVfEditors === 'function') {
                    window.ensureVfEditors(() => { openAssetGen(); });
                    return true;
                }
                break;
            }
            case 'credits':
                if (typeof startScreenManager !== 'undefined') {
                    startScreenManager.showCredits = true;
                    startScreenManager.showSettings = false;
                    if (typeof profileManager !== 'undefined' && profileManager.hasActiveProfile()
                        && typeof homeStationUI !== 'undefined') {
                        this.hideStartShell();
                        homeStationUI.show({
                            skipPersist: true,
                            tab: s.tab || 'station',
                            shopCategory: s.shopCategory || 'ships'
                        });
                        startScreenManager.show({
                            asOverlay: true,
                            showCredits: true,
                            skipPersist: true
                        });
                    } else {
                        startScreenManager.show({ skipPersist: true, forceMenu: true });
                    }
                    return true;
                }
                break;
            case 'home-station':
                if (typeof homeStationUI !== 'undefined') {
                    this.hideStartShell();
                    homeStationUI.show({
                        skipPersist: true,
                        tab: s.tab || 'station',
                        menuTab: s.menuTab || null,
                        shopCategory: s.shopCategory || 'ships',
                        shopFilter: s.shopFilter,
                        shopSort: s.shopSort,
                        shopResourceQty: s.shopResourceQty,
                        componentType: s.componentType || null,
                        componentId: s.componentId || null,
                        onClose: () => {
                            if (typeof startScreenManager !== 'undefined') {
                                startScreenManager.returnToHub();
                            }
                        }
                    });
                    // Refresh inside the create-profile / pilot flow: back to the same step.
                    if (s.pstation && s.pmode === 'create' && typeof startScreenManager !== 'undefined'
                        && typeof profileSelectionManager !== 'undefined') {
                        const psm = profileSelectionManager;
                        profileSelectionManager._restoreSeed = s;
                        startScreenManager.openProfileCreate(s.pfaction);
                        psm.createStep = s.pstep || 'faction';
                        if (s.pfaction) psm.pendingFaction = s.pfaction;
                        psm._pilotName = s.pname || '';
                        if (s.pstart) psm._startOpts = s.pstart;
                        psm.createUI();
                    }
                    return true;
                }
                break;
            case 'galaxyMap':
            case 'combined':
                // Map lives in Home Station PLAY tab — never restore the old fullscreen modal.
                if (typeof homeStationUI !== 'undefined') {
                    this.hideStartShell();
                    this.setScreen('home-station', { tab: 'play' });
                    homeStationUI.show({
                        skipPersist: true,
                        tab: 'play',
                        onClose: () => {
                            if (typeof startScreenManager !== 'undefined') {
                                startScreenManager.returnToHub();
                            }
                        }
                    });
                    return true;
                }
                break;
            case 'onboarding':
                // Legacy first-run screen → unified Profile Selection create wizard.
                this.hideStartShell();
                if (typeof startScreenManager !== 'undefined' && startScreenManager.openProfileCreate) {
                    startScreenManager.openProfileCreate(s && s.pfaction);
                    return true;
                }
                if (typeof onboardingManager !== 'undefined') {
                    onboardingManager.show({
                        onComplete: () => {
                            if (typeof startScreenManager !== 'undefined') {
                                startScreenManager.returnToHub();
                            }
                        }
                    });
                    return true;
                }
                break;
            case 'profiles':
                // LOAD / pilot list: reopen the embedded profile page in the start screen
                if (typeof startScreenManager !== 'undefined') {
                    if (typeof profileSelectionManager !== 'undefined' && s.pmode === 'create') profileSelectionManager._restoreSeed = s;   // first build already in the saved step / faction
                    startScreenManager.show({ skipPersist: true, forceMenu: true });
                    startScreenManager.showSettings = false;
                    startScreenManager.showCredits = false;
                    startScreenManager._profilesThenStart = true;
                    startScreenManager.showProfiles = true;
                    startScreenManager.createStartScreenUI();
                    // Back into an unfinished New Pilot flow (faction / name step).
                    const psm = typeof profileSelectionManager !== 'undefined' ? profileSelectionManager : null;
                    if (psm && psm.isVisible && s.pmode === 'create') {
                        psm.mode = 'create';
                        psm._createOnly = !!s.pcreateOnly;
                        psm.createStep = s.pstep || 'faction';
                        if (s.pfaction) psm.pendingFaction = s.pfaction;
                        psm._pilotName = s.pname || '';
                        if (s.pstart) psm._startOpts = s.pstart;
                        psm.createUI();
                    }
                    return true;
                }
                break;
            case 'ships':
                if (typeof playerSelectionManager !== 'undefined') {
                    this.hideStartShell();
                    playerSelectionManager.show();
                    return true;
                }
                break;
            case 'planets':
                if (typeof planetSelectionManager !== 'undefined') {
                    this.hideStartShell();
                    planetSelectionManager.show();
                    return true;
                }
                break;
            default:
                break;
        }
        return false;
    },
});

// Reload: reopen the editor that was open (DevMode only), as soon as the game can open it.
(() => {
    let action = null;
    try { action = localStorage.getItem('vf_open_editor_v1'); } catch (e) { action = null; }
    if (action === 'musicEditor') action = 'soundtrackEditor'; // removed editor, now part of the soundtrack editor
    if (!action) return;
    let userActed = false, note = null;
    ['pointerdown', 'keydown'].forEach((type) => window.addEventListener(type, () => { userActed = true; }, { capture: true, once: true }));
    const drop = () => { if (note) note.remove(); note = null; };
    const isOpen = (scope) => {
        const open = scope.openEditorActions ? scope.openEditorActions() : [];
        return open.indexOf(action) >= 0 || (action === 'assetGen' && open.some((a) => a === 'faceEditor' || /^assetGen/.test(a)));
    };
    const started = Date.now();
    let asked = 0;
    const tick = () => {
        // Give up after 20 s, and never fight the user.
        if (userActed || Date.now() - started > 20000) { drop(); return; }
        const scope = window.vfFitScope;
        const dev = typeof startScreenManager !== 'undefined' && startScreenManager.devMode;
        if (!note && dev && document.body) {
            // Something to see right away instead of an unexplained wait.
            note = document.createElement('div');
            note.textContent = 'OPENING EDITOR …';
            note.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:2147483000;padding:8px 16px;'
                + 'font:700 13px monospace;letter-spacing:.1em;color:#ffd28a;background:#101a26;border:1px solid #ffb23c;pointer-events:none';
            document.body.appendChild(note);
        }
        if (dev && scope && scope.runToolsAction && typeof window.ensureVfEditors === 'function') {
            if (isOpen(scope)) drop();
            // Retry now and then: the regular screen restore can still close it during boot.
            else if (Date.now() - asked > 1500) { asked = Date.now(); scope.runToolsAction(action); }
        }
        if (Date.now() - started < 8000 || note) setTimeout(tick, 100);
    };
    tick();
})();
