"use strict";

// ProfileSelectionManager members, continued from core.js: faction look, lore, facts and ship preview.
// Debug: one line describing which parts of the wizard are hidden / empty right now (logged by vfLog.watch whenever it changes).
if (window.vfLog) window.vfLog.probe = function () {
    const ov = document.querySelector('.profile-selection-name-mode');
    if (!ov) return 'wizard not open';
    const bad = [];
    const chk = (label, sel, ink) => {
        const el = ov.querySelector(sel);
        if (!el) { bad.push(label + ': MISSING'); return; }
        const cs = getComputedStyle(el), r = el.getBoundingClientRect();
        if (!r.width || !r.height) bad.push(label + ': 0x0');
        else if (cs.visibility === 'hidden' || cs.display === 'none') bad.push(label + ': ' + (cs.display === 'none' ? 'display:none' : 'hidden'));
        else if (+cs.opacity < 0.99) bad.push(label + ': opacity ' + (+cs.opacity).toFixed(2));
        if (ink === 'img') { const im = el.querySelector('img'); if (!im) bad.push(label + ': no <img>'); else if (!im.complete || !im.naturalWidth) bad.push(label + ': img not decoded'); }
        if (ink === 'text' && !el.textContent.trim()) bad.push(label + ': EMPTY text');
        if (ink === 'canvas' && el.getContext) {
            try { const d = el.getContext('2d').getImageData(0, 0, el.width, el.height).data; let n = 0; for (let i = 3; i < d.length; i += 32) if (d[i]) n++; if (!n) bad.push(label + ': canvas BLANK'); } catch (e) { /* tainted */ }
        }
    };
    chk('emblem', '.profile-faction-preview-emblem', 'img');
    chk('ship', '.profile-faction-ship', 'canvas');
    chk('name', '.profile-faction-preview-name', 'text');
    chk('lore', '.profile-faction-lore-text', 'text');
    chk('tabs', '.profile-faction-tab');
    ov.querySelectorAll('.profile-faction-swatch img').forEach((im, i) => { if (!im.complete || !im.naturalWidth) bad.push('swatch' + i + ': img not decoded'); });
    const bz = document.getElementById('vf-bezel'), lore = ov.querySelector('.profile-faction-lore-text');
    return (bad.length ? 'GLITCH ' + bad.join(' | ') : 'all content visible') + ' [box=' + (ov.dataset.faction || '?') + ' bezel=' + (bz && bz.getAttribute('data-faction')) + ' loreFs=' + (lore ? getComputedStyle(lore).fontSize : '-') + ']';
};
extendClass(ProfileSelectionManager, {
    /** Faction emblem as a pixel icon, tinted in the faction accent. */
    getFactionEmblemHtml(id, size = 16, detail) {
        if (typeof iconRenderer === 'undefined' || typeof factionShipStyles === 'undefined') return '';
        const base = factionShipStyles.emblemCamelKey ? factionShipStyles.emblemCamelKey(id) : null;
        if (!base) return '';
        // VOXEL: nearest-neighbour upscale of the authored sprite (no Scale2x).
        // FLAT: Scale2x/@Hi for large draws so diagonals look smoother.
        let key = base;
        if (!this.wantsVoxelEmblems()) {
            const mag = Math.max(1, Number(detail) || 1) * size / 16;
            if (mag >= 3) key = base + '@4x';
            else if (mag >= 1.5) key = base + '@2x';
        } else if (typeof IconSprites !== 'undefined' && IconSprites[base + 'Hi'] && size >= 24) {
            // Hand-drawn 32x32 art instead of the 16x16 silhouette; big draws get one Scale2x pass (64 grid).
            key = base + (size >= 96 ? '@4x' : '@2x');
        } else if (typeof iconRenderer.detailKey === 'function') {
            key = iconRenderer.detailKey(base, size);
        }
        const style = factionShipStyles.getFactionStyle ? factionShipStyles.getFactionStyle(id) : null;
        return iconRenderer.imgHtml(key, size, 'profile-faction-emblem-img', style && style.accent, this.getFactionLabel(id));
    },
    /**
     * Renders the big crest at its ACTUAL on-screen size (crestEl's own measured width), not a
     * fixed 192 stretched to fit by CSS afterward. .pfc-crest's width is a responsive
     * clamp(130px, 24*--sv-h, 210px) — a fixed-size bitmap stretched to that with CSS width:100%
     * is a non-integer scale ratio almost everywhere along that range, and even with
     * image-rendering:pixelated, non-integer minification isn't reliably crisp in every engine
     * (the spec only strongly guarantees the hint for magnification) — reported as the crest
     * looking "matschig"/soft-contoured no matter how clean the generated sprite itself was.
     * Rendering AT the real size instead means there's nothing left for CSS to scale.
     *
     * Rendered at a small OVERSAMPLE (not exactly 1:1) on purpose: at true 1:1 the sprite's own
     * regular pixel-cell grid lines up with the game's global horizontal scanline overlay
     * (.vf-fx-scanlines, screen-wide, can't be excluded per-element without risky stacking
     * surgery) closely enough to beat against it — moiré, reported as "a grid" baked into the
     * icon. A slight smooth downscale (CSS, not image-rendering:pixelated, see part-21.css)
     * breaks that resonance; EMBLEM_OVERSAMPLE is deliberately small so this stays close to the
     * crisp fix, not a return to the original ~2.5x-oversampled blur bug.
     */
    renderEmblemAtSize(crestEl, id) {
        if (!crestEl) return;
        // Read the last PAINTED faction before stamping the desired one — otherwise a
        // same-size faction switch (Terran → Kronax) would early-return and keep the old crest.
        const painted = crestEl.dataset.emblemFaction;
        const paintedPx = crestEl.dataset.emblemPx;
        // Always remember the desired faction: if layout width is still 0 (card not
        // measured yet), ResizeObserver must know what to paint once size arrives.
        crestEl.dataset.emblemFaction = id;
        const w = Math.round(crestEl.getBoundingClientRect().width);
        if (!(w > 0)) return;
        const empty = !crestEl.querySelector('img');
        if (!empty && painted === id && paintedPx === String(w)) return;
        const renderW = Math.round(w * ProfileSelectionManager.EMBLEM_OVERSAMPLE);
        const html = this.getFactionEmblemHtml(id, renderW, 1);
        crestEl.innerHTML = html;
        crestEl.dataset.emblemFaction = id;
        // Only lock the size when art actually landed — empty HTML must retry later.
        if (html) crestEl.dataset.emblemPx = String(w);
        else delete crestEl.dataset.emblemPx;
    },
    /** One shared observer for every .pfc-crest currently on screen; re-renders each at its new size. */
    _watchCrestSize(crestEl) {
        if (crestEl._cleWatched) return;
        crestEl._cleWatched = true;
        if (!this._crestResizeObserver && typeof ResizeObserver !== 'undefined') {
            this._crestResizeObserver = new ResizeObserver((entries) => {
                entries.forEach((entry) => {
                    const el = entry.target;
                    const id = el.dataset.emblemFaction;
                    if (id) this.renderEmblemAtSize(el, id);
                });
            });
        }
        if (this._crestResizeObserver) this._crestResizeObserver.observe(crestEl);
    },
    /**
     * Re-skin the dialog in the chosen faction's palette and show that
     * faction's ship, so picking a faction previews what the game becomes.
     */
    applyPendingFactionLook(force) {
        if (!this.overlay) return;
        const id = this.pendingFaction;
        if (typeof menuStateManager !== 'undefined' && this.mode === 'create') menuStateManager.save({ pfaction: id });
        const box = this.overlay.querySelector('.profile-selection-name-mode, .onboarding-homeworld-site, [data-faction-box]');
        // Same faction already themed: fill the fresh DOM (createUI remounts) without
        // cable swap / document theme restamp / backdrop repaint.
        if (!force && this._appliedLookFaction === id) {
            if (box) {
                const style = typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle
                    ? factionShipStyles.getFactionStyle(id) : null;
                if (style) {
                    const accent = style.accent || '#c8d0d8';
                    const hull = style.hull || '#7a8490';
                    box.style.setProperty('--color-primary', accent);
                    box.style.setProperty('--color-secondary', hull);
                    box.style.setProperty('--color-border', hull);
                    box.style.setProperty('--color-accent', accent);
                    box.style.setProperty('--faction-color', accent);
                    box.style.setProperty('--faction-accent', accent);
                    box.style.setProperty('--faction-hull', hull);
                    box.style.setProperty('--faction-edge', style.edge || '#2a3038');
                    box.style.setProperty('--ui-border', accent);
                    box.dataset.faction = id;
                    if (this.overlay) {
                        this.overlay.style.setProperty('--faction-color', accent);
                        this.overlay.style.setProperty('--color-primary', accent);
                    }
                }
            }
            this.applyFactionContent(id);
            return;
        }
        // Backdrop, cables, colours and the dialog content all change in ONE step (inside the cable swap), not in three staggered phases.
        const content = () => {
            if (!this.overlay || this.pendingFaction !== id) { if (window.vfLog) window.vfLog('wizard', 'content for ' + id + ' skipped (newer pick)'); return; }                 // a newer pick replaced this one
            clearTimeout(this._lookContentTimer);
            this._lookContentTimer = 0;
            const tC = performance.now();
            this.applyFactionContent(id);
            if (this._appliedLookFaction && this._appliedLookFaction !== id) this.fadeInFactionContent();
            this._appliedLookFaction = id;
            if (window.vfLog) window.vfLog('wizard', 'content for ' + id + ' rendered in ' + Math.round(performance.now() - tC) + 'ms');
        };
        if (window.vfLog) window.vfLog('wizard', 'pick ' + id);
        this.applyFactionVars(box, id, content);
        // If the cable swap never delivers (stuck busy / cancelled mid-flight), fill
        // empty lore/name panels anyway so a refresh never leaves the card blank.
        clearTimeout(this._lookContentTimer);
        this._lookContentTimer = setTimeout(() => {
            this._lookContentTimer = 0;
            if (!this.overlay || this.pendingFaction !== id) return;
            const lore = this.overlay.querySelector('.profile-faction-lore-text');
            const name = this.overlay.querySelector('.profile-faction-preview-name');
            if ((lore && !lore.textContent.trim()) || (name && !name.textContent.trim())) {
                if (window.vfLog) window.vfLog('wizard', 'content failsafe for ' + id);
                content();
            }
        }, 650);
    },
    /** A new faction's content fades in instead of popping (opacity only: compositor work, no layout). */
    fadeInFactionContent() {
        this.overlay.querySelectorAll('.profile-faction-focus, .onboarding-homeworld-label, .hero-planet-canvas').forEach((el) => {
            if (el.animate) el.animate([{ opacity: 0.1 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
        });
    },
    applyFactionContent(id) {
        // The menu / profile backdrops follow the faction being picked (CSS: html[data-pf]).
        if (this.mode === 'create' && document.documentElement.getAttribute('data-pf') !== id) {
            document.documentElement.setAttribute('data-pf', id);
            // Both re-read every backdrop (forced style work): run once, after the click has painted and fast picks are over.
            clearTimeout(this._backdropTimer);
            this._backdropTimer = setTimeout(() => {
                if (typeof VFBgMouseParallax !== 'undefined' && VFBgMouseParallax.refresh) VFBgMouseParallax.refresh();
                if (window.vfRepaintBackdrops) window.vfRepaintBackdrops();
            }, 120);
        }
        const emblem = this.overlay.querySelector('.profile-faction-preview-emblem');
        if (emblem) { this.renderEmblemAtSize(emblem, id); this._watchCrestSize(emblem); }
        // Swatches are baked at createUI time — refill any that rendered before icons were ready.
        this.overlay.querySelectorAll('.profile-faction-swatch').forEach((btn) => {
            const fid = btn.dataset.faction;
            const emb = btn.querySelector('.profile-faction-swatch-emblem');
            if (fid && emb && !emb.querySelector('img')) emb.innerHTML = this.getFactionEmblemHtml(fid, 48);
        });
        const nameCrest = this.overlay.querySelector('.profile-name-crest');
        if (nameCrest && (nameCrest.dataset.emblemFaction !== id || !nameCrest.querySelector('img'))) {
            nameCrest.innerHTML = this.getFactionEmblemHtml(id, 48);
            nameCrest.dataset.emblemFaction = id;
        }
        const name = this.overlay.querySelector('.profile-faction-preview-name');
        if (name) name.textContent = this.getFactionLabel(id);
        const meta = typeof planetConfigManager !== 'undefined' && planetConfigManager.getFactionMeta
            ? planetConfigManager.getFactionMeta(id)
            : null;
        const hero = meta && meta.hero;
        const trait = this.overlay.querySelector('.profile-faction-preview-trait');
        if (trait) trait.textContent = meta && meta.traits.length ? meta.traits.join(' · ').toUpperCase() : '';
        const loreEl = this.overlay.querySelector('.profile-faction-lore-text');
        if (loreEl) this.renderFactionLore(loreEl, meta);
        const heroEl = this.overlay.querySelector('.profile-faction-preview-hero');
        if (heroEl) {
            heroEl.textContent = hero ? `HERO · ${hero.name}` : '';
            heroEl.title = hero ? `${hero.title} — ${hero.lore}` : '';
        }
        this.renderFactionFacts(id, meta);
        this.fitFactionText();
        // The faction hero's name is the default pilot name. It follows the
        // faction choice until the player types a name of their own.
        const input = this.overlay.querySelector('#profileNameInput');
        if (input && hero && this.mode === 'create') {
            const untouched = !input.value || input.value === this._heroDefaultName;
            if (untouched) {
                input.value = hero.name.slice(0, 16);
                this._heroDefaultName = input.value;
            }
            input.placeholder = hero.name;
        }
        this.renderFactionShipPreview(id);
        // Swap the hero planet here too, not the moment the faction is picked —
        // otherwise it changes a beat before the cable-swap-gated content above.
        if (this._heroPlanetBackdrop) this._heroPlanetBackdrop.setFaction(id);
        this.refreshHomeworldLabel(id);
        // Crest / swatch art may still be arriving (iconRenderer / layout width): retry a few times.
        if (emblem && !emblem.querySelector('img')) {
            clearTimeout(this._emblemRetryTimer);
            let tries = 0;
            const retryEmblem = () => {
                if (!this.overlay || this.pendingFaction !== id) return;
                this.renderEmblemAtSize(emblem, id);
                if (!emblem.querySelector('img') && tries++ < 20) this._emblemRetryTimer = setTimeout(retryEmblem, 100);
            };
            this._emblemRetryTimer = setTimeout(retryEmblem, 100);
        }
        // Re-run the swap-in animation on everything that changed with the faction.
        const inStartStep = !!this.overlay.querySelector('.profile-kit-ship');
        if (!inStartStep && this._lastLookFaction && this._lastLookFaction !== id) {
            const els = this.overlay.querySelectorAll('.profile-faction-ship, .profile-faction-preview-text, .profile-faction-lore-text, .profile-faction-facts, .profile-name-crest, .hero-planet-canvas');
            els.forEach((el) => { el.classList.remove('vf-fswap'); void el.offsetWidth; el.classList.add('vf-fswap'); });
        }
        this._lastLookFaction = id;
    },
    /** Fill the lore card: the active tab's text grows to the largest size that still fits the box (no empty lower half, no scrolling). */
    fitFactionText() {
        if (!this.overlay) return;
        const card = this.overlay.querySelector('.profile-faction-lore');
        const panel = card && card.querySelector('.profile-faction-tabpanel.active');
        if (!panel) return;
        const lore = panel.querySelector('.profile-faction-lore-text'), fact = panel.querySelector('.profile-faction-fact');
        const el = lore || fact || panel;                                           // the box whose font grows
        const kids = lore ? Array.from(lore.children) : fact ? Array.from(fact.querySelectorAll('.profile-faction-fact-body, .profile-faction-fact-label, .profile-faction-fact-value, .profile-faction-fact-note')) : [];
        const rel = (c) => c.classList.contains('profile-faction-lore-hero') || c.classList.contains('profile-faction-fact-note') ? '0.8em' : c.classList.contains('profile-faction-fact-label') ? '0.7em' : '1em';
        const run = () => {
            const cr = card.getBoundingClientRect();
            if (!cr.height) return;
            el.style.setProperty('overflow', 'visible', 'important'); el.style.setProperty('max-height', 'none', 'important'); el.style.setProperty('height', 'auto', 'important');
            kids.forEach((c) => { c.style.setProperty('font-size', rel(c), 'important'); c.style.setProperty('line-height', '1.5', 'important'); });   // children follow the fitted size
            const room = () => cr.bottom - el.getBoundingClientRect().top - 18;
            const used = () => { const last = kids[kids.length - 1] || el.lastElementChild; return last ? last.getBoundingClientRect().bottom - el.getBoundingClientRect().top : el.scrollHeight; };   // real content height (the box itself is stretched)
            let lo = 11, hi = 38;
            while (lo < hi) {
                const mid = Math.ceil((lo + hi) / 2);
                el.style.setProperty('font-size', mid + 'px', 'important');
                if (used() <= room()) lo = mid; else hi = mid - 1;
            }
            el.style.setProperty('font-size', lo + 'px', 'important');
            el.style.setProperty('line-height', '1.55', 'important');
            el.style.removeProperty('overflow'); el.style.removeProperty('max-height'); el.style.removeProperty('height');
        };
        run();
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (this.overlay) run(); });
        if (!this._fitBound) { this._fitBound = true; window.addEventListener('resize', () => this.fitFactionText()); }
    },
    /** Random pilot name in the faction's voice ("FIRST LAST", max 16 characters). */
    generatePilotName(faction) {
        const sets = {
            terran: [['MARCUS', 'ELENA', 'JONAS', 'IRIS', 'TOBIAS', 'NADIA', 'CALEB', 'MIRA', 'DEXTER', 'LENA'], ['HALE', 'VOSS', 'REYES', 'KANE', 'ORTEGA', 'BRIGHT', 'STONE', 'WELLS', 'ARDEN', 'CROSS']],
            kronax: [['SKARR', 'GORRAK', 'THRAX', 'VOLKA', 'KRAZ', 'DRUUM', 'ZARKO', 'BRUTA', 'KHORN', 'RAGOS'], ['VELKHAR', 'ASHFANG', 'BONEMAW', 'GRIMCLAW', 'SCARHIDE', 'DUSKRAK', 'BLOODMANE']],
            voidborn: [['ILLUN', 'ESHARA', 'VOHL', 'NYXA', 'ORUUM', 'SELEH', 'ZIRAEL', 'UMBRA', 'KETHE', 'AYLUN'], ['HOLLOW', 'RIFTBORN', 'ASHEN', 'WHISPER', 'DEEPSTILL', 'NULL', 'VEILED', 'ENDLESS']],
            pirate: [['REDBEARD', 'SALTY', 'ONE-EYE', 'MAD', 'BLACK', 'CAPTAIN', 'JACKAL', 'SCURVY', 'RUSTY', 'GREY'], ['JACK', 'MORGAN', 'FLINT', 'SILVER', 'BONES', 'KIDD', 'TEACH', 'DOGGER', 'HOOK', 'STORM']],
            machine: [['UNIT', 'NODE', 'AXIOM', 'CORE', 'VECTOR', 'CIPHER', 'MODULE', 'SIGMA', 'KERNEL', 'DELTA'], ['7', '0X1A', '404', 'PRIME', '9-B', 'ALPHA', 'X-12', 'ZERO', '88', 'OMEGA']]
        };
        const set = sets[String(faction || '').toLowerCase()] || sets.terran;
        const pick = (a) => a[Math.floor(Math.random() * a.length)];
        for (let i = 0; i < 30; i++) {
            const name = pick(set[0]) + ' ' + pick(set[1]);
            if (name.length <= 16) return name;
        }
        return pick(set[0]).slice(0, 16);
    },
    /**
     * Lore as structure: the short summary as a lead line, the long text
     * split into paragraphs of ~2 sentences, the hero's title as a footer.
     */
    renderFactionLore(el, meta) {
        el.textContent = '';
        if (!meta) return;
        const add = (cls, text) => {
            const p = document.createElement('p');
            p.className = cls;
            p.textContent = text;
            el.appendChild(p);
        };
        if (meta.lore && meta.lore !== meta.loreLong) add('profile-faction-lore-lead', meta.lore);
        const sentences = String(meta.loreLong || '').match(/[^.!?]+[.!?]+(\s|$)/g) || [];
        for (let i = 0; i < sentences.length; i += 2) {
            add('profile-faction-lore-para', sentences.slice(i, i + 2).join('').trim());
        }
        if (meta.hero && meta.hero.title) {
            add('profile-faction-lore-hero', `${meta.hero.name} — ${meta.hero.title}`);
        }
    },
    /** Home galaxy, playstyle and preferred weapon (what new ships start with). */
    renderFactionFacts(id, meta) {
        const ir = typeof iconRenderer !== 'undefined' ? iconRenderer : null;
        const accent = this.getFactionColor(id);
        const fill = (fact, iconHtml, value, note) => {
            const box = this.overlay.querySelector(`.profile-faction-fact[data-fact="${fact}"]`);
            if (!box) return;
            box.querySelector('.profile-faction-fact-icon').innerHTML = iconHtml || '';
            box.querySelector('.profile-faction-fact-value').textContent = value || '—';
            const n = box.querySelector('.profile-faction-fact-note');
            if (n) n.textContent = note || '';
        };
        const galaxy = String((meta && meta.homeGalaxy) || '');
        const galaxyKey = { milky_way: 'galaxyMilkyWay', andromeda: 'galaxyAndromeda' }[galaxy] || 'galaxyDefault';
        fill('home', ir ? ir.imgHtml(galaxyKey, 40, '', accent, false) : '', galaxy.replace(/_/g, ' ').toUpperCase());

        const styleKey = { terran: 'statShield', kronax: 'statDamage', voidborn: 'statSpeed',
            pirate: 'resScrap', machine: 'statEnergy' }[id] || 'statWeapon';
        fill('style', ir ? ir.imgHtml(styleKey, 40, '', accent, false) : '', meta && meta.playstyle);

        const ids = typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionDefaultWeapons
            ? factionShipStyles.getFactionDefaultWeapons(id) : [];
        const wid = ids[0] || 'laser';
        const w = typeof weaponConfigManager !== 'undefined' ? weaponConfigManager.getWeapon(wid) : null;
        const name = String((w && w.name) || wid).toUpperCase();
        const stats = w ? ` · DMG ${w.damage} · ${(1000 / Math.max(1, w.cooldown)).toFixed(1)}/S` : '';
        const allies = typeof planetConfigManager !== 'undefined' && planetConfigManager.getFactionAllies
            ? planetConfigManager.getFactionAllies(id) : [];
        const alliesBox = this.overlay.querySelector('.profile-faction-fact[data-fact="allies"]');
        fill('allies', ir ? ir.imgHtml('menuFactions', 40, '', accent, false) : '',
            allies.length ? allies.map((a) => this.getFactionLabel(a)).join(' · ') : 'NONE',
            allies.length ? 'Fight side by side — their ships never attack each other.' : 'Stands alone against every other faction.');
        if (alliesBox && allies.length) {
            const v = alliesBox.querySelector('.profile-faction-fact-value');
            v.innerHTML = allies.map((a) =>
                `<span class="profile-faction-ally" style="color:${this.getFactionColor(a)}">` +
                `${this.getFactionEmblemHtml(a, 24)}${this.getFactionLabel(a)}</span>`).join('');
        }
        fill('weapon', ir && ir.weaponImgHtml ? ir.weaponImgHtml(wid, 40, '', false) : '',
            name + stats, meta && meta.weaponNote);
        if (this.renderFactionTabsRich) { try { this.renderFactionTabsRich(id, meta); } catch (e) { /* keep the plain facts */ } }
        this.renderFactionFocus(id, meta);
    },
    /** Rough stat focuses + preferred / bonus weapons under the lore card. */
    renderFactionFocus(id, meta) {
        const el = this.overlay && this.overlay.querySelector('[data-faction-focus]');
        if (!el || !this.buildFactionFocusHtml) return;
        // Rating bars run from the level shown before (empty on the first render) to the new one.
        const count = (root) => Array.from(root.querySelectorAll('.pff-cells'), (c) => c.querySelectorAll('i.on').length);
        if (el.firstElementChild) this._focusLevels = count(el);
        const from = this._focusLevels || [];
        el.innerHTML = this.buildFactionFocusHtml(id, meta);
        const to = count(el);
        this._focusLevels = to;
        const bars = el.querySelectorAll('.pff-cells');
        const fill = (bar, n) => Array.from(bar.children).forEach((c, i) => c.classList.toggle('on', i < n));
        bars.forEach((bar, b) => fill(bar, from[b] || 0));
        void el.offsetWidth;                                    // the old level is painted state, so the change below animates
        bars.forEach((bar, b) => {
            const a = from[b] || 0, z = to[b] || 0;
            Array.from(bar.children).forEach((c, i) => { c.style.transitionDelay = (z > a ? Math.max(0, i - a) : Math.max(0, a - 1 - i)) * 70 + 'ms'; });
            fill(bar, z);
        });
    },
    /** Keep each faction's title and homeworld line inside the crest card at any stage width. */
    fitHomeworldLabel() {
        const title = this.overlay && this.overlay.querySelector('.onboarding-homeworld-title');
        if (!title || !title.clientWidth) return;
        const room = title.clientWidth - 4;
        ['.onboarding-homeworld-name', '.onboarding-homeworld-sub'].forEach((selector) => {
            const el = title.querySelector(selector);
            if (!el) return;
            el.style.fontSize = '';
            const base = parseFloat(getComputedStyle(el).fontSize) || 14;
            let size = base;
            // scrollWidth includes the unwrapped text even when max-width clips its box.
            for (let i = 0; i < 3 && el.scrollWidth > room; i++) {
                size *= room / el.scrollWidth;
                el.style.fontSize = Math.max(9, size).toFixed(2) + 'px';
            }
        });
    },
    /** Crest + lore overlay on the homeworld stage (faction create step). */
    refreshHomeworldLabel(id) {
        const homeLabel = this.overlay && this.overlay.querySelector('.onboarding-homeworld-label');
        if (!homeLabel) return;
        const meta = typeof planetConfigManager !== 'undefined' && planetConfigManager.getFactionMeta
            ? planetConfigManager.getFactionMeta(id) : null;
        const galaxy = String((meta && meta.homeGalaxy) || '').replace(/_/g, ' ').toUpperCase();
        const name = this.getFactionLabel(id);
        const sub = galaxy ? `HOMEWORLD · ${galaxy}` : 'HOMEWORLD';
        const lore = (meta && meta.lore) || (name + ' fleets hold this homeworld.');
        // Lore sits under the title on the stage — left dossier stays for focus chips.
        const loreEl = this.overlay.querySelector('.onboarding-dossier-lore');
        if (loreEl) loreEl.innerHTML = '';
        homeLabel.innerHTML =
            `<span class="onboarding-homeworld-crest">${this.getFactionEmblemHtml(id, 160)}</span>` +
            `<span class="onboarding-homeworld-title">` +
            `<b class="onboarding-homeworld-name">${name}</b>` +
            `<small class="onboarding-homeworld-sub">${sub}</small>` +
            (meta && meta.playstyle ? `<p class="onboarding-homeworld-style">${meta.playstyle}</p>` : '') +
            `<p class="onboarding-homeworld-lore">${lore}</p>` +
            `</span>`;
        const fit = () => this.fitHomeworldLabel();
        requestAnimationFrame(fit);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
        const stage = homeLabel.parentElement;
        if (stage && typeof ResizeObserver !== 'undefined' && this._homeworldFitStage !== stage) {
            if (this._homeworldFitObserver) this._homeworldFitObserver.disconnect();
            this._homeworldFitStage = stage;
            this._homeworldFitObserver = new ResizeObserver(fit);
            this._homeworldFitObserver.observe(stage);
        }
    },
    /** Faction palette + frame shape on one dialog box. */
    applyFactionVars(box, id, after) {
        const style = typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle
            ? factionShipStyles.getFactionStyle(id)
            : null;
        if (!box || !style) { if (after) after(); return; }
        const accent = style.accent || '#c8d0d8';
        const hull = style.hull || '#7a8490';
        // Everything coloured follows the bezel: it waits until the new faction's cables are plugged in.
        const paint = () => {
            box.style.setProperty('--color-primary', accent);
            box.style.setProperty('--color-secondary', hull);
            box.style.setProperty('--color-border', hull);
            box.style.setProperty('--color-accent', accent);
            box.style.setProperty('--faction-color', accent);
            box.style.setProperty('--faction-accent', accent);
            box.style.setProperty('--faction-hull', hull);
            box.style.setProperty('--faction-edge', style.edge || '#2a3038');
            // The dialog frame itself (border + glow) reads --ui-border.
            box.style.setProperty('--ui-border', accent);
            // Homeworld stage CSS keys off the overlay for borders/glow.
            if (this.overlay) {
                this.overlay.style.setProperty('--faction-color', accent);
                this.overlay.style.setProperty('--color-primary', accent);
            }
            // Light "white" tone of this faction (text, interactables) — same rule
            // as the app-wide faction palette, scoped to this box.
            const light = (typeof themeContextManager !== 'undefined' && themeContextManager.lightenHex)
                ? themeContextManager.lightenHex(accent, 0.72) : '#ffffff';
            box.style.setProperty('--color-second-basecolor', light);
            box.style.setProperty('--color-text', light);
            box.style.setProperty('--color-text-secondary', (typeof themeContextManager !== 'undefined' && themeContextManager.lightenHex)
                ? themeContextManager.lightenHex(accent, 0.45) : light);
            box.dataset.faction = id;
        };
        // The screen bezel follows the faction while it is being chosen.
        const bz = document.getElementById('vf-bezel');
        if (!box.dataset.faction) paint(); // a freshly built dialog never shows unthemed
        if (bz && (box.classList.contains('profile-selection-name-mode') || box.classList.contains('onboarding-homeworld-site') || box.hasAttribute('data-faction-box'))) {
            bz.setAttribute('data-preview', '1');
            const applyBezel = () => {
                paint();
                // A newer pick is still queued behind this swap: keep its early tint and pending mark.
                const newer = bz.dataset.pendingFaction && bz.dataset.pendingFaction !== id;
                if (!newer) delete bz.dataset.pendingFaction;
                bz.setAttribute('data-faction', id);
                // The whole GUI (window background, cables, palette) follows the pick, not only the bezel. data-preview keeps it out of the saved snapshot.
                if (typeof factionShipStyles !== 'undefined' && factionShipStyles.stampDocumentTheme) {
                    const root = document.documentElement;
                    const sameTheme = root.getAttribute('data-vf-faction') === id && root.dataset.faction === id;
                    if (!sameTheme) {
                        root.setAttribute('data-vf-faction', id);
                        factionShipStyles.stampDocumentTheme(id);
                    }
                    if (typeof factionGui !== 'undefined') factionGui.sync(id);
                }
                if (!newer) {
                    bz.style.setProperty('--retro-ink', accent);
                    bz.style.setProperty('--color-primary', accent);
                    // data-faction now supplies the hull tones: drop the early tint.
                    ['--hull', '--hull-lit', '--hull-dark'].forEach((k) => bz.style.removeProperty(k));
                }
                const crest = bz.querySelector('.vf-pilot-crest');
                if (crest) crest.setAttribute('data-f', id);
                if (after) after();
            };
            if (bz.getAttribute('data-faction') !== id && typeof factionGui !== 'undefined') {
                // Cables are swapped first; the bezel recolours after the new ones are in.
                bz.dataset.pendingFaction = id;
                // The swap waits for the faction art (up to 500 ms) and any running swap; tint the bezel right away
                // so its colour follows the click. Read the hull tones off a probe so screen-frame.css stays the source.
                try {
                    // Measuring forces a style recalc of the whole page: read each faction's hull tones only once.
                    const cache = this._hullTones || (this._hullTones = {});
                    if (!cache[id]) {
                        const probe = document.createElement('div');
                        probe.className = 'vf-bezel';
                        probe.setAttribute('data-faction', id);
                        probe.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden;pointer-events:none';
                        bz.parentNode.appendChild(probe);
                        const cs = getComputedStyle(probe);
                        const tones = ['--hull', '--hull-lit', '--hull-dark'].map((k) => [k, cs.getPropertyValue(k).trim()]).filter((t) => t[1]);
                        probe.remove();
                        if (tones.length) cache[id] = tones;
                    }
                    (cache[id] || []).forEach((t) => bz.style.setProperty(t[0], t[1]));
                } catch (e) { /* the swap recolours it */ }
                bz.style.setProperty('--retro-ink', accent);
                bz.style.setProperty('--color-primary', accent);
                factionGui.swap(id, applyBezel);
            } else {
                // Back on the shown faction: this pick is the newest, so it clears any earlier tint.
                // Cancel an in-flight swap for another faction — otherwise its late apply would
                // paint the wrong bezel and skip content (pendingFaction mismatch → blank card).
                if (typeof factionGui !== 'undefined' && factionGui.cancelPending) factionGui.cancelPending();
                bz.dataset.pendingFaction = id;
                applyBezel();
            }
        } else { paint(); if (after) after(); }
    },
    /** Default player hull drawn in the faction's silhouette and colours. */
    renderFactionShipPreview(id, attempt) {
        const tries = attempt || 0;
        clearTimeout(this._shipPreviewTimer);
        // After a page refresh the ship assets / managers load asynchronously: retry until ready.
        const retry = () => {
            if (tries >= 60) return;
            this._shipPreviewTimer = setTimeout(() => {
                if (this.overlay && this.pendingFaction === id) this.renderFactionShipPreview(id, tries + 1);
            }, 150);
        };
        const canvas = this.overlay && this.overlay.querySelector('.profile-faction-ship');
        const ctx = canvas && canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const loader = typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader;
        if (!loader || (loader.isLoaded && !loader.isLoaded())
            || typeof shipConfigManager === 'undefined' || !shipConfigManager.getMergedModel) { retry(); return; }
        try {
            const inStart = this.mode === 'create' && !!this.overlay.querySelector('.profile-kit-ship');
            const shipId = inStart ? this.startShipId() : 'player_scrap';
            if (inStart) this.renderKitShipInfo();
            const model = Object.assign({}, shipConfigManager.getMergedModel(shipId), { id: shipId, faction: id, factionPreview: true });
            if (inStart) {
                const dis = {};
                (this.currentKit().off || []).forEach((a) => { dis[a] = true; });
                model.previewDisabledAreas = dis;
                model.previewCoreGun = this.currentKit().coreGun || null;
                model.previewSingleGun = true;
                model.previewWeapon2 = (this.currentKit().bonus || {}).weapon2 || null;
                model.previewWingRows = this.startWingRows();
            }
            if (typeof shipLoadoutManager !== 'undefined' && shipLoadoutManager.applyLayoutToModel) {
                shipLoadoutManager.applyLayoutToModel(model, shipId);
            }
            model.faction = id;
            const mw = Math.max(1, model.width || 20);
            const mh = Math.max(1, model.height || 16);
            // Start step: same voxel lattice as in-game combat (PLAYER_FOOTPRINT fit),
            // then an integer UI multiply so CSS can show it 1:1 without stretching.
            let scale;
            if (inStart) {
                const footW = 18;
                const unit = footW / 36;
                const combatFit = Math.min(unit, (footW * 1.3) / mw, (footW * 1.3) / mh);
                // Prefer ~280px tall preview; keep integer zoom over combatFit.
                const want = 280;
                const mul = Math.max(1, Math.round(want / Math.max(1, mh * combatFit)));
                scale = Math.max(0.25, combatFit * mul);
                const pad = 8;
                const gw = Math.max(1, Math.round(mw * scale) + pad * 2);
                const gh = Math.max(1, Math.round(mh * scale) + pad * 2);
                if (canvas.width !== gw || canvas.height !== gh) {
                    canvas.width = gw;
                    canvas.height = gh;
                }
                // Intrinsic bitmap aspect only — never force 320/224 (that stretched ships soft).
                canvas.style.width = '';
                canvas.style.height = '';
                canvas.style.aspectRatio = 'auto';
                canvas.style.maxWidth = 'min(72%, 420px)';
                canvas.style.maxHeight = 'min(72%, 320px)';
                canvas.style.objectFit = 'contain';
                canvas.style.imageRendering = 'pixelated';
            } else {
                canvas.style.maxWidth = '';
                canvas.style.maxHeight = '';
                canvas.style.objectFit = '';
                canvas.style.aspectRatio = '';
                scale = Math.max(1, Math.floor(Math.min((canvas.width - 16) / mw, (canvas.height - 16) / mh)));
            }
            ctx.imageSmoothingEnabled = false;
            const ox = Math.floor((canvas.width - mw * scale) / 2), oy = Math.floor((canvas.height - mh * scale) / 2);
            const lay = model.layout || {};
            const gunMods = (lay.modules || []).filter((m) => m && m.kind === 'weapon');
            const fs = loader.resolveModuleFactionStyle ? loader.resolveModuleFactionStyle(model) : undefined;
            // SETUP kit switching must stay snappy: skip getImageData measure (full-canvas
            // readback per gun) and draw straight from layout boxes.
            if (inStart) {
                loader.renderShip(ctx, model, ox, oy, scale, null, 0, { showThrusterGlow: true, allowColorMountSprites: true });
                const boxes = gunMods.map((m) => ({
                    x: ox + (Number(m.x) || 0) * scale,
                    y: oy + (Number(m.y) || 0) * scale,
                    w: Math.max(1, Math.round((Number(m.width) || 4) * scale)),
                    h: Math.max(1, Math.round((m.height != null ? Number(m.height) : (Number(m.width) || 4)) * scale)),
                    slot: Number(m.slotIndex) || 0
                }));
                this.previewWeaponBoxes(model).filter((b) => b.empty).forEach((b) => {
                    boxes.push({ x: ox + b.x * scale, y: oy + b.y * scale, w: b.width * scale, h: b.height * scale, slot: b.slot });
                });
                this._previewDraw = { boxes };
                return;
            }
            // Solid pixels of one gun drawn alone: its bounds, with thin strays (soft shadow lips) trimmed away.
            const measure = (m) => {
                const t2 = document.createElement('canvas');
                t2.width = canvas.width; t2.height = canvas.height;
                const c2 = t2.getContext('2d');
                c2.imageSmoothingEnabled = false;
                loader.withShipVoxelRaster(model, ox, oy, scale, () => {
                    loader.renderShipModule(c2, m, Math.round(ox + m.x * scale), Math.round(oy + m.y * scale),
                        Math.max(1, Math.round(m.width * scale)), Math.max(1, Math.round((m.height != null ? m.height : m.width) * scale)),
                        null, 0, { showThrusterGlow: true, allowColorMountSprites: true }, fs);
                });
                const p2 = c2.getImageData(0, 0, canvas.width, canvas.height).data;
                const colN = new Array(canvas.width).fill(0), rowN = new Array(canvas.height).fill(0);
                for (let i = 3; i < p2.length; i += 4) {
                    if (p2[i] >= 200) { const k = i >> 2, cx = k % canvas.width; colN[cx]++; rowN[(k - cx) / canvas.width]++; }
                }
                const span = (arr) => { const mx = Math.max.apply(null, arr); let lo = -1, hi = -1; for (let i = 0; i < arr.length; i++) if (mx && arr[i] >= mx * 0.6) { if (lo < 0) lo = i; hi = i; } return [lo, hi]; };
                const [x0, x1] = span(colN), [y0, y1] = span(rowN);
                return x1 >= 0 ? { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } : null;
            };
            // Single nose / core guns: nudge the gun so its body sits on the horizontal middle of its area.
            gunMods.filter((m) => m.mountSegment !== 'wing' && !m.side).forEach((m) => {
                try {
                    const bx = measure(m);
                    const area = m.mountSegment || ((Number(m.slotIndex) || 0) === 0 ? 'front' : 'center');
                    const seg = (lay.segments || []).find((sg) => sg.id === area) || (lay.segments || []).find((sg) => sg.id === 'front');
                    if (!bx || !seg) return;
                    const dx = ((ox + (seg.x + seg.width / 2) * scale) - (bx.x + bx.w / 2)) / scale;
                    if (Math.abs(dx) >= 0.5) m.x += Math.round(dx * 2) / 2;
                } catch (e3) { /* keep the original spot */ }
            });
            // Same renderer and options as the in-game player ship, no extra outline or filter.
            const tmp = document.createElement('canvas');
            tmp.width = canvas.width; tmp.height = canvas.height;
            const tctx = tmp.getContext('2d');
            tctx.imageSmoothingEnabled = false;
            loader.renderShip(tctx, model, ox, oy, scale, null, 0, { showThrusterGlow: true, allowColorMountSprites: true });
            ctx.drawImage(tmp, 0, 0);
            // The outline hugs each gun as it is drawn now.
            const boxes = [];
            gunMods.forEach((m) => { try { const bx = measure(m); if (bx) boxes.push(Object.assign(bx, { slot: Number(m.slotIndex) || 0 })); } catch (e2) { /* keep the other boxes */ } });
            // Empty wing slots have nothing to measure: estimated boxes, converted to canvas px.
            this.previewWeaponBoxes(model).filter((b) => b.empty).forEach((b) => boxes.push({ x: ox + b.x * scale, y: oy + b.y * scale, w: b.width * scale, h: b.height * scale, slot: b.slot }));
            this._previewDraw = { boxes };
        } catch (e) {
            /* preview is cosmetic, but assets may still be arriving */
            retry();
        }
    },
    /** Weapon mount boxes of the previewed hull in model px: placed guns plus the empty wing slots, always mirror-symmetric. */
    previewWeaponBoxes(model) {
        const lay = model.layout || {};
        const mw = model.width || lay.width || 20;
        const mods = (lay.modules || []).filter((m) => m && m.kind === 'weapon').map((m) => ({ slotIndex: Number(m.slotIndex) || 0, wing: m.mountSegment === 'wing' }));
        const boxes = [];
        // Wing slots without a gun yet: one pair per slot row on the wing, like the hangar's empty markers.
        const segs = lay.segments || [];
        const wl = segs.find((sg) => sg.id === 'wingLeft'), wr = segs.find((sg) => sg.id === 'wingRight');
        // A fresh pilot has no wing guns unless the kit opens a wing level (same rule as the HULL AREAS list).
        const slm = typeof shipLoadoutManager !== 'undefined' ? shipLoadoutManager : null;
        const kit = this.currentKit ? this.currentKit() : null;
        const rows = kit && slm && this.startWingRows ? this.startWingRows(kit) : 0;
        if (wl && wr) {
            for (let i = 1; i <= rows; i++) {
                if (mods.some((m) => m.slotIndex === i && m.wing)) continue;
                const w = 8, h = 8;
                const cy = wl.y + wl.height * (i - 0.5) / rows;
                const x = Math.round(wl.x + wl.width * (1 - 0.36) - w / 2);
                boxes.push({ x, y: Math.round(cy - h / 2), width: w, height: h, empty: true, slot: i });
                boxes.push({ x: Math.round(mw - x - w), y: Math.round(cy - h / 2), width: w, height: h, empty: true, slot: i });
            }
        }
        // Drop duplicates (same box twice after mirroring).
        const uniq = {};
        return boxes.filter((b) => { const k = [b.x, b.y, b.width, b.height].join(','); if (uniq[k]) return false; uniq[k] = 1; return true; });
    },
    /** Hovering the ship preview: outline every weapon mount on the ship with a soft pulse; `slot` limits it to one weapon slot. on=false clears it. */
    highlightPreviewWeapon(on, slot) {
        const canvas = this.overlay && this.overlay.querySelector('.profile-faction-ship');
        if (this._fxRaf) { cancelAnimationFrame(this._fxRaf); this._fxRaf = 0; }
        let fx = this.overlay && this.overlay.querySelector('.profile-faction-ship-fx');
        if (!on || !canvas || !this._previewDraw) { if (fx) fx.getContext('2d').clearRect(0, 0, fx.width, fx.height); return; }
        const d = this._previewDraw;
        const mods = (d.boxes || []).filter((b) => slot == null || b.slot === slot);
        if (!mods.length) { if (fx) fx.getContext('2d').clearRect(0, 0, fx.width, fx.height); return; }
        if (!fx) {
            fx = document.createElement('canvas');
            fx.className = 'profile-faction-ship-fx';
            canvas.insertAdjacentElement('afterend', fx);
        }
        fx.width = canvas.width; fx.height = canvas.height;
        fx.style.cssText = `position:absolute;pointer-events:none;left:${canvas.offsetLeft}px;top:${canvas.offsetTop}px;width:${canvas.offsetWidth}px;height:${canvas.offsetHeight}px;image-rendering:pixelated;`;
        const c = fx.getContext('2d');
        const col = this.pendingFaction && this.getFactionColor ? (this.getFactionColor(this.pendingFaction) || '#9fd6ff') : '#9fd6ff';
        const t0 = performance.now();
        const frame = (now) => {
            if (!fx.isConnected) return;
            const t = (now - t0) / 1000;
            c.clearRect(0, 0, fx.width, fx.height);
            c.strokeStyle = col; c.lineWidth = 1;
            c.globalAlpha = Math.min(1, t * 4) * (0.55 + 0.35 * Math.sin(t * 3));
            mods.forEach((m) => {
                c.strokeRect(Math.round(m.x) - 1.5, Math.round(m.y) - 1.5, Math.round(m.w) + 3, Math.round(m.h) + 3);
            });
            this._fxRaf = requestAnimationFrame(frame);
        };
        this._fxRaf = requestAnimationFrame(frame);
    },
    getFactionLabel(id) {
        if (typeof planetConfigManager !== 'undefined' && planetConfigManager.getFactionMeta) {
            const meta = planetConfigManager.getFactionMeta(id);
            if (meta && meta.label) return meta.label;
        }
        return String(id || '').toUpperCase();
    },
    getFactionColor(id) {
        if (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionColor) {
            return factionShipStyles.getFactionColor(id);
        }
        if (typeof planetConfigManager !== 'undefined' && planetConfigManager.getFactionPlanetTheme) {
            const theme = planetConfigManager.getFactionPlanetTheme(id);
            if (theme && theme.baseColor) return theme.baseColor;
        }
        return '#888888';
    },
});
// See renderEmblemAtSize's own comment: how far off exact 1:1 the crest bitmap is rendered,
// to just barely break the moiré against the global scanline overlay.
ProfileSelectionManager.EMBLEM_OVERSAMPLE = 1.35;
