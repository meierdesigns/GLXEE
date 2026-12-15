"use strict";

// HomeStationUI methods: MISSION LOG tab.
// MAIN QUEST = start-profile story chain. SIDE QUESTS = accepted at stations,
// planets, or the hangar board. Offers depend on where the ship is docked.
extendClass(HomeStationUI, {
    renderMissionsTab(profile) {
        const pm = typeof profileManager !== 'undefined' ? profileManager : null;
        const log = pm && pm.getMissionLog ? pm.getMissionLog(profile) : { main: null, side: [], active: null, currentMain: null };
        const offers = pm && pm.getSideQuestOffers ? pm.getSideQuestOffers(profile) : [];
        const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const icon = (key, size) => this.iconHtml(key, size || 28, 'hs-pixel', false);
        const active = log.active;
        const pending = active && active.completed ? active : null;
        const KINDS = { planet: ['PLANET', 'menuPlanets'], find_planet: ['LOCATE', 'navCompass'], station: ['STATION', 'hsStation'], find_galaxy: ['GALAXY', 'navMap'] };
        const TYPES = { PATROL: ['navShield', '#4ad8ff'], ESCORT: ['hsCargo', '#ffd24a'], LIBERATE: ['navSword', '#ff5d5d'] };
        const DIFF = { EASY: '#6dff8a', NORMAL: '#4ad8ff', HARD: '#ffb13c', EXPERT: '#ff5d5d', NIGHTMARE: '#c88cff' };
        const STATE = { done: ['✓', 'DONE'], ready: ['★', 'REWARD READY'], active: ['▶', 'IN PROGRESS'], open: ['●', 'ACCEPTED'], offer: ['+', 'AVAILABLE'], locked: ['🔒', 'LOCKED'] };
        const targetText = (m) => {
            if (m.targetKind === 'station') return m.stationName || m.planetName || 'STATION';
            if (m.targetKind === 'find_galaxy') return m.galaxyName || 'UNKNOWN GALAXY';
            return m.planetName || m.objective || String(m.planetId || '').toUpperCase();
        };
        const rewardHtml = (reward) => this.renderMissionReward(reward, 20);
        const diffChip = (d) => {
            const key = String(d || '').toUpperCase();
            return key ? `<span class="vfm-chip" style="--c:${DIFF[key] || '#9aa0ac'}">${esc(key)}</span>` : '';
        };
        // What the player actually has to do. Only the tracked mission counts when a stage is cleared.
        const todo = (m, state, step) => {
            const where = m.planetName || String(m.planetId || '').toUpperCase() || targetText(m);
            const goal = {
                planet: `Press LAUNCH, pick ${where} on the map and clear one stage there.`,
                station: `Clear one stage on ${where} – the planet of station ${m.stationName || targetText(m)}.`,
                find_planet: `Explore the map until ${where} shows up, then clear one stage there.`,
                find_galaxy: `Warp to ${m.galaxyName || 'the target galaxy'} (needs a better warp drive: UPGRADE → DRIVE), then clear one stage there.`
            }[m.targetKind || 'planet'] || `Clear one stage on ${where}.`;
            return {
                done: 'Completed and paid.',
                ready: 'Done! Press CLAIM to get the reward' + (step ? ' and unlock the next step.' : '.'),
                active: goal,
                open: 'Press TRACK first, then: ' + goal,
                offer: 'Press ACCEPT, then: ' + goal,
                locked: 'Unlocks when you have claimed step ' + (step - 1) + '.'
            }[state];
        };
        const card = (m, state, actions, extra, step) => {
            const kind = KINDS[m.targetKind] || KINDS.planet;
            const [mark, label] = STATE[state];
            return `<article class="vfm-card is-${state}">` +
                `<span class="vfm-mark" aria-hidden="true">${mark}</span>` +
                `<span class="vfm-kind">${icon(kind[1], 40)}</span>` +
                `<div class="vfm-info">` +
                `<strong>${esc(m.name)}</strong>` +
                `<span class="vfm-target">${kind[0]} · ${esc(targetText(m))}</span>` +
                `<span class="vfm-todo">${esc(todo(m, state, step))}</span>` +
                `<span class="vfm-tags"><span class="vfm-state">${label}</span>${extra || ''}${diffChip(m.difficulty)}</span>` +
                `</div>` +
                (m.reward && state !== 'done' ? `<div class="vfm-reward">${rewardHtml(m.reward)}</div>` : '<div></div>') +
                `<div class="vfm-actions">${actions || ''}</div></article>`;
        };
        // A reward that is still waiting would be overwritten by tracking something else.
        const lock = pending ? ' disabled title="Claim your reward first"' : '';
        const typeChip = (t) => {
            const [ic, color] = TYPES[String(t || '').toUpperCase()] || TYPES.PATROL;
            return `<span class="vfm-chip" style="--c:${color}">${icon(ic, 16)}${esc(String(t || 'SIDE').toUpperCase())}</span>`;
        };

        const claimHtml = pending
            ? `<section class="vfm-claim">` +
              `<span class="vfm-claim-icon">${icon('navTrophy', 64)}</span>` +
              `<div class="vfm-info"><strong>REWARD READY</strong><span class="vfm-target">${esc(pending.name || pending.type || 'MISSION')} COMPLETED</span></div>` +
              `<div class="vfm-reward">${this.renderMissionReward(pending.reward, 32)}</div>` +
              `<button type="button" class="action-button vfm-claim-btn" data-log-claim-reward data-nav-item>CLAIM</button></section>`
            : '';

        // —— MAIN QUEST ——
        const missions = (log.main && log.main.missions) || [];
        const idx = Math.max(0, Number(log.main && log.main.missionIndex) || 0);
        const stepState = (m, i) => {
            if (m.done || i < idx) return 'done';
            if (i > idx) return 'locked';
            if (pending && pending.storyMissionId === m.id) return 'ready';
            return active && active.main ? 'active' : 'open';
        };
        const doneCount = missions.filter((m, i) => stepState(m, i) === 'done').length;
        const bar = missions.map((m, i) => `<i class="is-${stepState(m, i)}"><span>${i + 1}. ${esc(m.name)}</span></i>`).join('');
        const steps = missions.map((m, i) => {
            const state = stepState(m, i);
            const track = i === idx && state === 'open'
                ? `<button type="button" class="action-button hs-line-action" data-log-track-main data-nav-item${lock}>TRACK</button>` : '';
            return card(Object.assign({}, m, state === 'active' && active ? { reward: active.reward } : null), state, track,
                `<span class="vfm-step">STEP ${i + 1}</span>`, i + 1);
        }).join('');
        const cur = log.currentMain;
        const mainHtml = missions.length
            ? `<section class="vfm-block"><header class="vfm-head">${icon('navFlag', 32)}<h4>${esc(log.main.title)}</h4>` +
              `<span class="vfm-count">${doneCount} OF ${missions.length} STEPS DONE</span></header>` +
              `<p class="vfm-hint">Your story. Finish the steps in order: clear the target, then claim the reward here.</p>` +
              `<div class="vfm-bar">${bar}</div>` +
              `<div class="vfm-list">${steps}</div></section>`
            : `<section class="vfm-block"><header class="vfm-head">${icon('navFlag', 32)}<h4>MAIN QUEST</h4></header>` +
              `<p class="vfm-hint">No story path on this pilot — start a new profile to pick one.</p></section>`;

        // —— SIDE QUESTS (accepted) ——
        const side = log.side || [];
        const sideRows = side.map((q) => {
            const focus = !!(active && active.sideId === q.id);
            const state = focus ? (pending ? 'ready' : 'active') : 'open';
            const actions = (focus ? '' : `<button type="button" class="action-button hs-line-action" data-log-track-side="${esc(q.id)}" data-nav-item${lock}>TRACK</button>`) +
                (state === 'ready' ? '' : `<button type="button" class="action-button secondary hs-line-action" data-log-abandon-side="${esc(q.id)}" data-nav-item title="Abandon">✕</button>`);
            return card(q, state, actions, typeChip(q.type));
        }).join('');
        const sideHtml = `<section class="vfm-block"><header class="vfm-head">${icon('navScroll', 32)}<h4>SIDE QUESTS</h4>` +
            `<span class="vfm-count">${side.length}/5</span></header>` +
            `<p class="vfm-hint">Extra jobs. Only the one you TRACK counts when you clear a stage.</p>` +
            `<div class="vfm-list">${sideRows || this.emptyHtml('navScroll', 'NO SIDE QUESTS ACCEPTED')}</div></section>`;

        // —— OFFERS at current location ——
        const loc = pm && pm.getShipLocation ? pm.getShipLocation(pm.getCurrentGalaxyId(profile), profile) : null;
        const locLabel = loc ? (loc.kind === 'post' ? 'STATION OFFERS' : 'PLANET OFFERS') : 'BOARD OFFERS';
        const offerRows = offers.map((o) => card(o, 'offer',
            `<button type="button" class="action-button hs-line-action" data-log-accept="${esc(o.id)}" data-nav-item${lock}>ACCEPT</button>`,
            typeChip(o.type))).join('');
        const offersHtml = `<section class="vfm-block"><header class="vfm-head">${icon('hsExplore', 32)}<h4>${locLabel}</h4>` +
            `<span class="vfm-count">${offers.length}</span></header>` +
            `<div class="vfm-list">${offerRows || this.emptyHtml('navScroll', 'NO OFFERS HERE')}</div></section>`;

        return `<div class="hs-section hs-panel hs-missions-root hs-mission-log">` +
            `${this.panelTitle('hsExplore', 'MISSIONS')}` +
            `<p class="hs-muted hs-hint">${Number(profile.missionsCompleted) || 0} missions completed.</p>` +
            `<div class="hs-tab-fill hs-log-body">${claimHtml}${mainHtml}${sideHtml}${offersHtml}</div>` +
            `</div>`;
    },

    /** Bounty chips (+amount), not a cost grid — nothing here is "short". */
    renderMissionReward(reward, iconSize) {
        return `<span class="hs-cost-grid hs-mission-bounty">` + Object.keys(reward || {}).map((id) =>
            `<span class="hs-cost-cell hs-res-${id}" title="${String(id).toUpperCase()}">` +
            `<span class="hs-cost-icon">${this.iconHtml(this.resourceIconKey(id), iconSize || 20, 'hs-pixel hs-pixel-' + (iconSize || 20))}</span>` +
            `<span class="hs-cost-amt">+${reward[id]}</span></span>`
        ).join('') + `</span>`;
    },

    bindMissionEvents() {
        if (!this.overlay || typeof profileManager === 'undefined') return;
        const pm = profileManager;
        this.overlay.querySelectorAll('[data-log-claim-reward]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const active = pm.getMissionLog().active;
                const result = active && (active.main || active.side || active.story)
                    ? pm.claimMissionLogReward() : pm.claimMissionReward();
                if (!result) {
                    this.playButtonResult(btn, false, 'NO REWARD READY');
                    return;
                }
                this.statusMsg = 'MISSION REWARD CLAIMED';
                this.createUI();
            });
        });
        this.overlay.querySelectorAll('[data-log-accept]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const res = pm.acceptSideQuest(btn.getAttribute('data-log-accept'));
                if (!res || res.ok === false) {
                    this.playButtonResult(btn, false, (res && res.reason) || 'NOT AVAILABLE');
                    return;
                }
                this.statusMsg = 'SIDE QUEST ACCEPTED';
                this.createUI();
            });
        });
        this.overlay.querySelectorAll('[data-log-abandon-side]').forEach((btn) => {
            btn.addEventListener('click', () => {
                pm.abandonSideQuest(btn.getAttribute('data-log-abandon-side'));
                this.statusMsg = 'SIDE QUEST ABANDONED';
                this.createUI();
            });
        });
        this.overlay.querySelectorAll('[data-log-track-main]').forEach((btn) => {
            btn.addEventListener('click', () => {
                pm.trackMainQuest();
                this.statusMsg = 'MAIN QUEST TRACKED';
                this.createUI();
            });
        });
        this.overlay.querySelectorAll('[data-log-track-side]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-log-track-side');
                const log = pm.getMissionLog();
                const entry = (log.side || []).find((s) => s.id === id);
                if (entry) pm.focusMission(entry, { side: true });
                pm.save();
                this.statusMsg = 'SIDE QUEST TRACKED';
                this.createUI();
            });
        });
    },
});

// Redraw the open mission log as soon as a mission changes (stage cleared, reward paid).
['resolveMissionCompletion', 'completeMissionFor', 'claimMissionLogReward', 'claimMissionReward'].forEach((name) => {
    if (typeof ProfileManager === 'undefined') return;
    const base = ProfileManager.prototype[name];
    if (typeof base !== 'function') return;
    ProfileManager.prototype[name] = function (...args) {
        const result = base.apply(this, args);
        if (result) setTimeout(() => {
            if (typeof homeStationUI !== 'undefined' && homeStationUI.tab === 'missions'
                && homeStationUI.overlay && homeStationUI.overlay.offsetWidth) homeStationUI.createUI();
        });
        return result;
    };
});
