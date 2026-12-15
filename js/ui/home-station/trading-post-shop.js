"use strict";

// HomeStationUI methods: docking at a galaxy trading post. Dock opens a
// fullscreen victory-trader modal (#vf-trading-post-shop) over the play map —
// portrait, wallet, stock grids, ship/station bags, detail pane, per-category
// skins. A post's goods are sold only while docked there. UNDOCK /
// Escape closes the modal.
extendClass(HomeStationUI, {
    TPS_CELL_PX: 48,
    TPS_GAP_PX: 2,
    TPS_STOCK_COLS: 6,
    TPS_CELL_MIN_PX: 32,
    TPS_CELL_MAX_PX: 120,

    /** This post's vendor bag — wealth + seed decide cols/rows for multi-slot stock. */
    tradingPostStockBag() {
        const post = this.getVisitedTradingPost && this.getVisitedTradingPost();
        if (post && typeof profileManager !== 'undefined' && profileManager.getTradingPostStockGrid) {
            return profileManager.getTradingPostStockGrid(post);
        }
        return { cols: this.TPS_STOCK_COLS, rows: 3, minRows: 2 };
    },

    /** Keep the docked shop panel filling the glass host (1:1 CSS, no shrink zoom). */
    fitTradingPostPanel(host) {
        if (!host) return;
        const panel = host.querySelector('.vf-iss-panel');
        if (!panel) return;
        panel.style.width = '100%';
        panel.style.height = '100%';
        panel.style.zoom = '';
        panel.style.transform = '';
    },

    getVisitedTradingPost() {
        if (!this.visitPostId || !this._tpsModalOpen || typeof profileManager === 'undefined') return null;
        const post = profileManager.getTradingPost(this.visitPostId);
        return post && profileManager.isTradingPostUnlocked(post) ? post : null;
    },

    openTradingPost(post) {
        if (!post) return;
        this.visitPostId = post.id;
        this._shopCategoryBeforeDock = this.shopCategory;
        const cats = post.categories || ['resources', 'parts'];
        // Open on the trader's specialty rather than the shared resource market.
        this.shopCategory = cats.find((c) => c !== 'resources') || 'resources';
        // Remember the visit (the station menu shop itself stays resources-only).
        if (typeof profileManager !== 'undefined' && profileManager.unlockTrader) profileManager.unlockTrader(post.id);
        this.shopFilter = 'all';
        this._tpsModalOpen = true;
        this._tpsFitCellPx = null;
        this._tpsFittingLock = false;
        this.mountTradingPostModal();
        this.rememberTradingPost(post.id);
        if (typeof soundManager !== 'undefined' && soundManager.startShopMusic) {
            const planet = (typeof galaxyMapManager !== 'undefined' && galaxyMapManager.selectedPlanetId)
                || 'mars';
            soundManager.startShopMusic(planet, { resume: 'map' });
        }
        const msg = 'DOCKED AT ' + post.name;
        if (this.showStatusToast) this.showStatusToast(msg);
        else this.statusMsg = msg;
    },

    /** Style pictures need the ship art: right after a reload it is still loading, so draw again once it is there. */
    drawTradingPostThumbs(el, tries) {
        if (!el.isConnected) return;
        this.renderStyleThumbs(el);
        const loader = typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader;
        const ready = loader && (!loader.isLoaded || loader.isLoaded());
        if (!ready && (tries || 0) < 40) setTimeout(() => this.drawTradingPostThumbs(el, (tries || 0) + 1), 250);
    },

    /** Keeps "in a shop" across a reload (null = left it). */
    rememberTradingPost(postId) {
        if (typeof menuStateManager !== 'undefined') menuStateManager.save({ tpsPost: postId, tpsCat: postId ? this.shopCategory : null });
    },

    /** Docks again at the trader that was open before a reload. */
    restoreTradingPost() {
        const memo = typeof menuStateManager !== 'undefined' ? menuStateManager.get() : null;
        if (!memo || !memo.tpsPost || this._tpsModalOpen || typeof profileManager === 'undefined') return;
        const post = profileManager.getTradingPost(memo.tpsPost);
        const cat = memo.tpsCat;
        if (!post || !profileManager.isTradingPostUnlocked(post)) { this.rememberTradingPost(null); return; }
        this.openTradingPost(post);
        if (cat && cat !== this.shopCategory && (post.categories || []).indexOf(cat) !== -1) {
            this.shopCategory = cat;
            this.mountTradingPostModal();
            this.rememberTradingPost(post.id);
        }
    },

    undockTradingPost() {
        this.rememberTradingPost(null);
        this.closeTradingPostModal();
        this.visitPostId = null;
        if (this._shopCategoryBeforeDock) this.shopCategory = this._shopCategoryBeforeDock;
        this._shopCategoryBeforeDock = null;
        this.statusMsg = '';
        if (typeof soundManager !== 'undefined' && soundManager.stopShopMusic) {
            soundManager.stopShopMusic();
        }
    },

    closeTradingPostModal() {
        this._tpsModalOpen = false;
        this._tpsFitCellPx = null;
        this._tpsFittingLock = false;
        if (this._tpsKeyHandler) {
            document.removeEventListener('keydown', this._tpsKeyHandler, true);
            this._tpsKeyHandler = null;
        }
        if (this._tpsOverlayPrev != null) {
            this.overlay = this._tpsOverlayPrev;
            this._tpsOverlayPrev = null;
        }
        const el = document.getElementById('vf-trading-post-shop');
        if (el) el.remove();
    },

    /** Fullscreen trader modal — same chrome as the victory in-stage shop. */
    mountTradingPostModal() {
        if (!this.visitPostId || typeof profileManager === 'undefined') return;
        const post = profileManager.getTradingPost(this.visitPostId);
        if (!post || !profileManager.isTradingPostUnlocked(post)) {
            this.undockTradingPost();
            return;
        }
        this._tpsModalOpen = true;
        const profile = this.getProfile();
        let el = document.getElementById('vf-trading-post-shop');
        if (!el) {
            el = document.createElement('div');
            el.id = 'vf-trading-post-shop';
            el.className = 'hs-tps vf-iss';
            el.setAttribute('role', 'presentation');
            document.body.appendChild(el);
        }
        el.innerHTML = this.renderTradingPostShop(profile, post);
        el.dataset.faction = String(post.faction || 'terran').toLowerCase();
        el.dataset.tpsCat = this.shopCategory || 'parts';
        this.applyTradingPostTheme(el);
        this.fitTradingPostPanel(el);
        if (typeof voxelPortrait !== 'undefined' && voxelPortrait.scan) {
            voxelPortrait.scan(el);
        }
        if (this.shopCategory === 'styles' && this.renderStyleThumbs) this.drawTradingPostThumbs(el);
        this.bindTradingPostModalEvents(el);
        this.bindTradingPostDetailHover(el);
        if (!this._tpsFittingLock) {
            requestAnimationFrame(() => {
                if (!this._tpsModalOpen) return;
                const host = document.getElementById('vf-trading-post-shop');
                if (host) this.fitTradingPostBagsToSpace(host);
            });
        }
        if (!this._tpsKeyHandler) {
            this._tpsKeyHandler = (e) => {
                if (!this._tpsModalOpen) return;
                if (e.key === 'Escape' || e.key === 'Backspace') {
                    e.preventDefault();
                    e.stopImmediatePropagation();
                    this.undockTradingPost();
                }
            };
            document.addEventListener('keydown', this._tpsKeyHandler, true);
        }
    },

    bindTradingPostModalEvents(root) {
        if (!root) return;
        const undock = root.querySelector('#hsUndock');
        if (undock) undock.addEventListener('click', () => this.undockTradingPost());
        root.querySelectorAll('[data-shop-cat]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const prev = this.shopCategory;
                this.shopCategory = btn.getAttribute('data-shop-cat') || 'ships';
                this.rememberTradingPost(this.visitPostId);
                if (this.resetShopControlsIfNeeded) this.resetShopControlsIfNeeded(prev);
                this.mountTradingPostModal();
            });
        });
        root.querySelectorAll('[data-buy-supply]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const res = profileManager.buySupply(btn.getAttribute('data-buy-supply'));
                this.mountTradingPostModal();
                if (!res.ok && this.showStatusToast) this.showStatusToast(res.reason);
            });
        });
        // Point overlay at the modal so buy / bag-drag handlers resolve here.
        // createUI restores the home-station overlay first, then remounts.
        if (this.overlay && this.overlay.id !== 'vf-trading-post-shop') {
            this._tpsOverlayPrev = this.overlay;
        }
        this.overlay = root;
        if (this.bindResourceTradeEvents) this.bindResourceTradeEvents();
        if (this.bindCapsuleEvents) this.bindCapsuleEvents();
        if (this.bindStationEvents) this.bindStationEvents();
        if (this.bindShopStyleEvents) this.bindShopStyleEvents();
        if (this.bindShopSellEvents) this.bindShopSellEvents();
        if (!root._tpsSellBound) root.addEventListener('click', (e) => {
            const button = e.target.closest && e.target.closest('[data-tps-sell-part]');
            if (!button) return;
            const cell = root.querySelector('.hs-storage-cell[data-drag-key][data-tps-sell-selected]');
            if (!cell) return;
            const raw = cell.getAttribute('data-drag-key') || '';
            const sep = raw.indexOf(':');
            const bucket = raw.slice(0, sep);
            const id = raw.slice(sep + 1);
            const source = cell.getAttribute('data-drag-source');
            const shipId = cell.getAttribute('data-drag-ship');
            const result = profileManager.sellStoredPart(bucket, id, source, shipId);
            this.playButtonResult(button, !!result.ok, result.ok ? 'SOLD FOR ' + result.credits + ' CREDITS' : (result.reason || 'FAILED'));
            if (result.ok) this.mountTradingPostModal();
        });
        root._tpsSellBound = true;
    },

    /** Restore the home-station overlay before createUI rebuilds the shell. */
    restoreTradingPostHomeOverlay() {
        if (this._tpsOverlayPrev) {
            this.overlay = this._tpsOverlayPrev;
            this._tpsOverlayPrev = null;
        }
    },

    /** Parts hint while docked: where the post is and whose stock it carries. */
    renderTradingPostHint(post) {
        const stock = profileManager.getTradingPostStock(post);
        const factions = [];
        stock.forEach((e) => {
            const f = (e.faction || 'neutral').toUpperCase();
            if (factions.indexOf(f) === -1) factions.push(f);
        });
        const planet = (typeof planetConfigManager !== 'undefined' && planetConfigManager.getConfig)
            ? planetConfigManager.getConfig(post.planetId)
            : null;
        const where = String((planet && planet.name) || post.planetId).toUpperCase();
        return `<p class="hs-muted hs-hint">Orbiting ${where}. Stock from ${factions.join(' · ')} — parts are refitted in your faction colours and mix freely on any ship.</p>`;
    },

    /** Kept for bindShopEvents no-op when the modal is not inside the HS overlay. */
    bindTradingPostEvents() {
        /* modal binds via bindTradingPostModalEvents */
    },

    /** Victory-trader chrome for a docked post (faction skin + category skin). */
    renderTradingPostShop(profile, post) {
        this.ensureShopCategory();
        const cat = this.shopCategory || 'parts';
        const faction = String((post && post.faction) || 'terran').toLowerCase();
        const factionLabel = faction.toUpperCase();
        const catMeta = this._shopCatMeta[cat] || { label: String(cat).toUpperCase(), icon: 'hsShop' };
        const credits = (typeof profileManager !== 'undefined' && profileManager.getCredits)
            ? profileManager.getCredits(profile)
            : Math.max(0, Math.round(Number((profile && profile.credits) || 0)));
        const variant = this.tradingPostPortraitVariant(post);
        return `<div class="vf-iss-panel" data-faction="${faction}" data-tps-cat="${cat}" role="dialog" aria-modal="true" aria-label="${post.name} shop">` +
            `<div class="vf-iss-primary">` +
            `<header class="vf-iss-head">` +
            `<div class="vf-iss-trader">` +
            `<div class="vf-iss-portrait">${this.tradingPostPortraitHtml(faction, variant)}</div>` +
            `<div class="vf-iss-trader-meta">` +
            `<div class="vf-iss-trader-title">${String(post.name || 'TRADER').toUpperCase()}</div>` +
            `<div class="vf-iss-trader-sub">${factionLabel} · ${catMeta.label} BAY</div>` +
            `<div class="vf-iss-trader-cash">${credits}c ON HAND</div>` +
            `</div></div>` +
            `<button type="button" class="vf-iss-close" id="hsUndock" data-nav-item tabindex="-1">UNDOCK [ESC]</button>` +
            `</header>` +
            this.renderTradingPostWallet(profile) +
            `<div class="hs-tps-cats vf-iss-note">${this.renderTradingPostCategoryTabs()}</div>` +
            `<div class="vf-iss-note vf-iss-hint">${this.renderTradingPostCatHint(cat)}</div>` +
            `<div class="vf-iss-body">` +
            `<div class="vf-iss-main">` +
            `<section class="vf-iss-col vf-iss-stock hs-tps-stock is-cat-${cat}">` +
            `<h3 class="vf-iss-col-title">STOCK · ${catMeta.label}</h3>` +
            this.renderTradingPostStock(profile, cat) +
            profileManager.shopAmmoBarHtml(post.id) +
            `</section>` +
            (cat === 'portals'
                ? this.renderTradingPostPortalInventory(profile)
                : this.renderTradingPostBags(profile)) +
            `</div>` +
            `</div></div>` +
            this.renderTradingPostDetailShell() +
            `</div>`;
    },

    renderTradingPostCatHint(cat) {
        if (cat === 'portals') {
            return 'CLICK stock to BUY · portal goes to INVENTORY · install in STATION → TRAVEL';
        }
        return 'CLICK stock to buy · bag cells drag between SHIP / STATION';
    },

    tradingPostPortraitVariant(post) {
        const seed = String((post && post.id) || 'post');
        let hash = 0;
        for (let i = 0; i < seed.length; i++) hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
        return Math.abs(hash) % 16;
    },

    tradingPostPortraitHtml(faction, variant) {
        if (typeof voxelPortrait !== 'undefined' && voxelPortrait.canvasHtml) {
            return voxelPortrait.canvasHtml({ faction: faction, v: variant }, null, { state: 0 });
        }
        return `<canvas class="vf-iss-face-fallback" width="96" height="96" aria-hidden="true"></canvas>`;
    },

    /** Paint trader faction colours onto the docked shop root (same as victory shop). */
    applyTradingPostTheme(root) {
        if (!root) return;
        const id = String(root.getAttribute('data-faction') || 'terran').toLowerCase();
        root.dataset.faction = id;
        let style = null;
        if (typeof factionShipStyles !== 'undefined') {
            if (factionShipStyles.getFactionStyle) style = factionShipStyles.getFactionStyle(id);
            else if (factionShipStyles.getDefaultFactionStyle) style = factionShipStyles.getDefaultFactionStyle(id);
        }
        const hull = (style && style.hull) || '#3A6EA5';
        const edge = (style && style.edge) || '#1a2a3a';
        const accent = (style && style.accent)
            || (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionColor
                ? factionShipStyles.getFactionColor(id) : null)
            || '#7ec8ff';
        const set = (k, v) => {
            root.style.setProperty(k, v);
            const panel = root.querySelector('.vf-iss-panel');
            if (panel) panel.style.setProperty(k, v);
        };
        set('--faction-hull', hull);
        set('--faction-edge', edge);
        set('--faction-accent', accent);
        set('--color-primary', accent);
        set('--color-secondary', hull);
        set('--color-border', edge);
        set('--iss-accent', accent);
        set('--iss-hull', hull);
        set('--iss-edge', edge);
    },

    renderTradingPostWallet(profile) {
        const map = (profile && profile.resources) || {};
        const ids = (typeof economyConfig !== 'undefined' && economyConfig.resourceIds)
            ? economyConfig.resourceIds.slice()
            : ['scrap', 'ore', 'crystal', 'voltex'];
        const credits = (typeof profileManager !== 'undefined' && profileManager.getCredits)
            ? profileManager.getCredits(profile)
            : Math.max(0, Math.round(Number((profile && profile.credits) || 0)));
        const chip = (id, amount, iconId) => {
            const n = Math.max(0, Math.round(Number(amount) || 0));
            const label = id === 'credits'
                ? 'CREDITS'
                : ((typeof economyConfig !== 'undefined' && economyConfig.getResourceLabel)
                    ? economyConfig.getResourceLabel(id)
                    : String(id).toUpperCase());
            return `<span class="vf-iss-wallet-item${n <= 0 ? ' is-empty' : ''}" data-wallet="${id}" data-wallet-resource="${id}">` +
                `<span class="vf-iss-wallet-ico">${this.iconHtml(this.resourceIconKey(iconId || id), 20)}</span>` +
                `<span class="vf-iss-wallet-meta"><span>${label}</span><b>${n}</b></span>` +
                `</span>`;
        };
        return `<div class="vf-iss-wallet" aria-label="Resources">` +
            chip('credits', credits, 'credits') +
            ids.map((id) => chip(id, map[id] || 0, id)).join('') +
            `</div>`;
    },

    renderTradingPostCategoryTabs() {
        return this.getAvailableShopCategories().map((id) => {
            const meta = this._shopCatMeta[id] || { label: id.toUpperCase(), icon: 'hsShop' };
            const active = this.shopCategory === id;
            return `<button type="button" class="hs-shop-cat hs-tps-cat is-cat-${id}${active ? ' active' : ''}" data-shop-cat="${id}" data-nav-item>` +
                `<span class="hs-chip-icon">${this.iconHtml(meta.icon, 24, 'hs-pixel')}</span>` +
                `<span>${meta.label}</span></button>`;
        }).join('');
    },

    tradingPostSlotLayout() {
        if (this._tpsFitCellPx) {
            return {
                cell: Math.max(this.TPS_CELL_MIN_PX, Math.min(this.TPS_CELL_MAX_PX, this._tpsFitCellPx | 0)),
                gap: this.TPS_GAP_PX
            };
        }
        let cell = this.TPS_CELL_PX;
        const host = document.getElementById('vf-trading-post-shop')
            || document.getElementById('vf-in-stage-shop');
        const hostW = (host && host.clientWidth) || 0;
        const hostH = (host && host.clientHeight) || 0;
        if (hostW > 0) {
            const usableW = Math.max(320, Math.floor(hostW * 0.58));
            const usableH = Math.max(240, Math.floor(hostH * 0.62));
            const cols = ((this.tradingPostStockBag() || {}).cols || this.TPS_STOCK_COLS) * 2;
            const rows = 3 + 3;
            const gap = this.TPS_GAP_PX;
            const fromW = Math.floor((usableW - gap * (cols - 1) - 12) / cols);
            const fromH = Math.floor((usableH - gap * (rows - 1) - 72) / rows);
            cell = Math.max(
                this.TPS_CELL_MIN_PX,
                Math.min(this.TPS_CELL_MAX_PX, Math.min(fromW, fromH))
            );
        }
        return { cell: cell, gap: this.TPS_GAP_PX };
    },

    applyTradingPostCellSize(host, cs) {
        if (!host) return;
        const gap = this.TPS_GAP_PX;
        host.querySelectorAll(
            '.vf-iss-stock-grid, .vf-iss-inv-grid, .vf-iss-station-grid, .vf-iss-queued-grid, ' +
            '.vf-iss-ship-inv .hs-storage-grid, .vf-iss-station-inv .hs-storage-grid, ' +
            '.hs-tps-stock .hs-storage-grid, .hs-tps .hs-storage-grid'
        ).forEach((g) => {
            const cols = Math.max(1, parseInt(g.getAttribute('data-inv-cols'), 10) || 1);
            const rows = Math.max(1, parseInt(g.getAttribute('data-inv-rows'), 10) || 1);
            g.style.setProperty('--cs', cs + 'px');
            g.style.setProperty('--hs-gap', gap + 'px');
            g.style.gridTemplateColumns = `repeat(${cols}, ${cs}px)`;
            g.style.gridTemplateRows = `repeat(${rows}, ${cs}px)`;
            g.style.width = (cols * cs + (cols - 1) * gap) + 'px';
            g.style.height = (rows * cs + (rows - 1) * gap) + 'px';
        });
        host.querySelectorAll('.vf-iss-ship-inv, .vf-iss-station-inv').forEach((bag) => {
            bag.style.maxHeight = 'none';
            bag.style.overflow = 'visible';
        });
    },

    measureTradingPostFitCellPx(host) {
        const main = host && host.querySelector('.vf-iss-main');
        if (!main) return this.TPS_CELL_PX;
        const availW = main.clientWidth;
        const availH = main.clientHeight;
        if (availW < 80 || availH < 80) return this.TPS_CELL_PX;

        const bags = host.querySelectorAll('.vf-iss-ship-inv, .vf-iss-station-inv');
        const prevOverflow = main.style.overflow;
        main.style.overflow = 'hidden';
        bags.forEach((bag) => {
            bag.style.maxHeight = 'none';
            bag.style.overflow = 'visible';
        });

        let lo = this.TPS_CELL_MIN_PX;
        let hi = this.TPS_CELL_MAX_PX;
        let best = lo;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            this.applyTradingPostCellSize(host, mid);
            void main.offsetHeight;
            const fits = main.scrollHeight <= availH + 2 && main.scrollWidth <= availW + 2
                && ![...bags].some((bag) => bag.scrollHeight > bag.clientHeight + 2
                    // A bag clips sideways without widening .vf-iss-main — check it directly.
                    || bag.scrollWidth > bag.clientWidth + 2);
            if (fits) {
                best = mid;
                lo = mid + 1;
            } else {
                hi = mid - 1;
            }
        }
        this.applyTradingPostCellSize(host, best);
        main.style.overflow = prevOverflow;
        return best;
    },

    fitTradingPostBagsToSpace(host) {
        if (!host || this._tpsFittingLock) return;
        const best = this.measureTradingPostFitCellPx(host);
        if (!best) return;
        if (this._tpsFitCellPx && best - this._tpsFitCellPx >= 0 && best - this._tpsFitCellPx <= 1) {
            this.applyTradingPostCellSize(host, this._tpsFitCellPx);
            return;
        }
        this._tpsFitCellPx = best;
        this._tpsFittingLock = true;
        try {
            this.mountTradingPostModal();
        } finally {
            this._tpsFittingLock = false;
        }
    },

    withTradingPostSlotSize(fn) {
        const layout = this.tradingPostSlotLayout();
        const prev = this.STORAGE_CELL_PX;
        const prevGap = this.STORAGE_GAP_PX;
        this.STORAGE_CELL_PX = layout.cell;
        this.STORAGE_GAP_PX = layout.gap;
        try {
            return { layout, html: fn(layout) };
        } finally {
            this.STORAGE_CELL_PX = prev;
            this.STORAGE_GAP_PX = prevGap;
        }
    },

    tradingPostGridShell(cols, rows, cs, gap, extraClass, innerHtml) {
        return `<div class="hs-storage-grid ${extraClass || ''}" data-inv-cols="${cols}" data-inv-rows="${rows}" ` +
            `style="--cs:${cs}px;--hs-gap:${gap}px;grid-auto-flow:row dense;` +
            `grid-template-columns:repeat(${cols},${cs}px);` +
            `grid-template-rows:repeat(${rows},${cs}px);` +
            `width:calc(${cols}*${cs}px + ${cols - 1}*${gap}px);` +
            `height:calc(${rows}*${cs}px + ${rows - 1}*${gap}px)">` +
            innerHtml +
            `</div>`;
    },

    padTradingPostCells(cells, cols, rows) {
        const pad = Math.max(0, cols * rows - cells.length);
        for (let i = 0; i < pad; i++) {
            cells.push(`<span class="hs-storage-cell hs-storage-cell-empty" aria-hidden="true"></span>`);
        }
        return cells;
    },

    /** Compact cost label for a stock cell (credits preferred). */
    tradingPostCostLabel(cost) {
        if (!cost) return '0c';
        const credits = Math.max(0, Math.round(Number(cost.credits) || 0));
        if (credits > 0) return credits + 'c';
        const ids = (typeof economyConfig !== 'undefined' && economyConfig.resourceIds)
            ? economyConfig.resourceIds
            : ['scrap', 'ore', 'crystal', 'voltex'];
        for (let i = 0; i < ids.length; i++) {
            const n = Math.max(0, Math.round(Number(cost[ids[i]]) || 0));
            if (n > 0) return n + ' ' + String(ids[i]).slice(0, 3).toUpperCase();
        }
        return '0c';
    },

    tradingPostStockVisual(kind, id, cs, color, span) {
        const sw = Math.max(1, (span && span[0]) || 1);
        const sh = Math.max(1, (span && span[1]) || 1);
        const boxW = Math.max(28, sw * (cs | 0) - 6);
        const boxH = Math.max(28, sh * (cs | 0) - 6);
        const box = Math.min(boxW, boxH);
        if (kind === 'ship') {
            const src = this.shipThumbSrc ? this.shipThumbSrc(id, Math.max(24, Math.floor(box * 0.85))) : '';
            if (src) {
                return `<img class="hs-tps-ship-thumb" src="${src}" width="${box}" height="${box}" alt="" draggable="false">`;
            }
            return this.iconHtml('hsShip', Math.floor(box * 0.55), 'vf-iss-icon', null, color);
        }
        if (kind === 'resource') {
            return `<span class="hs-storage-cell-icon">${this.iconHtml(this.resourceIconKey(id), Math.floor(box * 0.5), 'vf-iss-icon')}</span>`;
        }
        if (kind === 'portal') {
            const galaxyIcon = id === 'andromeda' ? 'galaxyAndromeda'
                : (id === 'milky_way' ? 'galaxyMilkyWay' : 'galaxyDefault');
            return `<span class="hs-storage-cell-icon">${this.iconHtml(galaxyIcon, Math.floor(box * 0.5), 'vf-iss-icon')}</span>`;
        }
        if (kind === 'style') {
            return `<span class="hs-tps-style-thumb"><canvas width="48" height="36" ${id}></canvas></span>`;
        }
        let inner = '';
        const physKind = (kind === 'weapon' || kind === 'defense' || kind === 'energy' || kind === 'ability')
            ? kind
            : 'ability';
        if (physKind === 'weapon' && typeof iconRenderer !== 'undefined' && iconRenderer.weaponImgHtml) {
            inner = `<span class="hs-storage-cell-icon">${iconRenderer.weaponImgHtml(id, Math.max(18, Math.floor(box * 0.42)), 'vf-iss-icon', false)}</span>`;
        }
        if (typeof physicalItem !== 'undefined' && physicalItem.wrap) {
            return physicalItem.wrap(physKind, id, boxW, boxH, color, inner, { plain: true });
        }
        return inner || this.iconHtml('hsShop', Math.floor(box * 0.55), 'vf-iss-icon', null, color);
    },

    /** Returns { html, span } so packShopStockGrid can place multi-slot parts. */
    tradingPostStockCell(opts) {
        const cs = opts.cs || this.TPS_CELL_PX;
        const accent = opts.accent || '#c08cff';
        const afford = opts.afford !== false;
        const owned = !!opts.owned;
        const span = opts.span || [1, 1];
        const tag = opts.tag
            ? `<span class="vf-iss-stock-tag${opts.temp ? ' is-temp' : ''}">${opts.tag}</span>`
            : '';
        const cost = opts.costLabel
            ? `<span class="vf-iss-stock-cost">${opts.costLabel}</span>`
            : '';
        const tip = String(opts.tip || '').replace(/"/g, '&quot;');
        const head = String(opts.head || 'ITEM').replace(/"/g, '&quot;');
        const buyAttr = opts.buyAttr || '';
        const kind = opts.kind ? String(opts.kind) : '';
        const id = opts.id != null ? String(opts.id) : '';
        const kindAttr = kind ? ` data-tps-kind="${kind.replace(/"/g, '')}"` : '';
        const idAttr = id ? ` data-tps-id="${id.replace(/"/g, '')}"` : '';
        const extraAttr = (opts.extraAttr || '') + kindAttr + idAttr;
        const disabled = owned || (!afford && opts.lockUnaffordable);
        const cls = [
            'hs-storage-cell', 'vf-iss-stock-cell', 'hs-tps-cell',
            opts.cellClass || '',
            afford || owned ? '' : 'is-locked',
            owned ? 'is-owned' : ''
        ].filter(Boolean).join(' ');
        const visual = opts.visual != null
            ? opts.visual
            : this.tradingPostStockVisual(kind, id, cs, accent, span);
        let html;
        if (owned && !opts.buyAttr) {
            html = `<div class="${cls}" style="__SPAN__--pk-c:${accent}" data-ui-tip-compact data-ui-tip-head="${head}" data-ui-tip="${tip}" ${extraAttr}>` +
                visual + tag + cost + `</div>`;
        } else {
            html = `<button type="button" class="${cls}" ${buyAttr} data-nav-item tabindex="-1" style="__SPAN__--pk-c:${accent}" ` +
                `data-ui-tip-compact data-ui-tip-head="${head}" data-ui-tip="${tip}" ${extraAttr}` +
                `${disabled ? ' disabled' : ''} aria-label="${head}">` +
                visual + tag + cost +
                `</button>`;
        }
        return { html, span };
    },

    renderTradingPostStock(profile, cat) {
        if (cat === 'parts') return this.renderTradingPostPartsGrid(profile);
        if (cat === 'ships') return this.renderTradingPostShipsGrid(profile);
        if (cat === 'blueprints') return this.renderTradingPostBlueprintsGrid(profile);
        if (cat === 'resources') return this.renderTradingPostResourcesGrid(profile);
        if (cat === 'portals') return this.renderTradingPostPortalsGrid(profile);
        if (cat === 'styles') return this.renderTradingPostStylesGrid(profile);
        return this.emptyHtml('hsShop', 'EMPTY');
    },

    renderTradingPostPartsGrid(profile) {
        const wallet = profile.resources || {};
        const layout = this.tradingPostSlotLayout();
        const cs = layout.cell;
        const gap = layout.gap;
        const bag = this.tradingPostStockBag();
        const cols = bag.cols;
        let entries = this.catalogPartListings().map((entry) => {
            const cost = (typeof economyConfig !== 'undefined')
                ? economyConfig.getPartCost(entry.kind, entry.item)
                : { scrap: 100 };
            const count = (typeof profileManager !== 'undefined')
                ? profileManager.getPartCount(entry.kind, entry.id, profile)
                : 0;
            let accent = '#c08cff';
            if (entry.kind === 'weapon') {
                accent = (typeof weaponConfigManager !== 'undefined' && weaponConfigManager.getWeaponUiColor)
                    ? (weaponConfigManager.getWeaponUiColor(entry.id) || '#ff6a4a')
                    : '#ff6a4a';
            } else if (this._storageBucketColor) {
                const bucket = entry.kind === 'defense' ? 'defenses'
                    : (entry.kind === 'energy' ? 'energy' : 'abilities');
                accent = this._storageBucketColor(bucket);
            }
            return {
                kind: entry.kind,
                id: entry.id,
                name: entry.name,
                cost: cost,
                costTotal: this.costTotal(cost),
                count: count,
                afford: this.canAffordCost(wallet, cost, profile),
                accent: accent,
                tip: (this.hangarModuleTip ? this.hangarModuleTip(entry.kind, entry.id) : entry.name)
                    + '\n' + this.tradingPostCostLabel(cost)
            };
        });
        if (this.shopFilter && this.shopFilter !== 'all') {
            entries = entries.filter((e) => e.kind === this.shopFilter);
        }
        entries = this.sortShopEntries(entries);
        const specs = entries.map((e) => {
            const span = this.shopPartSpan ? this.shopPartSpan(e.kind, e.id) : [1, 1];
            return this.tradingPostStockCell({
                cs: cs,
                accent: e.accent,
                afford: e.afford,
                lockUnaffordable: true,
                kind: e.kind,
                id: e.id,
                span: span,
                tag: e.count > 0 ? 'OWN' : e.kind.slice(0, 3).toUpperCase(),
                costLabel: this.tradingPostCostLabel(e.cost),
                head: e.name,
                tip: e.tip,
                buyAttr: `data-buy-part="${e.kind}:${e.id}"`,
                cellClass: `is-part is-kind-${e.kind}`,
                visual: this.tradingPostStockVisual(e.kind, e.id, cs, e.accent, span)
            });
        });
        return this.packShopStockGrid(specs, cols, bag.minRows, cs, gap, 'vf-iss-stock-grid hs-tps-parts-grid');
    },

    renderTradingPostShipsGrid(profile) {
        const wallet = profile.resources || {};
        const layout = this.tradingPostSlotLayout();
        const cs = Math.max(layout.cell, 48);
        const gap = layout.gap;
        const cols = 4;
        let entries = this.catalogShipIds().map((id) => {
            const cfg = (typeof shipConfigManager !== 'undefined')
                ? shipConfigManager.getConfig(id)
                : null;
            const cost = (typeof economyConfig !== 'undefined')
                ? economyConfig.getShopCost(cfg)
                : { scrap: 120 };
            const owned = profile.ownedShipIds.indexOf(id) !== -1;
            return {
                id: id,
                name: this.shipName(id),
                modelClass: this.shipModelClass(id, cfg),
                tier: (cfg && cfg.tier != null) ? Number(cfg.tier) : 1,
                cost: cost,
                costTotal: this.costTotal(cost),
                owned: owned,
                afford: !owned && this.canAffordCost(wallet, cost, profile),
                accent: '#f2c14e'
            };
        });
        if (this.shopFilter && this.shopFilter !== 'all') {
            entries = entries.filter((e) => e.modelClass === this.shopFilter);
        }
        entries = this.sortShopEntries(entries);
        const rows = Math.max(2, Math.ceil(Math.max(entries.length, 1) / cols));
        const cells = this.padTradingPostCells(entries.map((e) => this.tradingPostStockCell({
            cs: cs,
            accent: e.accent,
            afford: e.afford,
            owned: e.owned,
            lockUnaffordable: true,
            kind: 'ship',
            id: e.id,
            tag: e.owned ? 'OWNED' : ('T' + e.tier),
            costLabel: e.owned ? '' : this.tradingPostCostLabel(e.cost),
            head: e.name,
            tip: e.name + '\n' + this.shipClassLabel(e.modelClass) + '\n' + this.tradingPostCostLabel(e.cost),
            buyAttr: e.owned ? '' : `data-buy="${e.id}"`,
            cellClass: 'is-ship',
            visual: this.tradingPostStockVisual('ship', e.id, cs, e.accent)
        }).html.replace('__SPAN__', 'grid-column: span 1; grid-row: span 1;')), cols, rows);
        return this.tradingPostGridShell(cols, rows, cs, gap, 'vf-iss-stock-grid hs-tps-ships-grid', cells.join(''));
    },

    renderTradingPostBlueprintsGrid(profile) {
        const wallet = profile.resources || {};
        const layout = this.tradingPostSlotLayout();
        const cs = layout.cell;
        const gap = layout.gap;
        const bag = this.tradingPostStockBag();
        const cols = bag.cols;
        let entries = this.catalogPartListings().map((e) => {
            const key = e.kind + ':' + e.id;
            if (!profileManager.parseBlueprintKey(key)) return null;
            const cost = economyConfig.getBlueprintCost(e.kind, e.item);
            return {
                key: key,
                kind: e.kind,
                id: e.id,
                name: profileManager.getBlueprintName(key),
                cost: cost,
                costTotal: this.costTotal(cost),
                count: profile.blueprints[key] || 0,
                afford: this.canAffordCost(wallet, cost, profile),
                accent: '#7ec8ff'
            };
        }).filter(Boolean);
        if (this.shopFilter && this.shopFilter !== 'all') {
            entries = entries.filter((e) => e.kind === this.shopFilter);
        }
        entries = this.sortShopEntries(entries);
        const specs = entries.map((e) => {
            const span = this.shopPartSpan ? this.shopPartSpan(e.kind, e.id) : [1, 1];
            return this.tradingPostStockCell({
                cs: cs,
                accent: e.accent,
                afford: e.afford,
                lockUnaffordable: true,
                kind: e.kind,
                id: e.id,
                span: span,
                tag: 'BP',
                temp: true,
                costLabel: this.tradingPostCostLabel(e.cost),
                head: 'BP: ' + e.name,
                tip: 'BLUEPRINT\n' + e.name + '\n' + this.tradingPostCostLabel(e.cost),
                buyAttr: `data-buy-bp="${e.key}"`,
                cellClass: 'is-blueprint',
                visual: this.tradingPostStockVisual(e.kind, e.id, cs, e.accent, span)
            });
        });
        return this.packShopStockGrid(specs, cols, bag.minRows, cs, gap, 'vf-iss-stock-grid hs-tps-bp-grid');
    },

    /** Same resource cards as on the station (gauge, buy and sell per amount). */
    renderTradingPostResourcesGrid(profile) {
        return `<div class="hs-shop-root hs-tps-res-block">` +
            this.renderShopToolbar() +
            `<div class="hs-shop-list">${this.renderShopResourceRows(profile)}</div>` +
            `</div>`;
    },

    renderTradingPostPortalsGrid(profile) {
        const wallet = profile.resources || {};
        const layout = this.tradingPostSlotLayout();
        const cs = Math.max(layout.cell, 48);
        const gap = layout.gap;
        const cols = 4;
        const discovered = {};
        ((typeof profileManager !== 'undefined' && profileManager.getDiscoveredFactions)
            ? profileManager.getDiscoveredFactions(profile)
            : ['terran']).forEach((fid) => {
            discovered[String(fid).toLowerCase()] = 1;
        });
        const ids = (typeof planetConfigManager !== 'undefined')
            ? planetConfigManager.getGalaxyIds()
            : ['milky_way', 'andromeda'];
        let entries = ids.map((gid) => {
            const g = (typeof planetConfigManager !== 'undefined')
                ? planetConfigManager.getGalaxy(gid)
                : { id: gid, name: String(gid).replace(/_/g, ' ').toUpperCase() };
            const faction = (typeof planetConfigManager !== 'undefined' && planetConfigManager.getGalaxyFaction)
                ? planetConfigManager.getGalaxyFaction(gid)
                : ((g && g.faction) || '');
            const factionId = String(faction || '').toLowerCase();
            if (factionId && !discovered[factionId]) return null;
            const cost = (typeof economyConfig !== 'undefined' && economyConfig.getPortalCost)
                ? economyConfig.getPortalCost(gid)
                : null;
            if (!cost) return null;
            const installed = (typeof profileManager !== 'undefined')
                ? profileManager.ownsPortal(gid, profile)
                : false;
            const inInv = (typeof profileManager !== 'undefined' && profileManager.hasPortalInInventory)
                ? profileManager.hasPortalInInventory(gid, profile)
                : false;
            return {
                id: gid,
                name: String((g && g.name) || gid).replace(/_/g, ' ').toUpperCase(),
                faction: factionId,
                cost: cost,
                costTotal: this.costTotal(cost),
                owned: installed || inInv,
                installed: installed,
                inInv: inInv,
                afford: !installed && !inInv && this.canAffordCost(wallet, cost, profile),
                accent: '#a78bfa'
            };
        }).filter(Boolean);
        if (this.shopFilter && this.shopFilter !== 'all') {
            entries = entries.filter((e) => e.faction === this.shopFilter);
        }
        entries = this.sortShopEntries(entries);
        const rows = Math.max(2, Math.ceil(Math.max(entries.length, 1) / cols));
        const cells = this.padTradingPostCells(entries.map((e) => this.tradingPostStockCell({
            cs: cs,
            accent: e.accent,
            afford: e.afford,
            owned: e.owned,
            lockUnaffordable: true,
            kind: 'portal',
            id: e.id,
            tag: e.installed ? 'INSTALLED' : (e.inInv ? 'IN BAG' : 'PORTAL'),
            costLabel: e.owned ? '' : this.tradingPostCostLabel(e.cost),
            head: 'PORTAL: ' + e.name,
            tip: e.name +
                '\nPORTAL MODULE' +
                '\nBuy → inventory · install in STATION → TRAVEL' +
                (e.installed ? '\nINSTALLED ON STATION'
                    : (e.inInv ? '\nIN INVENTORY — OPEN TRAVEL TO INSTALL'
                        : ('\n' + this.tradingPostCostLabel(e.cost)))),
            buyAttr: e.owned ? '' : `data-buy-portal="${e.id}"`,
            cellClass: 'is-portal',
            visual: this.tradingPostStockVisual('portal', e.id, cs, e.accent)
        }).html.replace('__SPAN__', 'grid-column: span 1; grid-row: span 1;')), cols, rows);
        return this.tradingPostGridShell(cols, rows, cs, gap, 'vf-iss-stock-grid hs-tps-portal-grid', cells.join(''));
    },

    /** Bought portals waiting in inventory (install happens in STATION → TRAVEL). */
    renderTradingPostPortalInventory(profile) {
        const layout = this.tradingPostSlotLayout();
        const cs = Math.max(layout.cell, 48);
        const gap = layout.gap;
        const cols = 4;
        const invIds = (typeof profileManager !== 'undefined' && profileManager.getPortalInventory)
            ? profileManager.getPortalInventory(profile)
            : ((profile && profile.homeStation && profile.homeStation.portalInventory) || []);
        const cells = invIds.map((gid) => {
            const id = String(gid || '').toLowerCase();
            const g = (typeof planetConfigManager !== 'undefined')
                ? planetConfigManager.getGalaxy(id)
                : null;
            const name = String((g && g.name) || id).replace(/_/g, ' ').toUpperCase();
            return this.tradingPostStockCell({
                cs: cs,
                accent: '#a78bfa',
                afford: true,
                owned: true,
                lockUnaffordable: false,
                kind: 'portal',
                id: id,
                tag: 'IN BAG',
                costLabel: '',
                head: 'PORTAL: ' + name,
                tip: name +
                    '\nPORTAL MODULE' +
                    '\nIn inventory · install in STATION → TRAVEL',
                buyAttr: '',
                cellClass: 'is-portal is-inventory',
                visual: this.tradingPostStockVisual('portal', id, cs, '#a78bfa')
            }).html.replace('__SPAN__', 'grid-column: span 1; grid-row: span 1;');
        });
        const rows = Math.max(2, Math.ceil(Math.max(cells.length, 1) / cols));
        const grid = this.tradingPostGridShell(
            cols,
            rows,
            cs,
            gap,
            'vf-iss-stock-grid hs-tps-portal-grid hs-tps-portal-inv',
            this.padTradingPostCells(cells, cols, rows).join('')
        );
        return `<div class="vf-iss-bags hs-tps-portal-bay">` +
            `<section class="vf-iss-col vf-iss-station">` +
            `<h3 class="vf-iss-col-title">INVENTORY · PORTALS</h3>` +
            (cells.length
                ? grid
                : `<div class="vf-iss-note vf-iss-hint">No portal modules yet. Buy from STOCK, then install in STATION → TRAVEL.</div>`) +
            `</section>` +
            `</div>`;
    },

    renderTradingPostStylesGrid(profile) {
        if (typeof profileManager === 'undefined' || !profileManager.getStyleGroups) {
            return this.emptyHtml('hsShop', 'NO STYLES');
        }
        const wallet = profile.resources || {};
        const layout = this.tradingPostSlotLayout();
        const cs = Math.max(layout.cell, 52);
        const gap = layout.gap;
        const cols = 5;
        const groups = profileManager.getStyleGroups()
            .filter((g) => this.shopFilter === 'all' || this.shopFilter === g.id);
        const entries = [];
        groups.forEach((g) => {
            const all = profileManager.getStyleGroupEntries(g.id);
            all.forEach((style, index) => {
                const cost = profileManager.getStyleCost(index);
                if (!cost) return;
                entries.push({
                    groupId: g.id,
                    groupLabel: g.label,
                    style: style,
                    cost: cost,
                    owned: profileManager.isStyleUnlocked(g.id, style.id, profile),
                    afford: this.canAffordCost(wallet, cost, profile),
                    accent: '#ff8ab8',
                    thumbAttrs: this.styleShopThumbAttrs(g.id, style.id)
                });
            });
        });
        if (this.shopSort === 'cost') {
            entries.sort((a, b) => this.costTotal(a.cost) - this.costTotal(b.cost));
        } else if (this.shopSort === 'name') {
            entries.sort((a, b) => a.style.label.localeCompare(b.style.label));
        }
        const rows = Math.max(2, Math.ceil(Math.max(entries.length, 1) / cols));
        const cells = this.padTradingPostCells(entries.map((e) => {
            const key = `${e.groupId}|${e.style.id}`;
            return this.tradingPostStockCell({
                cs: cs,
                accent: e.accent,
                afford: e.afford || e.owned,
                owned: e.owned,
                lockUnaffordable: false,
                tag: e.owned ? 'OWNED' : 'STYLE',
                costLabel: e.owned ? '' : this.tradingPostCostLabel(e.cost),
                head: e.style.label,
                tip: e.style.label + '\n' + e.groupLabel + '\n' + this.tradingPostCostLabel(e.cost),
                buyAttr: e.owned ? '' : `data-buy-style="${key}"`,
                extraAttr: e.owned ? '' : (e.afford ? '' : 'data-short="1"'),
                cellClass: 'is-style',
                visual: this.tradingPostStockVisual('style', e.thumbAttrs, cs, e.accent)
            }).html.replace('__SPAN__', 'grid-column: span 1; grid-row: span 1;');
        }), cols, rows);
        return this.tradingPostGridShell(cols, rows, cs, gap, 'vf-iss-stock-grid hs-tps-style-grid', cells.join(''));
    },

    renderTradingPostBags(profile) {
        return `<div class="vf-iss-bags">` +
            `<section class="vf-iss-col vf-iss-ship">` +
            `<h3 class="vf-iss-col-title">SHIP</h3>` +
            `<div class="vf-iss-ship-inv hs-slot-picker hs-tps-ship-inv">${this.renderTradingPostShipBag(profile)}</div>` +
            `</section>` +
            `<section class="vf-iss-col vf-iss-station">` +
            `<h3 class="vf-iss-col-title">STATION</h3>` +
            `<div class="vf-iss-station-inv hs-slot-picker hs-tps-station-inv">${this.renderTradingPostStationBag(profile)}</div>` +
            `</section>` +
            `</div>`;
    },

    renderTradingPostShipBag(profile) {
        const shipId = profile && profile.activeShipId;
        if (!profile || !shipId) {
            return this.tradingPostEmptyBag('SHIP EMPTY');
        }
        const { html } = this.withTradingPostSlotSize(() => {
            if (this.renderBayShipInventoryGrid) {
                return this.renderBayShipInventoryGrid(profile, shipId);
            }
            if (!this.renderShipStorage) return '';
            return this.renderShipStorage(profile, shipId, {
                tipAction: false,
                extraGridClass: 'vf-iss-inv-grid',
                compactSpans: false,
                maxCols: this.tradingPostStockBag().cols
            });
        });
        return html || this.tradingPostEmptyBag('SHIP EMPTY');
    },

    renderTradingPostStationBag(profile) {
        if (!profile || !this.renderStationStorage) {
            return this.tradingPostEmptyBag('STATION EMPTY');
        }
        const bagCols = this.tradingPostStockBag().cols;
        const { html } = this.withTradingPostSlotSize(() => this.renderStationStorage(profile, {
            tipAction: false,
            compactSpans: false,
            maxCols: bagCols
        }));
        if (!html) return this.tradingPostEmptyBag('STATION EMPTY');
        return String(html).replace(
            'class="hs-storage-grid',
            'class="hs-storage-grid vf-iss-station-grid'
        );
    },

    tradingPostEmptyBag(label) {
        const layout = this.tradingPostSlotLayout();
        const cols = this.tradingPostStockBag().cols;
        const rows = 2;
        const cells = [];
        for (let i = 0; i < cols * rows; i++) {
            cells.push(`<span class="hs-storage-cell hs-storage-cell-empty" aria-hidden="true"></span>`);
        }
        return `<div class="vf-iss-empty-bag" data-empty-label="${label}">` +
            this.tradingPostGridShell(cols, rows, layout.cell, layout.gap, 'vf-iss-station-grid', cells.join('')) +
            `</div>`;
    },

    renderTradingPostDetailShell() {
        return `<aside class="vf-iss-detail hs-tps-detail" id="hs-tps-detail" aria-live="polite">` +
            `<h3 class="vf-iss-col-title">DETAIL</h3>` +
            `<div class="vf-iss-detail-body">` +
            `<div class="vf-iss-detail-empty">HOVER AN ITEM</div>` +
            `<div class="vf-iss-detail-hint">Stats and cost show here.</div>` +
            `</div></aside>`;
    },

    /** Large preview icon for the DETAIL pane (clone cell art or rebuild). */
    tradingPostDetailVisual(cell) {
        if (!cell) return '';
        const previewCs = 64;
        const accent = cell.style.getPropertyValue('--pk-c') || '#7ec8ff';
        const kind = cell.getAttribute('data-tps-kind') || cell.getAttribute('data-part-kind') || '';
        const id = cell.getAttribute('data-tps-id') || cell.getAttribute('data-part-id') || '';
        if (kind && id) {
            return this.tradingPostStockVisual(kind, id, previewCs, accent);
        }
        const body = cell.querySelector('.hs-item-body');
        if (body) return body.outerHTML;
        const thumb = cell.querySelector('.hs-tps-ship-thumb, .hs-tps-style-thumb, .hs-storage-cell-icon');
        if (thumb) return thumb.outerHTML;
        const img = cell.querySelector('img.vf-iss-icon, img');
        return img ? img.outerHTML : '';
    },

    /** STYLE detail: the part large, and the active ship with the spot it sits on marked. */
    showTradingPostStyleDetail(el, cell) {
        if (!el) return;
        const thumb = cell.querySelector('canvas[data-thumb]');
        const key = [...thumb.attributes].map((a) => a.name + a.value).join('|');
        if (el.querySelector('.hs-tps-stylecard') && el.dataset.styleKey === key) return;   // mousemove: draw once
        el.dataset.styleKey = key;
        const lines = String(cell.getAttribute('data-ui-tip') || '').split('\n').filter(Boolean);
        const esc = (v) => String(v || '').replace(/</g, '&lt;');
        const data = [...thumb.attributes].filter((a) => a.name.indexOf('data-') === 0)
            .map((a) => `${a.name}="${a.value}"`).join(' ');
        // Drawn exactly like the tile and only enlarged, so both show the same shape.
        const size = 'width="48" height="36"';
        el.innerHTML = `<div class="hs-tps-stylecard">` +
            `<div class="vf-iss-detail-name">${esc(lines[0])}</div>` +
            `<div class="vf-iss-detail-line">${esc(lines[1])}</div>` +
            `<div class="vf-iss-detail-price">${esc(cell.classList.contains('is-owned') ? 'OWNED' : lines[2])}</div>` +
            `<canvas class="hs-tps-style-big" ${size} ${data}></canvas>` +
            `<div class="hs-tps-style-where">ON YOUR SHIP</div>` +
            `<canvas class="hs-tps-style-ship" width="320" height="320"></canvas>` +
            `</div>`;
        this.renderStyleThumbs(el);
        this.drawTradingPostStyleSpot(el.querySelector('.hs-tps-style-ship'), thumb);
    },

    drawTradingPostStyleSpot(canvas, thumb) {
        const loader = typeof graphicsManager !== 'undefined' && graphicsManager.shipAssetLoader;
        const profile = this.getProfile();
        const shipId = this.hangarShipId || (profile && (profile.activeShipId || (profile.ownedShipIds || [])[0]));
        const base = loader && shipId && this.getHangarShipModel(shipId);
        // The layout as equipped (wings, links, mounts) - the plain config model lacks them.
        const model = base && Object.assign({ id: shipId }, base);
        if (model && typeof shipLoadoutManager !== 'undefined') shipLoadoutManager.applyLayoutToModel(model, shipId);
        const ctx = canvas && canvas.getContext('2d');
        if (!model || !model.layout || !ctx) return;
        // Painted like in flight (game sprite size), then enlarged by whole pixels.
        const gm = graphicsManager;
        const mw = Math.max(8, model.width || 20), mh = Math.max(8, model.height || 16);
        const unit = 2 * Math.max(0.25, Math.min(0.5, 23.4 / mw, 23.4 / mh));   // 2×: the flight resolution
        const pad = 5;
        const art = document.createElement('canvas');
        art.width = Math.ceil(mw * unit) + pad * 2;
        art.height = Math.ceil(mh * unit) + pad * 2;
        const a2d = art.getContext('2d');
        a2d.imageSmoothingEnabled = false;
        const prev = gm.currentPlayerModel;
        model.previewSig = 'styleshop';
        gm.currentPlayerModel = model;
        try {
            gm.renderPlayerShip(a2d, { x: pad, y: pad, width: mw * unit, height: mh * unit }, 1);
        } finally {
            gm.currentPlayerModel = prev;
        }
        const zoom = Math.max(1, Math.floor(Math.min(canvas.width / art.width, canvas.height / art.height)));
        const left = Math.round((canvas.width - art.width * zoom) / 2), top = Math.round((canvas.height - art.height * zoom) / 2);
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(art, left, top, art.width * zoom, art.height * zoom);
        const scale = unit * zoom;                                  // canvas px per model unit
        const ox = left + pad * zoom, oy = top + pad * zoom;
        const type = thumb.getAttribute('data-thumb');
        const segs = model.layout.segments || [];
        let boxes = [];
        if (type === 'area') {
            const area = String(thumb.getAttribute('data-thumb-area'));
            boxes = segs.filter((g) => (area.indexOf('wing') === 0 ? g.id.indexOf('wing') === 0 : g.id === area));
        } else if (type === 'joint') {
            boxes = (loader.spineJointPaths ? loader.spineJointPaths(model.layout, 1, model) : []).map((j) => {
                const half = Math.max(j.half0, j.half1, 1.5);
                return { x: (j.x0 + j.x1) / 2 - half, y: j.y0, width: half * 2, height: Math.max(1, j.y1 - j.y0) };
            });
        } else {
            const kind = thumb.getAttribute('data-thumb-kind');
            boxes = (model.layout.modules || []).filter((m) => m.kind === kind);
        }
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#ff8ab8';
        ctx.fillStyle = 'rgba(255, 138, 184, 0.28)';
        boxes.forEach((b) => {
            const x = ox + b.x * scale, y = oy + b.y * scale;
            const w = b.width * scale, h = (b.height != null ? b.height : b.width) * scale;
            ctx.fillRect(x, y, w, h);
            ctx.strokeRect(x, y, w, h);
        });
        if (!boxes.length) canvas.previousElementSibling.textContent = 'NOT MOUNTED ON YOUR SHIP';
    },

    bindTradingPostDetailHover(root) {
        if (!root) return;
        root._tpsDetailBound = true;
        const body = () => root.querySelector('#hs-tps-detail .vf-iss-detail-body');
        const show = (payload) => {
            const el = body();
            if (!el) return;
            if (!payload) {
                el.innerHTML = `<div class="vf-iss-detail-empty">HOVER AN ITEM</div>` +
                    `<div class="vf-iss-detail-hint">Stats and cost show here.</div>`;
                return;
            }
            const previewCs = 64;
            const title = String(payload.title || 'ITEM').replace(/</g, '&lt;');
            const tag = payload.tag
                ? `<span class="vf-iss-detail-badge${payload.temp ? ' is-temp' : ''}">${payload.tag}</span>`
                : '';
            const cost = payload.cost
                ? `<div class="vf-iss-detail-price">${payload.cost}</div>`
                : '';
            const src = (payload.lines || []).slice();
            const statBits = [];
            for (let i = 0; i < src.length; i++) {
                const text = String(src[i] || '');
                if (/^CLASS ·/i.test(text) && i + 1 < src.length && /^CLASS RANGE ·/i.test(src[i + 1])
                    && typeof this.formatDetailClassClusterHtml === 'function') {
                    statBits.push(`<div class="vf-iss-detail-line is-cluster">${this.formatDetailClassClusterHtml(text, src[i + 1])}</div>`);
                    i += 1;
                    continue;
                }
                const cls = (typeof this.detailStatLineClass === 'function')
                    ? this.detailStatLineClass(text, i)
                    : (i === 0 ? ' is-tag'
                        : (/\d/.test(text) && /(c|SCR|ORE|CRY|VOL)/i.test(text) ? ' is-cost' : ''));
                const body = (typeof this.formatDetailStatLineHtml === 'function')
                    ? this.formatDetailStatLineHtml(text)
                    : text.replace(/</g, '&lt;');
                statBits.push(`<div class="vf-iss-detail-line${cls}">${body}</div>`);
            }
            const lines = statBits.join('');
            const visual = payload.visualHtml || '';
            const sell = payload.sellable
                ? `<button type="button" class="action-button vf-iss-detail-sell" data-tps-sell-part>SELL · +${payload.sellCredits} CR</button>`
                : '';
            el.innerHTML =
                `<div class="vf-iss-detail-hero">` +
                (visual
                    ? `<div class="vf-iss-detail-preview" style="--cs:${previewCs}px">${visual}</div>`
                    : '') +
                `<div class="vf-iss-detail-meta">` +
                `<div class="vf-iss-detail-name">${title}</div>` +
                tag + cost +
                `</div></div>` +
                `<div class="vf-iss-detail-stats">${lines}</div>${sell}`;
        };
        root.addEventListener('mousemove', (e) => {
            const cell = e.target.closest && e.target.closest('.hs-tps-cell, .hs-storage-cell[data-drag-key]');
            if (!cell) return;
            if (cell.classList.contains('is-style') && cell.querySelector('canvas[data-thumb]')) {
                this.showTradingPostStyleDetail(body(), cell);
                return;
            }
            root.querySelectorAll('[data-tps-sell-selected]').forEach((el) => el.removeAttribute('data-tps-sell-selected'));
            const raw = cell.getAttribute('data-drag-key') || '';
            const sep = raw.indexOf(':');
            const bucket = raw.slice(0, sep);
            const id = raw.slice(sep + 1);
            const source = cell.getAttribute('data-drag-source');
            const sellable = ['weapons', 'defenses', 'abilities', 'energy'].includes(bucket)
                && ['ship', 'station'].includes(source) && !!id;
            if (sellable) cell.setAttribute('data-tps-sell-selected', '');
            const kind = { weapons: 'weapon', defenses: 'defense', abilities: 'ability', energy: 'energy' }[bucket];
            const head = cell.getAttribute('data-ui-tip-head') || 'ITEM';
            const tip = String(cell.getAttribute('data-ui-tip') || '');
            const lines = tip.split('\n').filter(Boolean);
            const costLine = lines.find((l) => /\d/.test(l) && /(c|SCR|ORE|CRY|VOL)/i.test(l));
            show({
                title: head,
                tag: cell.classList.contains('is-owned') ? 'OWNED'
                    : (cell.classList.contains('is-blueprint') ? 'BLUEPRINT'
                        : (cell.classList.contains('is-ship') ? 'SHIP'
                            : (cell.classList.contains('is-portal') ? 'PORTAL'
                                : (cell.classList.contains('is-style') ? 'STYLE'
                                    : (cell.classList.contains('is-resource') ? 'RESOURCE' : 'STOCK'))))),
                temp: cell.classList.contains('is-blueprint'),
                cost: costLine || null,
                sellable: sellable,
                sellCredits: sellable ? profileManager.getPartSellValue(kind, id.replace(/#\d+$/, '')) : 0,
                lines: lines,
                visualHtml: this.tradingPostDetailVisual(cell)
            });
        });
    },

});
