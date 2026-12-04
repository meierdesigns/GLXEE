"use strict";

// ProfileSelectionManager members, continued from core-part2.js: start galaxy card and preferred weapon.
/** Map height (viewBox units, width is 560) of the wizard's start-galaxy card: the step has the whole content area to itself. */
const GALAXY_MAP_H = 560;

extendClass(ProfileSelectionManager, {
    /**
     * Galaxies the pending faction can start in: the ones it populates (ruler or rival), home first, then those it rules before
     * contested ones. The current pick is always kept so a freshly generated galaxy never vanishes from the list.
     */
    getStartGalaxyIds(faction, current) {
        const pcm = typeof planetConfigManager !== 'undefined' ? planetConfigManager : null;
        if (!pcm || !pcm.getGalaxyIds) return ['milky_way'];
        const meta = pcm.getFactionMeta ? pcm.getFactionMeta(faction) : null;
        const home = (meta && meta.homeGalaxy) || 'milky_way';
        const rank = (gid) => {
            const c = pcm.getGalaxyControl ? pcm.getGalaxyControl(gid) : null;
            return gid === home ? 0 : (c && c.main === faction ? 1 : 2);
        };
        const ids = pcm.getGalaxyIds().filter((gid) => {
            if (gid === home || gid === current) return true;
            const c = pcm.getGalaxyControl ? pcm.getGalaxyControl(gid) : null;
            return !c || (c.factions || []).some((f) => f.id === faction);
        });
        return ids.map((gid, i) => [gid, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((e) => e[0]);
    },
    /** Left column of the wizard's galaxy card: the start galaxies with ruler emblem, rivals and the warp level needed from home. */
    renderStartGalaxyListHtml(selected, home) {
        const pcm = planetConfigManager;
        const emblem = (f, size) => (f && this.getFactionEmblemHtml ? this.getFactionEmblemHtml(f, size) : '');
        const items = this.getStartGalaxyIds(this.pendingFaction, selected).map((gid) => {
            const g = pcm.getGalaxy(gid);
            const c = pcm.getGalaxyControl ? pcm.getGalaxyControl(gid) : null;
            const ruler = (c && c.main) || (g && g.faction);
            const rivals = c && c.control === 'contested' ? c.rivals : [];
            const warp = gid !== home && typeof economyConfig !== 'undefined' && economyConfig.getGalaxyWarpRequirement
                ? economyConfig.getGalaxyWarpRequirement(gid, home) : 0;
            const tag = gid === home ? '<span class="tag is-home">★ HOME</span>' : (warp > 0 ? `<span class="tag" title="Warp drive level needed to reach it from home">WARP ${warp}</span>` : '');
            const sel = gid === selected;
            return `<li role="option" aria-selected="${sel}" class="${sel ? 'selected' : ''}" data-galaxy-id="${gid}"` +
                ` title="${String(ruler || '').toUpperCase()}${rivals.length ? ' · CONTESTED' : ''}">` +
                `<span class="ruler">${emblem(ruler, 40)}</span>` +
                `<span class="name">${String((g && g.name) || gid).toUpperCase()}</span>` +
                (rivals.length ? `<span class="rivals">${rivals.map((f) => emblem(f, 22)).join('')}</span>` : '') + tag +
                `</li>`;
        }).join('');
        return `<ul class="profile-start-galaxy-side" role="listbox" aria-label="Start galaxies">${items}</ul>`;
    },
    /** Start galaxy card: ‹ mini map · name · ruler · planets › (cycled with the arrows). */
    renderStartGalaxyCardHtml(gid, home, mapH) {
        const pcm = typeof planetConfigManager !== 'undefined' ? planetConfigManager : null;
        const g = pcm && pcm.getGalaxy ? pcm.getGalaxy(gid) : null;
        const name = String((g && g.name) || gid).toUpperCase();
        let map = (pcm && pcm.getGalaxyMap && pcm.getGalaxyMap(gid)) || {};
        // Uncharted galaxy: chart its arrival sector now (galaxy maps are
        // shared, and generation is idempotent), so the preview shows the real
        // layout the pilot will start on.
        if (!(map.nodes && map.nodes.length) && pcm && pcm.ensureGalaxyArrivalContent) {
            try {
                pcm.ensureGalaxyArrivalContent(gid, 'start|' + gid, { firstVisit: false });
                map = pcm.getGalaxyMap(gid) || map;
            } catch (e) { /* keep the spiral placeholder */ }
        }
        const nodes = map.nodes || [];
        const color = (g && g.baseColor) || 'var(--faction-accent, var(--color-primary))';
        const W = 560;
        const H = mapH || 220;   // the pilot wizard passes a taller map (GALAXY_MAP_H) so the step fills its screen
        const P = 20;
        const pos = {};
        // Stretch the planets over the whole map (the generator leaves wide empty margins around them).
        const ext = (k) => { const v = nodes.map((n) => n[k]); const lo = Math.min.apply(null, v), hi = Math.max.apply(null, v); return hi - lo > 0.05 ? [lo, hi - lo] : [0, 1]; };
        const [x0, xs] = nodes.length ? ext('x') : [0, 1];
        const [y0, ys] = nodes.length ? ext('y') : [0, 1];
        const margin = mapH ? 0.06 : 0;
        const fit = (v, lo, span) => margin + ((v - lo) / span) * (1 - margin * 2);
        nodes.forEach((n) => { pos[n.planetId] = mapH ? { x: P + fit(n.x, x0, xs) * (W - P * 2), y: P + fit(n.y, y0, ys) * (H - P * 2) } : { x: P + n.x * (W - P * 2), y: P + n.y * (H - P * 2) }; });
        const edges = (map.edges || []).map((e) => {
            const a = pos[e[0]];
            const b = pos[e[1]];
            if (!a || !b) return '';
            // Dotted pixel lane instead of a hairline.
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            let d = '';
            for (let t = 14; t < len - 14; t += 6) {
                const x = Math.round(a.x + (b.x - a.x) * t / len);
                const y = Math.round(a.y + (b.y - a.y) * t / len);
                d += `M${x - 1} ${y - 1}h2v2h-2z`;
            }
            return `<path d="${d}"/>`;
        }).join('');
        // Seeded backdrop: star field + nebula dust in the galaxy colour.
        let seed = 0;
        for (const ch of String(gid)) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
        const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 16777216;
        let stars = '';
        for (let i = 0; i < 110; i++) {
            const sz = rnd() < 0.12 ? 2 : 1;
            stars += `<rect x="${Math.floor(rnd() * W)}" y="${Math.floor(rnd() * H)}" width="${sz}" height="${sz}" opacity="${(0.25 + rnd() * 0.6).toFixed(2)}"/>`;
        }
        let dust = '';
        for (let c = 0; c < 4; c++) {
            const cx = rnd() * W;
            const cy = rnd() * H;
            const rr = 30 + rnd() * 50;
            for (let i = 0; i < 70; i++) {
                const a = rnd() * Math.PI * 2;
                const d = Math.pow(rnd(), 0.7) * rr;
                const x = Math.floor((cx + Math.cos(a) * d * 1.6) / 4) * 4;
                const y = Math.floor((cy + Math.sin(a) * d) / 4) * 4;
                dust += `<rect x="${x}" y="${y}" width="4" height="4" opacity="${(0.05 + (1 - d / rr) * 0.18).toFixed(2)}"/>`;
            }
        }
        // Uncharted galaxy (no map until its first visit): a pixel spiral
        // in the galaxy colour stands in for the real layout.
        let spiral = '';
        if (!nodes.length) {
            const cx = W / 2;
            const cy = H / 2;
            for (let arm = 0; arm < 2; arm++) {
                for (let i = 0; i < 26; i++) {
                    const t = i / 26;
                    const ang = arm * Math.PI + t * Math.PI * 2.4;
                    const rad = 6 + t * (H * 0.46);
                    const x = Math.round(cx + Math.cos(ang) * rad * 1.9);
                    const y = Math.round(cy + Math.sin(ang) * rad * 0.8);
                    const sz = t < 0.25 ? 4 : (t < 0.7 ? 3 : 2);
                    spiral += `<rect x="${x}" y="${y}" width="${sz}" height="${sz}" opacity="${(1 - t * 0.7).toFixed(2)}"/>`;
                }
            }
            spiral += `<rect x="${cx - 5}" y="${cy - 5}" width="10" height="10" class="is-start"/>`;
        }
        const gm = typeof galaxyMapManager !== 'undefined' && galaxyMapManager.planetIconHtml ? galaxyMapManager : null;
        const dots = nodes.map((n) => {
            const q = pos[n.planetId];
            const start = n.planetId === map.startPlanetId;
            const sz = start ? 34 : 26;
            // Start planet: a pixel house (see `br`).
            const b = sz / 2 + 4;
            const br = start ? (() => {
                // Home planet: a little pixel house on top of it (not a selection frame).
                const rows = ['....X....', '...XXX...', '..XXXXX..', '.XXXXXXX.', 'XXXXXXXXX', '.XXX.XXX.', '.XXX.XXX.', '.XXX.XXX.'];
                const u = 2;
                const hx = Math.round(q.x - 4.5 * u);
                const hy = Math.round(q.y - sz / 2 - rows.length * u - 3);
                let d = '';
                rows.forEach((row, ry) => { for (let cx = 0; cx < row.length; cx++) if (row[cx] === 'X') d += `M${hx + cx * u} ${hy + ry * u}h${u}v${u}h-${u}z`; });
                return `<path class="start-house" d="${d}"/>`;
            })() : '';
            const icon = gm
                ? `<foreignObject x="${q.x - sz / 2}" y="${q.y - sz / 2}" width="${sz}" height="${sz}"><div xmlns="http://www.w3.org/1999/xhtml" class="profile-start-planet">${gm.planetIconHtml(n.planetId, sz, true)}</div></foreignObject>`
                : `<rect x="${q.x - 4}" y="${q.y - 4}" width="8" height="8"${start ? ' class="is-start"' : ''}/>`;
            return icon + br;
        }).join('');
        const control = pcm && pcm.getGalaxyControl ? pcm.getGalaxyControl(gid) : null;
        const ruler = control && control.main;
        const crest = ruler && this.getFactionEmblemHtml ? this.getFactionEmblemHtml(ruler, 48) : '';
        const state = control ? (control.control === 'contested' ? 'CONTESTED' : 'HELD') : '';
        const rivals = control && control.control === 'contested' ? (control.rivals || []) : [];
        const emb = (f, sz) => (f && this.getFactionEmblemHtml ? this.getFactionEmblemHtml(f, sz) : '');
        // Title: never wraps mid-word. Two words that are long enough go on two balanced lines; the font fits the card via --len.
        let nameHtml = name, nameLen = name.length;
        const sp = [];
        for (let i = 0; i < name.length; i++) if (name[i] === ' ') sp.push(i);
        if (sp.length && name.length > 11) {
            const cut = sp.reduce((b, i) => (Math.abs(i - name.length / 2) < Math.abs(b - name.length / 2) ? i : b), sp[0]);
            nameHtml = name.slice(0, cut) + '<br>' + name.slice(cut + 1);
            nameLen = Math.max(cut, name.length - cut - 1);
        }
        const startId = String(map.startPlanetId || '—').toUpperCase();
        return `
            ${mapH ? '' : '<button type="button" class="profile-start-galaxy-nav" data-galaxy-step="-1" tabindex="-1" aria-label="Previous galaxy">‹</button>'}
            ${mapH ? this.renderStartGalaxyListHtml(gid, home) : ''}
            <svg class="profile-start-galaxy-map" viewBox="${mapH ? `-24 -24 ${W + 48} ${H + 48}` : `0 0 ${W} ${H}`}" preserveAspectRatio="${mapH ? 'xMidYMid meet' : 'xMidYMid slice'}" width="${W}" height="${H}" style="--galaxy-color:${color};aspect-ratio:${W} / ${H}" shape-rendering="crispEdges" aria-hidden="true">
                <g class="dust">${dust}</g><g class="stars">${stars}</g>
                <g class="suns">${nodes.length && pcm.getGalaxySuns ? pcm.getGalaxySuns(gid).map((sun) => {
                    const sx = Math.round(P + sun.x * (W - P * 2));
                    const sy = Math.round(P + sun.y * (H - P * 2));
                    const sr = Math.max(10, Math.round(sun.r * W * 0.55));
                    return `<rect x="${sx - sr * 2}" y="${sy - sr * 2}" width="${sr * 4}" height="${sr * 4}" rx="${sr * 2}" fill="${sun.glow}" opacity="0.18"/>` +
                        `<rect x="${sx - sr}" y="${sy - sr}" width="${sr * 2}" height="${sr * 2}" rx="${sr}" fill="${sun.color}"/>`;
                }).join('') : ''}</g>
                <g class="edges">${edges}</g><g class="dots">${dots}${spiral}</g>
            </svg>
            <div class="profile-start-galaxy-info">
                <button type="button" class="profile-start-galaxy-pick" data-galaxy-pick tabindex="-1" aria-haspopup="listbox" title="Choose a galaxy">
                    ${crest ? `<span class="profile-start-galaxy-crest" title="${String(ruler).toUpperCase()}">${crest}</span>` : ''}<strong class="profile-start-galaxy-name" style="--len:${nameLen}">${nameHtml}</strong><span class="profile-start-galaxy-caret">▾</span>
                </button>
                ${gid === home ? '<span class="profile-start-galaxy-home" title="Faction home galaxy">★ HOME</span>' : ''}
                ${ruler ? `<span class="profile-start-galaxy-ruler"><span class="gr-emblem">${emb(ruler, 32)}</span><span class="gr-text">${String(ruler).toUpperCase()} · ${state}</span>${rivals.length ? `<span class="gr-rivals" title="Rivals">${rivals.map((f) => `<span class="gr-emblem is-rival">${emb(f, 26)}</span>`).join('')}</span>` : ''}</span>` : ''}
                <span class="profile-start-galaxy-meta">${nodes.length
                    ? `<span class="gm-line">${nodes.length} PLANETS</span><span class="gm-line gm-start" style="--len:${startId.length + 6}">START ${startId}</span>`
                    : 'UNCHARTED · ARRIVAL SECTOR CHARTED ON START'}</span>
                ${mapH ? '' : '<button type="button" class="profile-start-galaxy-new" data-galaxy-new tabindex="-1" title="Create a new galaxy (N)">+ NEW GALAXY</button>'}
            </div>
            ${mapH ? '' : '<button type="button" class="profile-start-galaxy-nav" data-galaxy-step="1" tabindex="-1" aria-label="Next galaxy">›</button>'}
            ${mapH ? `<div class="profile-start-galaxy-zoom" role="group" aria-label="Zoom map">
                <button type="button" data-gz="in" tabindex="-1" title="Zoom in (mouse wheel)">+</button>
                <button type="button" data-gz="out" tabindex="-1" title="Zoom out">−</button>
                <button type="button" data-gz="reset" tabindex="-1" title="Reset view">⌖</button>
            </div>` : ''}
            ${mapH ? `<div class="profile-start-galaxy-navrow">
                <button type="button" class="profile-start-galaxy-new" data-galaxy-new tabindex="-1" title="Create a new galaxy (N)">+ NEW GALAXY</button>
            </div>` : ''}`;
    },
    /** Fit the galaxy card's title and start-id to the card width in whatever UI font is active (wide pixel fonts included). */
    fitGalaxyCardText() {
        const box = this.overlay && this.overlay.querySelector('.profile-start-galaxy.has-side');
        if (!box) return;
        const run = () => {
            const info = box.querySelector('.profile-start-galaxy-info');
            if (!info || !info.clientWidth) return;
            const cs = getComputedStyle(info);
            const inner = info.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
            const fit = (el, avail, max, min) => {
                if (!el || avail < 30) return;
                let sz = max;
                el.style.fontSize = sz + 'px';
                while (el.scrollWidth > avail + 0.5 && sz > min) { sz -= 1; el.style.fontSize = sz + 'px'; }
            };
            const pick = info.querySelector('.profile-start-galaxy-pick');
            const name = info.querySelector('.profile-start-galaxy-name');
            if (pick && name) {
                const used = Array.from(pick.children).filter((c) => c !== name).reduce((n, c) => n + c.offsetWidth + 10, 0);
                fit(name, Math.max(120, pick.clientWidth - used - 4), 22, 12);
            }
            // Horizontal strip: the start id only has to stay within the strip.
            fit(info.querySelector('.gm-start'), inner, 15, 10);
        };
        run();
        if (typeof ResizeObserver !== 'undefined' && !box._fitRO) {
            box._fitRO = new ResizeObserver(() => run());
            box._fitRO.observe(box);
        }
    },
    /** Preferred weapon of the pending faction as an icon + name (name step). */
    renderPreferredWeaponHtml() {
        const ids = (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionDefaultWeapons)
            ? factionShipStyles.getFactionDefaultWeapons(this.pendingFaction) : ['laser'];
        const id = ids[0] || 'laser';
        const w = typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getWeapon ? weaponConfigManager.getWeapon(id) : null;
        const icon = typeof iconRenderer !== 'undefined' && iconRenderer.weaponImgHtml
            ? iconRenderer.weaponImgHtml(id, 32, 'profile-weapon-icon-img') : '';
        return `<span class="profile-faction-preview-weapon" title="Preferred weapon">` +
            `<span class="profile-faction-preview-weapon-icon">${icon}</span>` +
            `<span>${String((w && w.name) || id).toUpperCase()}</span></span>`;
    },
});

// Start-step galaxy map: mouse wheel / +- buttons zoom, drag pans (works on the viewBox, so it stays pixel-crisp).
(function initGalaxyMapZoom() {
    const MAX_ZOOM = 6;
    const view = (svg) => {
        if (!svg._gz) {
            const [x, y, w, h] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
            svg._gz = { x0: x, y0: y, w0: w, h0: h, z: 1, cx: x + w / 2, cy: y + h / 2 };
        }
        return svg._gz;
    };
    const apply = (svg) => {
        const v = view(svg);
        const w = v.w0 / v.z;
        const h = v.h0 / v.z;
        v.cx = Math.max(v.x0 + w / 2, Math.min(v.x0 + v.w0 - w / 2, v.cx));
        v.cy = Math.max(v.y0 + h / 2, Math.min(v.y0 + v.h0 - h / 2, v.cy));
        svg.setAttribute('viewBox', `${(v.cx - w / 2).toFixed(2)} ${(v.cy - h / 2).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`);
        svg.classList.toggle('is-zoomed', v.z > 1.001);
    };
    // Zoom by `f`, keeping the point under (clientX, clientY) fixed (or the view centre when omitted).
    const zoomBy = (svg, f, clientX, clientY) => {
        const v = view(svg);
        const nz = Math.max(1, Math.min(MAX_ZOOM, v.z * f));
        if (nz === v.z) return;
        const m = svg.getScreenCTM();
        let px = v.cx;
        let py = v.cy;
        if (m && clientX != null) {
            const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
            px = p.x;
            py = p.y;
        }
        const k = v.z / nz;
        v.cx = px + (v.cx - px) * k;
        v.cy = py + (v.cy - py) * k;
        v.z = nz;
        apply(svg);
    };
    const mapOf = (t) => (t && t.closest ? t.closest('.has-side .profile-start-galaxy-map') : null);
    document.addEventListener('wheel', (e) => {
        const svg = mapOf(e.target);
        if (!svg) return;
        e.preventDefault();
        zoomBy(svg, e.deltaY < 0 ? 1.25 : 0.8, e.clientX, e.clientY);
    }, { passive: false });
    document.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('[data-gz]');
        if (!b) return;
        const svg = b.closest('.profile-start-galaxy') && b.closest('.profile-start-galaxy').querySelector('.profile-start-galaxy-map');
        if (!svg) return;
        const act = b.getAttribute('data-gz');
        if (act === 'reset') { const v = view(svg); v.z = 1; v.cx = v.x0 + v.w0 / 2; v.cy = v.y0 + v.h0 / 2; apply(svg); } else zoomBy(svg, act === 'in' ? 1.5 : 1 / 1.5);
    });
    let drag = null;
    document.addEventListener('pointerdown', (e) => {
        const svg = mapOf(e.target);
        if (!svg || e.button !== 0 || view(svg).z <= 1.001) return;
        drag = { svg, x: e.clientX, y: e.clientY };
        svg.classList.add('is-panning');
        try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    document.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const m = drag.svg.getScreenCTM();
        if (!m) return;
        const v = view(drag.svg);
        v.cx -= (e.clientX - drag.x) / m.a;
        v.cy -= (e.clientY - drag.y) / m.d;
        drag.x = e.clientX;
        drag.y = e.clientY;
        apply(drag.svg);
    });
    const stop = () => { if (drag) drag.svg.classList.remove('is-panning'); drag = null; };
    document.addEventListener('pointerup', stop);
    document.addEventListener('pointercancel', stop);
})();
