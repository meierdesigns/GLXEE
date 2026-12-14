"use strict";

// ProfileSelectionManager members, continued from core-part3.js (kept under ~500 lines per file).
// Final STORY step: pick one of 1–3 story paths offered by the selected start
// profile. Planets are assigned from the start cluster; the pilot does not
// pick a planet here.
extendClass(ProfileSelectionManager, {
    /** Pixel icon (mask-tinted like kit icons). */
    storyIconHtml(iconKey, size) {
        const key = iconKey || 'kitStandardIssue';
        const px = size || 96;
        const m = typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml
            ? /src="([^"]+)"/.exec(iconRenderer.imgHtml(key, px, 'hs-pixel') || '') : null;
        return m ? `<i class="profile-story-ico" style="--pk-img:url('${m[1]}')" aria-hidden="true"></i>` : '';
    },

    renderMissionStepHtml() {
        const o = this._startOpts || {};
        const kit = this.currentKit();
        const kitIcon = kit.icon || 'kitStandardIssue';
        const paths = this.currentStoryPaths();
        const path = this.currentStoryPath();
        const storyBlurb = (p) => (typeof VFStoryDialogue !== 'undefined' && VFStoryDialogue.plainBlurb)
            ? VFStoryDialogue.plainBlurb(p)
            : String((p && p.blurb) || '');
        const gid = String(o.galaxy || '').toLowerCase();
        const bound = this.bindStoryMissionsToPlanets(path, gid);
        // Keep a start planet for applyStartOptions (first story mission's planet).
        o.missionPlanetId = (bound[0] && bound[0].planetId) || o.missionPlanetId || null;
        const n = Math.max(1, paths.length);
        const sg = window.vfStoryGoals;
        const tone = (p) => (sg ? sg.theme(p.id) : { color: 'var(--color-primary)', label: '' });
        const gi = (stat, color) => (sg ? sg.icon(stat, color || 'currentColor', 18) : '');
        const res = (id) => (typeof iconRenderer !== 'undefined' && iconRenderer.imgHtml
            ? iconRenderer.imgHtml('res' + id.charAt(0).toUpperCase() + id.slice(1), 20, 'hs-pixel') || '' : '');
        const prizes = sg ? sg.rewards(path.id, { faction: this.pendingFaction, kit: kit.id, galaxy: gid }) : {};
        const pathList = paths.map((p) => `
            <button type="button" class="profile-story-card${p.id === path.id ? ' selected' : ''}"
                data-story-id="${p.id}" style="--story-color:${tone(p).color}" tabindex="-1" title="${storyBlurb(p)}">
                <span class="profile-story-card-art">${this.storyIconHtml(p.icon, 96)}</span>
                <span class="profile-story-card-text">
                    <span class="profile-story-card-title">${p.title}</span>
                    <span class="profile-story-card-meta">${gi('missions')}${(p.missions || []).length} MISSION${(p.missions || []).length === 1 ? '' : 'S'} · ${tone(p).label}</span>
                    <span class="profile-story-card-blurb">${storyBlurb(p)}</span>
                </span>
            </button>`).join('');
        const kindLabel = (m) => {
            const k = String(m.targetKind || 'planet');
            if (k === 'station') return 'STATION';
            if (k === 'find_planet') return 'LOCATE';
            if (k === 'find_galaxy') return 'GALAXY';
            return 'PLANET';
        };
        const targetLabel = (m) => {
            if (m.targetKind === 'station') return m.stationName || m.planetName || 'STATION';
            if (m.targetKind === 'find_galaxy') return m.galaxyName || 'UNKNOWN GALAXY';
            return m.planetName || m.objective || 'TARGET';
        };
        const first = bound[0];
        const last = bound[bound.length - 1];
        let rw = first && first.planetId && typeof profileManager !== 'undefined' && profileManager.getMissionReward
            ? (profileManager.getMissionReward(gid, first.planetId, false) || {}).reward : null;
        if (rw && sg) rw = sg.missionReward(rw);
        const rewardText = Object.keys(rw || {}).map((id) => {
            const part = id.indexOf('part:') === 0, name = id.replace(/^part:weapon:/, '').replace(/_/g, ' ').toUpperCase();
            const art = part ? gi('buys', '#ffd35a') : res(id);
            return `<span title="${name}">+${rw[id]} ${art} ${id === 'credits' ? '' : name}</span>`;
        }).join('');
        const firstHtml = first ? `
            <div class="profile-story-first" title="${first.hint || first.objective || ''}">
                <span class="profile-story-sec-label">${gi('missions', '#ffd35a')}FIRST MISSION</span>
                <b class="profile-story-first-name">${first.name}</b>
                <small>${gi(first.targetKind === 'station' ? 'docks' : 'planets', '#5ad1ff')}${kindLabel(first)} · ${targetLabel(first)}${first.difficulty ? ' · ' + String(first.difficulty).toUpperCase() : ''}</small>
                ${rewardText ? `<span class="profile-story-reward"><i>REWARD</i>${rewardText}</span>` : ''}
                ${first.objective || first.hint ? `<span class="profile-story-first-text">${gi('travels', '#5ad1ff')}${first.objective || first.hint}</span>` : ''}
            </div>` : '<div class="profile-story-first is-empty">NO MISSIONS ON THIS PATH.</div>';
        const goalHtml = `
            <div class="profile-story-goal">
                <span class="profile-story-sec-label">${gi('stages')}GOALS</span>
                <ul class="profile-story-goals">${(sg ? sg.goals(path.id) : []).map((g) => `<li style="--goal-color:${g.color}">${sg.icon(g.stat, g.color, 22)}<span>${g.text}</span><b style="color:${prizes[g.id].color}">${sg.icon(prizes[g.id].type, prizes[g.id].color, 22)}${prizes[g.id].label}</b></li>`).join('')}</ul>
                ${last && bound.length > 1 ? `<small>${gi('stages', '#ffd35a')}Story finale: &ldquo;${last.name}&rdquo; after ${bound.length} missions.</small>` : ''}
            </div>`;
        return `
            <div class="profile-story-step" data-start-row="mission" style="--story-count:${n}">
                <div class="profile-story-head">
                    <div class="profile-story-profile" title="${kit.text || ''}">
                        <span class="profile-story-profile-art">${this.storyIconHtml(kitIcon, 96)}</span>
                        <span class="profile-story-profile-text">
                            <span class="profile-story-profile-label">PROFILE</span>
                            <strong class="profile-story-profile-name">${kit.label}</strong>
                            ${kit.text ? `<span class="profile-story-profile-blurb">${kit.text}</span>` : ''}
                        </span>
                    </div>
                    <h2 class="profile-selection-title">CHOOSE YOUR STORY</h2>
                </div>
                <div class="profile-story-layout">
                    <div class="profile-story-list" role="listbox" aria-label="Story paths">${pathList}</div>
                    <div class="profile-story-detail" style="--story-color:${tone(path).color}">
                        <div class="profile-story-detail-head">
                            <span class="profile-story-detail-art">${this.storyIconHtml(path.icon, 72)}</span>
                            <div class="profile-story-detail-copy">
                                <h3 class="profile-story-detail-title">${path.title}</h3>
                            </div>
                        </div>
                        <div class="profile-story-cols">${goalHtml}${firstHtml}</div>
                    </div>
                </div>
            </div>`;
    },

    bindMissionEvents() {
        if (!this.overlay) return;
        this.overlay.querySelectorAll('.profile-story-card').forEach((card) => {
            card.addEventListener('click', () => {
                this._startOpts.storyPathId = card.getAttribute('data-story-id');
                // Rebuild so the mission strip matches the new path.
                this.createUI();
            });
        });
    },
});
