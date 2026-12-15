"use strict";

// Launch cutscene after new-pilot creation, clamped to the bezel screen opening
// (--fr-open-*). Style follows the chosen story path (hunt / escort / raid /
// salvage / …) so each story feels different before the home-station handoff.
// SKIP-able after a short arm delay.
class LaunchCutsceneManager {
    constructor() {
        this.active = false;
        this.phase = null;
        this._onDone = null;
        this._raf = 0;
        this._startT = 0;
        this._phaseStartT = 0;
        this.overlay = null;
        this.canvas = null;
        this.ctx = null;
        this._planet = null;
        this._shipImg = null;
        this._shipImgKey = null;
        this._faction = 'pirate';
        this._story = null;
        this._style = 'lift';
        this._bits = null;
        this._keyHandler = null;
        this._dialogue = [];
        this._dialogIndex = 0;
        this._musicOwned = false;
        // Title → dialogue lines → act → exit. Dialogue advances on timer or input.
        this.durations = { title: 2600, dialog: 0, act: 2800, exit: 900 };
        this._typeMs = 32; // dialog: ms per character (typewriter); lines wait for ENTER / click
    }

    isActive() { return !!this.active; }

    /** Resolve a cutscene style id from story metadata. */
    resolveStyle(story, faction) {
        const cut = String((story && (story.cut || story.style)) || '').toLowerCase();
        if (cut) return cut;
        const t = String((story && story.missions && story.missions[0] && story.missions[0].type) || 'patrol').toLowerCase();
        const fac = String(faction || '').toLowerCase();
        if (fac === 'voidborn' && (t === 'patrol' || t === 'clear')) return 'rift';
        if (fac === 'machine' && (t === 'patrol' || t === 'clear')) return 'compile';
        return t;
    }

    play({ faction, shipId, profile, story, onDone }) {
        if (this.active) this._cleanup();
        this.active = true;
        this._onDone = (typeof onDone === 'function') ? onDone : null;
        this._faction = String(faction || (profile && profile.faction) || 'pirate').toLowerCase();
        this._story = story || (profile && profile.storyPath) || null;
        this._profile = profile || null;
        this._style = this.resolveStyle(this._story, this._faction);
        this._bits = this._seedBits();
        const pilotName = (profile && profile.name) || (story && story.pilotName) || 'YOU';
        this._pilotName = String(pilotName).toUpperCase();
        this._dialogue = (typeof VFStoryDialogue !== 'undefined' && VFStoryDialogue.forStory)
            ? VFStoryDialogue.forStory(this._story, { faction: this._faction, pilotName: pilotName })
            : [];
        this._dialogIndex = 0;
        this._npcLookCache = Object.create(null);
        this._skipArmedAt = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 500;
        this._buildOverlay();
        this._loadShipImage(shipId, this._faction);
        if (typeof HeroPlanetBackdrop !== 'undefined') {
            this._planet = new HeroPlanetBackdrop();
            this._planet.setFaction(this._faction);
            this._planet.mount(this.overlay);
            this._planet.el.classList.add('launch-cutscene-planet');
            // Homeworld as a horizon under the ship: the card sits on top, the scene below it.
            const planet = this._planet;
            planet._stageRect = () => ({
                x: 0, y: 0, w: planet.W, h: planet.H,
                cx: planet.W * 0.5, cy: planet.H * 1.04, r: Math.min(planet.W, planet.H) * 0.42
            });
            planet.draw(false);
        }
        this._mountStars();
        this._startIntroMusic();
        this._startT = 0;
        this._phaseStartT = 0;
        this.setPhase('title');
        const loop = (t) => {
            if (!this.active) return;
            if (!this._startT) { this._startT = t; this._phaseStartT = t; }
            this._tick(t);
            this._raf = requestAnimationFrame(loop);
        };
        this._raf = requestAnimationFrame(loop);
    }

    /** Star field behind the planet (own canvas, so the stars never paint over it). */
    _mountStars() {
        const cv = document.createElement('canvas');
        cv.className = 'launch-cutscene-stars';
        this.overlay.insertBefore(cv, this.overlay.firstChild);
        let s = 7;
        const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
        this._stars = Array.from({ length: 220 }, () => ({ x: rnd(), y: rnd(), d: rnd(), tint: rnd() }));
        this._starCanvas = cv;
    }

    _drawStars() {
        const cv = this._starCanvas;
        if (!cv || !this.W) return;
        if (cv.width !== this.W || cv.height !== this.H) { cv.width = this.W; cv.height = this.H; }
        const c = cv.getContext('2d');
        const time = performance.now() / 1000;
        const accent = this._accent();
        c.clearRect(0, 0, cv.width, cv.height);
        for (let i = 0; i < this._stars.length; i++) {
            const st = this._stars[i];
            // Near stars are bigger, brighter and drift faster.
            const size = st.d > 0.93 ? 3 : (st.d > 0.65 ? 2 : 1);
            const y = (st.y * cv.height + time * (2 + st.d * 12)) % cv.height;
            c.globalAlpha = (0.3 + st.d * 0.6) * (0.8 + 0.2 * Math.sin(time * 2 + i));
            c.fillStyle = st.tint > 0.88 ? accent : (st.tint > 0.6 ? '#bcd4ff' : '#ffffff');
            c.fillRect((st.x * cv.width) | 0, y | 0, size, size);
        }
        c.globalAlpha = 1;
    }

    setPhase(phase) {
        this.phase = phase;
        this._phaseStartT = 0;
        if (this.overlay) this.overlay.setAttribute('data-phase', phase);
    }

    skip() {
        const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        if (this._skipArmedAt && now < this._skipArmedAt) return;
        this._finish();
    }

    /** Advance one dialogue line, or finish dialogue → act. */
    advanceDialogue() {
        if (!this.active || this.phase !== 'dialog') return false;
        // First press finishes the typewriter, the next one moves on.
        if (this._typing && this._typing.shown < this._typing.text.length) {
            this._typing.shown = this._typing.text.length;
            this._applyTyping();
            return true;
        }
        if (this._dialogIndex < this._dialogue.length - 1) {
            this._dialogIndex += 1;
            this._phaseStartT = 0;
            this._renderDialogCard();
            return true;
        }
        this.setPhase('act');
        this._renderDialogCard();
        return true;
    }

    _startIntroMusic() {
        this._musicOwned = false;
        if (typeof soundManager === 'undefined' || !soundManager.musicEnabled) return;
        try {
            // Scene cue through SoundManager so role/tempo/STYLE update with the track.
            if (soundManager.startStoryIntroMusic) {
                this._musicOwned = !!soundManager.startStoryIntroMusic(this._faction);
                return;
            }
            if (typeof vfTrackerManager === 'undefined' || !vfTrackerManager.play) return;
            if (soundManager.ensureContext) soundManager.ensureContext();
            if (soundManager._applyMusicScene) soundManager._applyMusicScene('intro', this._faction);
            const keys = (soundManager.introTrackKeys)
                ? soundManager.introTrackKeys(null, this._faction)
                : ['intro:' + this._faction, 'intro', 'title-intro'];
            const target = vfTrackerManager.firstPlayableKey
                ? vfTrackerManager.firstPlayableKey(keys)
                : (keys[0] || 'intro');
            if (!target) return;
            vfTrackerManager.play(target, null, {
                fade: 0.95, fadeIn: 0.75, force: true, forceScene: true,
                galaxyFaction: this._faction
            });
            this._musicOwned = true;
        } catch (e) { this._musicOwned = false; }
    }

    _restoreMenuMusic() {
        if (!this._musicOwned) return;
        this._musicOwned = false;
        try {
            if (typeof soundManager !== 'undefined' && soundManager.startMenuMusic) {
                // Hub scene after story intro — force menu role back on.
                if (soundManager._applyMusicScene) soundManager._applyMusicScene('menu');
                soundManager.startMenuMusic();
            }
        } catch (e) { /* ignore */ }
    }

    _seedBits() {
        const bits = [];
        let s = 2166136261;
        const raw = String((this._story && this._story.id) || this._style) + '|' + this._faction;
        for (let i = 0; i < raw.length; i++) { s ^= raw.charCodeAt(i); s = Math.imul(s, 16777619); }
        const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
        for (let i = 0; i < 48; i++) bits.push({ x: rnd(), y: rnd(), v: 0.3 + rnd() * 1.2, s: 1 + (rnd() * 3) | 0 });
        return bits;
    }

    _buildOverlay() {
        const overlay = document.createElement('div');
        overlay.className = 'launch-cutscene';
        overlay.setAttribute('data-cut', this._style);
        const canvas = document.createElement('canvas');
        canvas.className = 'launch-cutscene-canvas';
        overlay.appendChild(canvas);
        const card = document.createElement('div');
        card.className = 'launch-cutscene-card';
        const esc = (s) => String(s || '').replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[ch]));
        const title = (this._story && this._story.title) || 'LAUNCH';
        const blurb = (typeof VFStoryDialogue !== 'undefined' && VFStoryDialogue.plainBlurb)
            ? VFStoryDialogue.plainBlurb(this._story)
            : ((this._story && this._story.blurb) || '');
        this._titleText = String(title);
        this._blurbText = String(blurb);
        this._escHtml = esc;
        card.innerHTML = this._cardHtmlTitle();
        overlay.appendChild(card);
        this._card = card;
        this._mountPortraits();
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'launch-cutscene-skip';
        skipBtn.textContent = 'SKIP ▶';
        skipBtn.addEventListener('click', () => this.skip());
        overlay.appendChild(skipBtn);
        const hint = document.createElement('div');
        hint.className = 'launch-cutscene-hint';
        hint.textContent = 'ENTER / CLICK · NEXT';
        overlay.appendChild(hint);
        this._hint = hint;
        // Body (not <html>): stay in the same stacking tree as #vf-bezel so the
        // hull band covers the rim; CSS clamps us to --fr-open-*.
        document.body.appendChild(overlay);
        this.overlay = overlay;
        overlay.setAttribute('data-phase', this.phase || 'title');
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.ctx.imageSmoothingEnabled = false;
        this._syncSize();
        this._resizeHandler = () => this._syncSize();
        window.addEventListener('resize', this._resizeHandler);
        this._clickHandler = (e) => {
            if (!this.active) return;
            if (e.target && e.target.closest && e.target.closest('.launch-cutscene-skip')) return;
            if (this.phase === 'dialog') {
                e.preventDefault();
                this.advanceDialogue();
            } else if (this.phase === 'title' && this._dialogue.length) {
                e.preventDefault();
                this._dialogIndex = 0;
                this.setPhase('dialog');
                this._renderDialogCard();
            }
        };
        overlay.addEventListener('click', this._clickHandler);
        this._keyHandler = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                this.skip();
                return;
            }
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                if (this.phase === 'dialog') this.advanceDialogue();
                else if (this.phase === 'title' && this._dialogue.length) {
                    this._dialogIndex = 0;
                    this.setPhase('dialog');
                    this._renderDialogCard();
                } else if (this.phase === 'title' || this.phase === 'act' || this.phase === 'exit') this.skip();
            }
        };
        setTimeout(() => {
            if (!this.active || this._keyHandlerBound) return;
            document.addEventListener('keydown', this._keyHandler, true);
            this._keyHandlerBound = true;
        }, 0);
    }

    /** First mission line for the title card — what happens after this intro. */
    _firstMissionHint() {
        const m = this._story && this._story.missions && this._story.missions[0];
        if (!m) return 'Open the lane and survive your first sortie.';
        const name = String(m.name || 'SORTIE').toUpperCase();
        const type = String(m.type || 'patrol').replace(/_/g, ' ').toUpperCase();
        return 'First mission: ' + name + ' · ' + type;
    }

    _cardHtmlTitle() {
        const esc = this._escHtml || ((s) => String(s || ''));
        const faces = this._pilotFaceHtml() + this._giverFaceHtml('BRIEFING');
        return `<div class="launch-cutscene-kicker">STORY BRIEFING</div>` +
            `<div class="launch-cutscene-faces" aria-hidden="true">${faces}</div>` +
            `<div class="launch-cutscene-title">${esc(this._titleText)}</div>` +
            (this._blurbText ? `<div class="launch-cutscene-blurb">${esc(this._blurbText)}</div>` : '') +
            `<div class="launch-cutscene-next">${esc(this._firstMissionHint())}</div>` +
            `<div class="launch-cutscene-cast"><span>PILOT · ${esc(this._pilotName || 'YOU')}</span><span>BRIEFING · MISSION GIVER</span></div>`;
    }

    /** Stable NPC look seed from speaker name + faction. */
    _npcLook(who) {
        const key = String(who || 'VOICE').toUpperCase();
        if (this._npcLookCache[key]) return this._npcLookCache[key];
        let seed = 2166136261;
        const raw = key + '|' + this._faction;
        for (let i = 0; i < raw.length; i++) { seed ^= raw.charCodeAt(i); seed = Math.imul(seed, 16777619); }
        const look = (typeof heroPortrait !== 'undefined' && heroPortrait.randomLook)
            ? heroPortrait.randomLook(this._faction, seed >>> 0)
            : { faction: this._faction, v: seed % 16 };
        this._npcLookCache[key] = look;
        return look;
    }

    _pilotFaceHtml() {
        if (typeof heroPortrait === 'undefined' || !heroPortrait.html) return '';
        const accent = this._accent();
        const look = (this._profile && this._profile.portrait)
            || (typeof heroPortrait.heroLook === 'function' ? heroPortrait.heroLook(this._faction) : { faction: this._faction, v: 0 });
        return `<div class="launch-cutscene-face is-pilot" title="${this._escHtml(this._pilotName || 'PILOT')}">${heroPortrait.html(look, accent, { nobg: true })}</div>`;
    }

    _giverFaceHtml(who) {
        if (typeof heroPortrait === 'undefined' || !heroPortrait.html) return '';
        const accent = this._accent();
        const look = this._npcLook(who || 'COMMAND');
        return `<div class="launch-cutscene-face is-giver" title="${this._escHtml(who || 'MISSION GIVER')}">${heroPortrait.html(look, accent, { nobg: true })}</div>`;
    }

    _cardHtmlDialog(line, index, total) {
        const esc = this._escHtml || ((s) => String(s || ''));
        const who = esc(line && line.who);
        const text = esc(line && line.text);
        const step = `${index + 1}/${total}`;
        const isPilot = !!(line && line.role === 'pilot');
        const role = isPilot ? 'YOUR PILOT' : 'MISSION GIVER';
        const face = isPilot ? this._pilotFaceHtml() : this._giverFaceHtml(line && line.who);
        return `<div class="launch-cutscene-kicker">TRANSMISSION · ${esc(step)}</div>` +
            `<div class="launch-cutscene-row">` +
            face +
            `<div class="launch-cutscene-body">` +
            `<div class="launch-cutscene-speaker">${who}</div>` +
            `<div class="launch-cutscene-role">${esc(role)}</div>` +
            `<div class="launch-cutscene-line">${text}</div>` +
            `</div></div>` +
            `<div class="launch-cutscene-title-mini">${esc(this._titleText)} · ${esc(this._firstMissionHint())}</div>`;
    }

    /** Escaped line with everything that names a goal (mission, place, cargo, what to do) marked. */
    _goalHtml(text, shown) {
        const names = [this._story && this._story.title]
            .concat(((this._story && this._story.missions) || []).map((m) => m.name))
            .filter(Boolean).map((n) => String(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        const words = 'lane \\d+|chain market|black[- ]box|black run|supply line|jump ?gate|escort\\w*|convoys?|freighters?|patrol\\w*|intercept\\w*|'
            + 'ambush\\w*|probes?|salvage\\w*|defend\\w*|dock|yard|tows?|parts|hulls?|wrecks?|raid\\w*|loot|duel\\w*|arenas?|banners?|mines?|ore|crystal|scrap|'
            + 'credits|cargo|holds?|range|target\\w*|rift|ring|signal|forges?|feedstock|hex|route|lane|border|edge|kill\\w*|clear\\w*';
        const re = new RegExp('\\b(?:' + names.concat(words).join('|') + ')\\b', 'gi');
        const esc = this._escHtml || ((v) => String(v));
        const cutText = String(text).slice(0, shown);
        let out = '';
        let at = 0;
        let m;
        // Ranges come from the full line, so a goal is already marked while it is still being typed.
        while ((m = re.exec(String(text))) && m.index < cutText.length) {
            out += esc(cutText.slice(at, m.index)) + '<b class="launch-goal">' + esc(cutText.slice(m.index, m.index + m[0].length)) + '</b>';
            at = m.index + m[0].length;
        }
        return out + esc(cutText.slice(at));
    }

    _applyTyping() {
        const ty = this._typing;
        const el = this._card && this._card.querySelector('.launch-cutscene-line');
        if (!ty || !el) return;
        el.innerHTML = this._goalHtml(ty.text, ty.shown);
        const done = ty.shown >= ty.text.length;
        this._card.classList.toggle('is-talking', !done);
        if (this._hint) this._hint.textContent = done ? 'ENTER / CLICK · NEXT ▼' : 'ENTER / CLICK · SKIP TEXT';
    }

    _mountPortraits() {
        if (!this._card) return;
        if (typeof voxelPortrait !== 'undefined' && voxelPortrait.scan) voxelPortrait.scan(this._card);
    }

    _renderDialogCard() {
        if (!this._card) return;
        if (this.phase === 'title') {
            this._card.innerHTML = this._cardHtmlTitle();
            this._mountPortraits();
            if (this._hint) this._hint.style.opacity = '0.35';
            return;
        }
        if (this.phase === 'dialog' && this._dialogue.length) {
            const line = this._dialogue[this._dialogIndex] || this._dialogue[0];
            this._card.innerHTML = this._cardHtmlDialog(line, this._dialogIndex, this._dialogue.length);
            this._mountPortraits();
            if (this._hint) this._hint.style.opacity = '1';
            this._typing = { text: String((line && line.text) || ''), shown: 0, t0: 0 };
            this._applyTyping();
            return;
        }
        // Act / exit: keep last line dim, or fall back to synopsis.
        if (this._dialogue.length) {
            const line = this._dialogue[Math.min(this._dialogIndex, this._dialogue.length - 1)];
            this._card.innerHTML = this._cardHtmlDialog(line, Math.min(this._dialogIndex, this._dialogue.length - 1), this._dialogue.length);
            const el = this._card.querySelector('.launch-cutscene-line');
            if (el && line) el.innerHTML = this._goalHtml(String(line.text || ''), String(line.text || '').length);
            this._card.classList.remove('is-talking');
        } else {
            this._card.innerHTML = this._cardHtmlTitle();
        }
        this._mountPortraits();
        if (this._hint) this._hint.style.opacity = '0';
    }

    _syncSize() {
        if (!this.canvas || !this.overlay) return;
        // Match the screen-opening box (not the full viewport).
        const box = this.overlay.getBoundingClientRect();
        const w = Math.max(1, Math.round(box.width));
        const h = Math.max(1, Math.round(box.height));
        const dpr = window.devicePixelRatio || 1;
        this.canvas.width = Math.round(w * dpr);
        this.canvas.height = Math.round(h * dpr);
        this.canvas.style.width = w + 'px';
        this.canvas.style.height = h + 'px';
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.ctx.imageSmoothingEnabled = false;
        this.W = w;
        this.H = h;
    }

    _loadShipImage(shipId, faction, attempt) {
        if (typeof shipRenderer === 'undefined' || !shipRenderer.renderShipPreview || typeof shipConfigManager === 'undefined' || !shipConfigManager.getMergedModel) return;
        if (typeof spriteLoader !== 'undefined' && spriteLoader.isLoaded && !spriteLoader.isLoaded()) {
            const retry = () => { this._shipImgKey = null; this._loadShipImage(shipId, faction); };
            window.addEventListener('vf-sprites-loaded', retry, { once: true });
            // Safety net: if 'vf-sprites-loaded' already fired before this listener attached
            // (sprites finished loading between the isLoaded() check above and here), the
            // listener would wait forever — poll once as a backstop so the ship isn't lost.
            setTimeout(() => {
                if (typeof spriteLoader !== 'undefined' && spriteLoader.isLoaded && spriteLoader.isLoaded()) {
                    window.removeEventListener('vf-sprites-loaded', retry);
                    retry();
                }
            }, 300);
            return;
        }
        const id = shipId || 'player_scrap';
        const cacheKey = id + '|' + faction;
        if (this._shipImgKey === cacheKey) return;
        try {
            const model = shipConfigManager.getMergedModel(id);
            if (!model) { this._shipImgKey = null; return; }
            const cfg = shipConfigManager.getConfig && shipConfigManager.getConfig(id);
            if (faction && !(cfg && cfg.custom)) model.faction = faction;
            const inner = document.createElement('canvas');
            inner.width = 60; inner.height = 80;
            shipRenderer.renderShipPreview(inner, model, 1);
            // spriteLoader.isLoaded() can be true while this specific ship's data/sprite frame
            // isn't actually settled yet (this cutscene fires ~40ms after profile creation) —
            // renderShipPreview then silently draws nothing. Retry a few times instead of
            // caching that blank frame forever (cacheKey below would stop any further attempt).
            const n = attempt || 0;
            if (n < 5 && this._canvasIsBlank(inner)) {
                setTimeout(() => this._loadShipImage(shipId, faction, n + 1), 120);
                return;
            }
            const img = new Image();
            img.onload = () => { if (this._shipImgKey === cacheKey) this._shipImg = img; };
            img.src = inner.toDataURL();
            this._shipImgKey = cacheKey;
        } catch (err) { this._shipImgKey = null; }
    }

    /** True when every pixel is fully transparent (a failed/blank ship render). */
    _canvasIsBlank(canvas) {
        try {
            const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
            for (let i = 3; i < data.length; i += 4) {
                if (data[i] > 0) return false;
            }
            return true;
        } catch (err) { return false; }
    }

    _tick(t) {
        if (!this._phaseStartT) this._phaseStartT = t;
        const elapsed = t - this._phaseStartT;
        const dur = this.durations[this.phase] || 0;
        const p = Math.min(1, dur ? elapsed / dur : 1);
        if (this.phase === 'dialog' && this._typing && this._typing.shown < this._typing.text.length) {
            if (!this._typing.t0) this._typing.t0 = t;
            const n = Math.min(this._typing.text.length, Math.floor((t - this._typing.t0) / this._typeMs));
            if (n !== this._typing.shown) { this._typing.shown = n; this._applyTyping(); }
        }
        if (this._card) {
            let op = 0;
            if (this.phase === 'title') op = Math.min(1, p * 3);
            else if (this.phase === 'dialog') {
                // Fresh line fade-in each beat.
                op = 1;
            } else if (this.phase === 'act') op = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
            else op = Math.max(0, 1 - p * 2);
            this._card.style.opacity = String(op);
        }
        // During title/dialog the ship holds the idle pose (p≈0).
        const drawP = (this.phase === 'act' || this.phase === 'exit') ? p : 0;
        this._draw(drawP);
        if (this.phase === 'dialog') return; // dialogue waits for ENTER / click, never auto-advances
        if (elapsed >= dur) {
            if (this.phase === 'title') {
                if (this._dialogue.length) {
                    this._dialogIndex = 0;
                    this.setPhase('dialog');
                    this._renderDialogCard();
                } else {
                    this.setPhase('act');
                    this._renderDialogCard();
                }
            } else if (this.phase === 'dialog') {
                if (this._dialogIndex < this._dialogue.length - 1) {
                    this._dialogIndex += 1;
                    this._phaseStartT = 0;
                    this._renderDialogCard();
                } else {
                    this.setPhase('act');
                    this._renderDialogCard();
                }
            } else if (this.phase === 'act') this.setPhase('exit');
            else if (this.phase === 'exit') this._finish();
        }
    }

    _accent() {
        const pal = (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle)
            ? factionShipStyles.getFactionStyle(this._faction) : null;
        return (pal && (pal.accent || pal.hull)) || '#7ec8ff';
    }

    _drawShip(c, sx, sy, scale, alpha, rot) {
        if (!this._shipImg || !this._shipImgKey) return;
        const sh = 90 * scale;
        const sw = sh * (this._shipImg.width / this._shipImg.height || 0.73);
        c.save();
        c.globalAlpha = alpha;
        c.imageSmoothingEnabled = false;
        c.translate(sx, sy);
        if (rot) c.rotate(rot);
        c.drawImage(this._shipImg, -sw / 2, -sh / 2, sw, sh);
        c.restore();
    }

    _drawGlow(c, sx, sy, scale, accent, strength, rot) {
        const r = 18 * scale * (0.8 + strength);
        const gx = sx - Math.sin(rot || 0) * 30 * scale;
        const gy = sy + Math.cos(rot || 0) * 30 * scale;
        const g = c.createRadialGradient(gx, gy, 2, gx, gy, r);
        g.addColorStop(0, accent + 'cc');
        g.addColorStop(1, accent + '00');
        c.globalAlpha = 0.45 + strength * 0.5;
        c.fillStyle = g;
        c.beginPath();
        c.arc(gx, gy, r, 0, Math.PI * 2);
        c.fill();
        c.globalAlpha = 1;
    }

    _drawBits(c, accent, mode, p) {
        const bits = this._bits || [];
        c.fillStyle = accent;
        for (let i = 0; i < bits.length; i++) {
            const b = bits[i];
            let x = b.x * this.W, y = b.y * this.H;
            if (mode === 'ash') { y = ((b.y + p * b.v * 0.4) % 1) * this.H; x += Math.sin((p + b.x) * 8) * 6; }
            else if (mode === 'streak') { x = ((b.x + p * b.v) % 1) * this.W; }
            else if (mode === 'rift') { const a = (b.x + p) * Math.PI * 2; x = this.W * 0.5 + Math.cos(a) * (40 + b.y * 120); y = this.H * 0.5 + Math.sin(a) * (40 + b.y * 80); }
            else if (mode === 'grid') { x = Math.floor(b.x * 16) / 16 * this.W; y = Math.floor(b.y * 10) / 10 * this.H; }
            else { y = ((b.y + p * 0.15) % 1) * this.H; }
            c.globalAlpha = 0.25 + (i % 5) * 0.1;
            c.fillRect(x | 0, y | 0, b.s, b.s);
        }
        c.globalAlpha = 1;
    }

    /** The free strip of sky beside the card: everything that flies stays visible in it. */
    _flightBand() {
        const box = this.overlay.getBoundingClientRect();
        const card = this._card ? this._card.getBoundingClientRect() : null;
        let top = 60, bot = this.H - 80;
        if (card && card.height) {
            const above = card.top - box.top, below = box.bottom - card.bottom;
            if (below >= above) top = card.bottom - box.top + 40;
            else bot = card.top - box.top - 40;
        }
        if (bot - top < 90) { top = Math.max(50, this.H - 190); bot = this.H - 70; }
        return { top, bot, mid: (top + bot) / 2, h: bot - top };
    }

    /** Route of the story: launch point, the stops on the way, and the goal it ends on. */
    _route() {
        const W = this.W, b = this._flightBand(), st = this._style;
        const at = (x, y) => ({ x: W * x, y: b.top + b.h * y });
        const start = at(0.14, 0.75);
        const gate = at(0.86, 0.3);
        if (st === 'hunt' || st === 'raid') return { pts: [start, at(0.45, 0.35), at(0.68, 0.6), gate], target: at(0.68, 0.6), goal: 'gate', b };
        if (st === 'salvage') return { pts: [start, at(0.5, 0.25), gate], wreck: at(0.5, 0.8), goal: 'gate', b };
        if (st === 'defend') {
            const c = at(0.55, 0.5), r = Math.min(110, W * 0.14), ry = b.h * 0.34;
            const orbit = Array.from({ length: 9 }, (_, i) => {
                const a = Math.PI + (i / 8) * Math.PI * 2;
                return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * ry };
            });
            return { pts: [start].concat(orbit), station: c, goal: 'station', b };
        }
        if (st === 'rift') return { pts: [start, at(0.45, 0.5), at(0.78, 0.5)], goal: 'rift', b };
        if (st === 'patrol' || st === 'clear') return { pts: [start, at(0.34, 0.3), at(0.6, 0.75), gate], stops: true, goal: 'gate', b };
        return { pts: [start, at(0.5, 0.55), gate], goal: 'gate', b };
    }

    /** Point and heading at share u (0…1) of the route's length; corners are rounded by looking ahead. */
    _along(pts, u) {
        const lens = pts.slice(1).map((q, i) => Math.hypot(q.x - pts[i].x, q.y - pts[i].y));
        const total = lens.reduce((n, l) => n + l, 0) || 1;
        const point = (v) => {
            let d = Math.max(0, Math.min(1, v)) * total, i = 0;
            while (i < lens.length - 1 && d > lens[i]) { d -= lens[i]; i++; }
            const k = lens[i] ? d / lens[i] : 0;
            return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k };
        };
        const here = point(u);
        const a = point(Math.min(u, 0.96) - 0.03), z = point(Math.min(u, 0.96) + 0.04);
        return { x: here.x, y: here.y, rot: Math.atan2(z.x - a.x, a.y - z.y), share: (i) => lens.slice(0, i).reduce((n, l) => n + l, 0) / total };
    }

    _drawRoute(c, accent, route, u) {
        c.save();
        c.strokeStyle = accent;
        c.globalAlpha = 0.4;
        c.lineWidth = 2;
        c.setLineDash([4, 8]);
        c.beginPath();
        route.pts.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
        c.stroke();
        c.restore();
        if (!route.stops) return;
        const share = this._along(route.pts, 0).share;
        route.pts.slice(1, -1).forEach((q, i) => {
            const reached = u >= share(i + 1) - 0.01;
            c.fillStyle = reached ? accent : '#8a8a96';
            c.save();
            c.translate(q.x, q.y);
            c.rotate(Math.PI / 4);
            c.fillRect(-5, -5, 10, 10);
            c.restore();
        });
    }

    /** Jump gate / rift ring at the end of the route, named after the mission it leads to. */
    _drawGoal(c, accent, route, t) {
        const end = route.pts[route.pts.length - 1];
        const g = route.goal === 'station' ? route.station : end;
        if (route.goal !== 'station') {
            c.save();
            c.translate(g.x, g.y);
            c.strokeStyle = accent;
            c.lineWidth = 3;
            const pulse = 1 + Math.sin(t * 3) * 0.06;
            c.globalAlpha = 0.9;
            c.beginPath(); c.ellipse(0, 0, 26 * pulse, 40 * pulse, route.goal === 'rift' ? 0 : 0.5, 0, Math.PI * 2); c.stroke();
            c.globalAlpha = 0.3;
            c.beginPath(); c.ellipse(0, 0, 17 * pulse, 29 * pulse, route.goal === 'rift' ? 0 : 0.5, 0, Math.PI * 2); c.stroke();
            c.restore();
        }
        const m = this._story && this._story.missions && this._story.missions[0];
        c.globalAlpha = 0.95;
        c.fillStyle = '#ffd24a';
        c.font = 'bold 12px "Courier New", monospace';
        c.textAlign = 'center';
        c.fillText('▼ ' + String((m && m.name) || 'SORTIE').toUpperCase(), g.x, g.y - 50);
        c.globalAlpha = 1;
    }

    _draw(p) {
        const c = this.ctx;
        if (!c || !this.W) return;
        this._drawStars();
        c.clearRect(0, 0, this.W, this.H);
        const accent = this._accent();
        const st = this._style;
        const flying = this.phase === 'act' || this.phase === 'exit';
        const bitMode = st === 'compile' ? 'grid' : (st === 'escort' || st === 'patrol' ? 'streak' : 'ash');
        if (flying) this._drawBits(c, accent, bitMode, p + (this.phase === 'exit' ? 1 : 0));

        // One flight: most of the way during the act, the rest (into the goal) during the exit.
        const raw = !flying ? 0 : (this.phase === 'act' ? p * 0.8 : 0.8 + p * 0.2);
        const u = raw * raw * (3 - 2 * raw);
        const route = this._route();
        const t = performance.now() / 1000;
        const ship = this._along(route.pts, u);
        const into = route.goal === 'station' ? 0 : Math.max(0, (u - 0.9) / 0.1);   // shrinks into the gate
        const scale = 0.8 * (1 - into * 0.9), alpha = 1 - into;

        this._drawRoute(c, accent, route, u);
        this._drawGoal(c, accent, route, t);
        if (route.wreck) {
            this._drawDebris(c, accent, route.wreck.x, route.wreck.y - 6, 110, u, 0.8);
            this._drawWreck(c, route.wreck.x, route.wreck.y, 1, 1);
            if (Math.abs(ship.x - route.wreck.x) < 90) {                               // tractor beam while overhead
                c.strokeStyle = accent;
                c.globalAlpha = 0.45 + Math.sin(t * 14) * 0.25;
                c.lineWidth = 2;
                c.beginPath(); c.moveTo(ship.x, ship.y + 20); c.lineTo(route.wreck.x, route.wreck.y - 8); c.stroke();
                c.globalAlpha = 1;
            }
        }
        if (route.station) {
            this._drawStation(c, route.station.x, route.station.y, 0.9, 1);
            if (flying) this._drawThreats(c, accent, route.station.x, route.station.y, p);
        }
        if (route.target) {
            const hit = this._along(route.pts, 0).share(2);
            if (u < hit) this._drawTarget(c, route.target.x, route.target.y, t / 3, accent, 1);
            else if (u < hit + 0.15) {                                                  // the ship reaches it: it bursts
                const k = (u - hit) / 0.15;
                c.strokeStyle = '#ffb04a';
                c.globalAlpha = 1 - k;
                c.lineWidth = 4;
                c.beginPath(); c.arc(route.target.x, route.target.y, 10 + k * 46, 0, Math.PI * 2); c.stroke();
                c.globalAlpha = 1;
            }
        }
        if (st === 'escort') {
            // The freighters fly the same route, one behind the other: the ship leads them to the gate.
            [0.11, 0.2].forEach((lag) => {
                const f = this._along(route.pts, Math.max(0, u * (1 + lag) - lag));
                const back = lag * 420;
                const dx = u < lag ? Math.sin(f.rot) * back * (1 - u / lag) : 0;
                const dy = u < lag ? -Math.cos(f.rot) * back * (1 - u / lag) : 0;
                this._drawConvoyShip(c, f.x - dx * 0.4, f.y - dy * 0.4, 0.55 * (1 - into * 0.9), alpha, f.rot);
            });
        }
        const bob = flying ? 0 : Math.sin(t * 2) * 3;
        this._drawGlow(c, ship.x, ship.y + bob, scale, accent, flying ? 0.9 : 0.25, ship.rot);
        this._drawShip(c, ship.x, ship.y + bob, scale, alpha, ship.rot);
    }

    /** Broken hull silhouette for salvage/hull-recovery stories: a jagged fuselage, a
        torn-off panel hanging askew, and a couple of lit seam cracks. */
    _drawWreck(c, cx, cy, scale, alpha) {
        c.save();
        c.globalAlpha = alpha;
        c.translate(cx, cy);
        c.scale(scale, scale);
        c.fillStyle = '#23232b';
        c.beginPath();
        c.moveTo(-54, -10); c.lineTo(-20, -22); c.lineTo(18, -16); c.lineTo(50, -4);
        c.lineTo(46, 12); c.lineTo(10, 18); c.lineTo(-30, 14); c.lineTo(-54, 6);
        c.closePath();
        c.fill();
        c.save();
        c.translate(38, -26);
        c.rotate(0.5);
        c.fillStyle = '#1b1b22';
        c.fillRect(-14, -6, 28, 12);
        c.restore();
        c.strokeStyle = '#ffcf6a';
        c.globalAlpha = alpha * 0.8;
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(-20, -18); c.lineTo(-8, -4); c.lineTo(6, -10);
        c.stroke();
        c.restore();
        c.globalAlpha = 1;
    }

    /** Scattered debris chunks drifting slowly around a salvage point, seeded from the
        story's own RNG so the field is stable across the title/act phases. */
    _drawDebris(c, accent, cx, cy, spread, p, alpha) {
        const bits = this._bits || [];
        c.globalAlpha = alpha;
        for (let i = 0; i < 7; i++) {
            const b = bits[i] || { x: 0.2 * i, y: 0.3, v: 1 };
            const drift = (p * (0.15 + b.v * 0.1)) % 1;
            const x = cx + (b.x - 0.5) * spread;
            const y = cy + (b.y - 0.5) * spread * 0.6 - drift * 6;
            c.fillStyle = i % 3 === 0 ? accent : '#4a4a55';
            c.fillRect(x | 0, y | 0, 3 + (i % 2), 3 + (i % 2));
        }
        c.globalAlpha = 1;
    }

    /** Blocky outpost silhouette for defend stories: a central spire with a docking
        collar and one pulsing beacon light. */
    _drawStation(c, cx, cy, scale, alpha) {
        c.save();
        c.globalAlpha = alpha;
        c.translate(cx, cy);
        c.scale(scale, scale);
        c.fillStyle = '#2c2f38';
        c.fillRect(-10, -36, 20, 72);
        c.fillRect(-34, -8, 68, 16);
        c.fillStyle = '#1b1d24';
        c.fillRect(-10, -36, 20, 10);
        c.fillRect(-10, 26, 20, 10);
        c.fillStyle = '#ffcf6a';
        c.globalAlpha = alpha * (0.5 + Math.sin((this._startT || 0) * 0.01) * 0.3);
        c.fillRect(-2, -2, 4, 4);
        c.restore();
        c.globalAlpha = 1;
    }

    /** Small hostile markers converging on the defended point, closing in as the act plays out. */
    _drawThreats(c, accent, cx, cy, p) {
        for (let i = 0; i < 3; i++) {
            const a = (i / 3) * Math.PI * 2 + p * 1.5;
            const r = 140 - p * 70;
            const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.5;
            c.fillStyle = '#ff5a4a';
            c.globalAlpha = 0.7;
            c.beginPath();
            c.moveTo(x, y - 4); c.lineTo(x + 5, y + 4); c.lineTo(x - 5, y + 4);
            c.closePath();
            c.fill();
        }
        c.globalAlpha = 1;
    }

    /** Boxy freighter hull for escort stories — distinct from the player's own ship
        silhouette so the convoy reads as separate craft, not clones. */
    _drawConvoyShip(c, cx, cy, scale, alpha, tilt) {
        c.save();
        c.globalAlpha = alpha;
        c.translate(cx, cy);
        c.rotate(tilt || 0);
        c.scale(scale, scale);
        c.fillStyle = '#3a3f4c';
        c.fillRect(-10, -22, 20, 44);
        c.fillStyle = '#50566a';
        c.fillRect(-10, -22, 20, 8);
        c.fillStyle = '#ffcf6a';
        c.globalAlpha = alpha * 0.8;
        c.fillRect(-4, 18, 8, 6);
        c.restore();
        c.globalAlpha = 1;
    }

    /** Locked-on hostile marker with a closing reticle, for hunt/raid stories. */
    _drawTarget(c, cx, cy, p, accent, alpha) {
        c.save();
        c.globalAlpha = alpha == null ? 1 : alpha;
        c.translate(cx, cy);
        c.fillStyle = '#ff5a4a';
        c.beginPath();
        c.moveTo(0, -10); c.lineTo(7, 8); c.lineTo(-7, 8);
        c.closePath();
        c.fill();
        c.strokeStyle = accent;
        c.globalAlpha = (alpha == null ? 1 : alpha) * (0.6 + Math.sin(p * Math.PI * 6) * 0.3);
        c.lineWidth = 1.5;
        c.beginPath(); c.arc(0, 0, 16 + Math.sin(p * 10) * 2, 0, Math.PI * 2); c.stroke();
        c.beginPath(); c.moveTo(-22, 0); c.lineTo(-16, 0); c.moveTo(16, 0); c.lineTo(22, 0); c.stroke();
        c.beginPath(); c.moveTo(0, -22); c.lineTo(0, -16); c.moveTo(0, 16); c.lineTo(0, 22); c.stroke();
        c.restore();
        c.globalAlpha = 1;
    }

    _finish() {
        this._restoreMenuMusic();
        this._cleanup();
        const cb = this._onDone;
        this._onDone = null;
        if (cb) cb();
    }

    _cleanup() {
        this.active = false;
        if (this._raf) cancelAnimationFrame(this._raf);
        this._raf = 0;
        if (this._resizeHandler) window.removeEventListener('resize', this._resizeHandler);
        this._resizeHandler = null;
        if (this._keyHandler && this._keyHandlerBound) {
            document.removeEventListener('keydown', this._keyHandler, true);
        }
        this._keyHandler = null;
        this._keyHandlerBound = false;
        if (this.overlay && this._clickHandler) {
            this.overlay.removeEventListener('click', this._clickHandler);
        }
        this._clickHandler = null;
        if (this._planet) { this._planet.unmount(); this._planet = null; }
        if (this.overlay && this.overlay.parentNode) this.overlay.parentNode.removeChild(this.overlay);
        this.overlay = null;
        this.canvas = null;
        this.ctx = null;
        this._card = null;
        this._hint = null;
        this._story = null;
        this._dialogue = [];
        this._dialogIndex = 0;
        this._titleText = '';
        this._blurbText = '';
        this._bits = null;
    }
}
const launchCutsceneManager = new LaunchCutsceneManager();
