"use strict";

/**
 * ThemeContextManager
 * - App theme: derived from the player's faction (not user-selectable). Drives
 *   menus, HUD, ships, bullets and every other object via the --color-* vars.
 * - Environment theme: planet / galaxy / stage palette, written only to the
 *   --env-* vars that background layers (parallax, stars, backdrop) read.
 *   Ships and objects keep the faction look.
 * Environment priority: stage > planet > galaxy > faction
 */
class ThemeContextManager {
    constructor() {
        this.appStorageKey = 'vf_appTheme';
        this.mode = 'app'; // 'app' | 'context'
        this.contextSource = null; // { level: 'stage'|'planet'|'galaxy'|'app', id, palette }
        this.appTheme = this.factionPaletteId();
        this.presetIds = [
            'grayscale', 'white', 'retro', 'neon', 'ocean', 'fire', 'purple', 'forest', 'sunset'
        ];
        this.refreshPresetIds();
    }

    refreshPresetIds() {
        if (typeof colorPaletteSystem !== 'undefined' && colorPaletteSystem.palettes) {
            this.presetIds = Object.keys(colorPaletteSystem.palettes).filter((id) => id.charAt(0) !== '_');
        }
    }

    currentFactionId() {
        const root = typeof document !== 'undefined' ? document.documentElement : null;
        const id = root && root.dataset ? root.dataset.faction : null;
        if (id) return id;
        if (typeof factionShipStyles !== 'undefined' && factionShipStyles.resolveActiveFaction) {
            return factionShipStyles.resolveActiveFaction();
        }
        return 'terran';
    }

    factionPaletteId(factionId) {
        return '_faction_' + String(factionId || this.currentFactionId()).toLowerCase();
    }

    /** Build (or rebuild) the hidden palette for a faction from its accent colour. */
    ensureFactionPalette(factionId) {
        const fid = String(factionId || this.currentFactionId()).toLowerCase();
        const id = this.factionPaletteId(fid);
        if (typeof colorPaletteSystem === 'undefined' || !colorPaletteSystem.expandPalette) return id;
        let accent = null;
        if (typeof factionShipStyles !== 'undefined' && factionShipStyles.getFactionStyle) {
            const style = factionShipStyles.getFactionStyle(fid);
            accent = style && (style.accent || style.hull);
        }
        const pk = (typeof factionPacks !== 'undefined' && factionPacks.config(fid).gui) || {};   // assets/factions/<id>/faction.json → gui
        const custom = typeof planetConfigManager !== 'undefined' && planetConfigManager.getFactionMainColor
            ? planetConfigManager.getFactionMainColor(fid) : null;
        const hex = this.normalizeHexColor(custom) || this.normalizeHexColor(pk.baseColor) || this.normalizeHexColor(accent) || '#808080';
        const name = fid.charAt(0).toUpperCase() + fid.slice(1);
        colorPaletteSystem.palettes[id] = colorPaletteSystem.expandPalette({
            name: name,
            baseColor: hex,
            // "White" text/icons = the faction base colour, lightened.
            secondBaseColor: this.normalizeHexColor(pk.secondBaseColor) || this.lightenHex(hex, 0.72)
        });
        return id;
    }

    /** Mix a #RRGGBB colour toward white by amount (0..1). */
    lightenHex(hex, amount) {
        const n = parseInt(String(hex).slice(1), 16);
        const mix = (c) => Math.round(c + (255 - c) * amount);
        const r = mix((n >> 16) & 255), g = mix((n >> 8) & 255), b = mix(n & 255);
        return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase();
    }

    /** Faction changed (profile switch / creation) — reskin the whole app. */
    refreshFactionTheme(factionId) {
        this.appTheme = this.ensureFactionPalette(factionId);
        if (this.mode === 'app') {
            this.restoreAppTheme();
        } else {
            const env = this.contextSource && this.contextSource.palette;
            this._apply(this.appTheme, false);
            this.applyEnvironment(env);
        }
        return this.appTheme;
    }

    loadAppTheme() {
        try {
            const saved = localStorage.getItem(this.appStorageKey);
            if (saved && this.isValidPreset(saved)) return saved;
        } catch (e) { /* ignore */ }
        try {
            const legacy = localStorage.getItem('vf_colorPalette');
            if (legacy && this.isValidPreset(legacy)) return legacy;
        } catch (e) { /* ignore */ }
        return 'grayscale';
    }

    saveAppTheme(paletteId) {
        try {
            localStorage.setItem(this.appStorageKey, paletteId);
            localStorage.setItem('vf_colorPalette', paletteId);
        } catch (e) { /* ignore */ }
    }

    isValidPreset(id) {
        if (id && String(id).indexOf('_faction_') === 0) return true;
        if (typeof colorPaletteSystem !== 'undefined' && colorPaletteSystem.palettes) {
            return !!colorPaletteSystem.palettes[id];
        }
        return this.presetIds.indexOf(id) !== -1;
    }

    getPresetOptions(includeInherit) {
        const list = includeInherit ? [{ id: 'inherit', name: 'Inherit' }] : [];
        if (typeof colorManager !== 'undefined' && colorManager.getPalettes) {
            return list.concat(colorManager.getPalettes());
        }
        return list.concat(this.presetIds.map(id => ({
            id: id,
            name: id.charAt(0).toUpperCase() + id.slice(1),
            primary: '#808080'
        })));
    }

    getAppTheme() {
        return this.appTheme;
    }

    /**
     * The app theme follows the faction; a manual pick is ignored and the
     * faction palette is (re)applied instead. Kept for existing callers.
     */
    setAppTheme() {
        return this.restoreAppTheme();
    }

    /**
     * Re-apply the faction app theme (menus / after leaving a level).
     */
    restoreAppTheme() {
        this.appTheme = this.ensureFactionPalette();
        this.mode = 'app';
        this.contextSource = { level: 'app', id: null, palette: this.appTheme };
        this._apply(this.appTheme, false);
        this.applyEnvironment(null);
        return this.appTheme;
    }

    /**
     * Apply a planet/galaxy/stage theme to the environment only (--env-* vars).
     * The global palette stays on the faction theme.
     */
    applyContextTheme(paletteId, meta) {
        if (!paletteId || paletteId === 'inherit' || !this.isValidPreset(paletteId)) {
            return this.restoreAppTheme();
        }
        if (this.mode !== 'context') {
            this.appTheme = this.ensureFactionPalette();
            this._apply(this.appTheme, false);
        }
        this.mode = 'context';
        this.contextSource = Object.assign({ level: 'context', id: null, palette: paletteId }, meta || {});
        this.applyEnvironment(paletteId);
        return paletteId;
    }

    /**
     * Write the environment palette to --env-* (background layers only).
     * null → environment mirrors the current app palette.
     */
    applyEnvironment(paletteId) {
        if (typeof document === 'undefined' || typeof colorPaletteSystem === 'undefined') return;
        let pal = null;
        const src = paletteId ? colorPaletteSystem.palettes[paletteId] : null;
        if (src) {
            pal = this.expandWithAppRecipe({
                name: src.name,
                baseColor: src.baseColor || src.primary,
                secondBaseColor: src.secondBaseColor
            });
        } else {
            pal = colorPaletteSystem.getCurrentColors ? colorPaletteSystem.getCurrentColors() : null;
        }
        if (!pal) return;
        this.environmentColors = pal;
        const root = document.documentElement;
        const set = (k, v, fb) => root.style.setProperty(k, v || fb);
        set('--env-primary', pal.primary, '#808080');
        set('--env-secondary', pal.secondary, pal.primary);
        set('--env-accent', pal.accent, pal.primary);
        set('--env-background', pal.background, '#0a0a0a');
        set('--env-background-light', pal.backgroundLight, pal.background);
        set('--env-text', pal.text, '#e0e0e0');
        set('--env-text-secondary', pal.textSecondary, pal.text);
    }

    getEnvironmentColors() {
        return this.environmentColors
            || (typeof colorPaletteSystem !== 'undefined' && colorPaletteSystem.getCurrentColors
                ? colorPaletteSystem.getCurrentColors() : null);
    }

    /**
     * Global look recipe (contrast, saturation, tones, icons).
     * Themes / planets only swap baseColor.
     */
    getAppRecipe() {
        if (typeof colorPaletteSystem === 'undefined') return null;
        if (typeof colorPaletteSystem.getGlobalLook === 'function') {
            return colorPaletteSystem.getGlobalLook();
        }
        const app = colorPaletteSystem.palettes[this.appTheme]
            || colorPaletteSystem.palettes.grayscale;
        if (!app) return null;
        return {
            brightness: Number.isFinite(Number(app.brightness)) ? Number(app.brightness) : 50,
            contrast: Number.isFinite(Number(app.contrast)) ? Number(app.contrast) : 50,
            saturation: Number.isFinite(Number(app.saturation)) ? Number(app.saturation) : 100,
            tones: app.tones ? Object.assign({}, app.tones) : undefined,
            iconContrast: Number.isFinite(Number(app.iconContrast)) ? Number(app.iconContrast) : 65,
            iconBrightness: Number.isFinite(Number(app.iconBrightness)) ? Number(app.iconBrightness) : 50,
            iconSaturation: Number.isFinite(Number(app.iconSaturation)) ? Number(app.iconSaturation) : 50
        };
    }

    /**
     * Expand a context palette from baseColor (+ optional secondBaseColor).
     */
    expandWithAppRecipe(spec) {
        const src = spec || {};
        let second = src.secondBaseColor || null;
        if (!second && typeof colorPaletteSystem !== 'undefined' && colorPaletteSystem.getSecondBaseColor) {
            const appId = this.appTheme || colorPaletteSystem.currentPalette;
            second = colorPaletteSystem.getSecondBaseColor(appId);
        }
        return colorPaletteSystem.expandPalette({
            name: src.name || 'Context',
            baseColor: src.baseColor || src.primary || '#808080',
            secondBaseColor: second
                || (colorPaletteSystem.defaultSecondBaseColor || '#FFFFFF')
        });
    }

    _apply(paletteId, persist) {
        let id = paletteId;
        // Context (ingame/planet): only baseColor changes — global look + 2nd base stay
        if (!persist && typeof colorPaletteSystem !== 'undefined' && colorPaletteSystem.palettes[paletteId]) {
            const src = colorPaletteSystem.palettes[paletteId];
            const tempId = '_ctx_active';
            colorPaletteSystem.palettes[tempId] = this.expandWithAppRecipe({
                name: src.name,
                baseColor: src.baseColor || src.primary,
                secondBaseColor: src.secondBaseColor
            });
            id = tempId;
        }
        if (typeof colorManager !== 'undefined' && colorManager.setPalette) {
            colorManager.setPalette(id, { persist: !!persist, isAppTheme: !!persist });
        } else if (typeof colorPaletteSystem !== 'undefined') {
            colorPaletteSystem.applyPalette(id, { persist: !!persist });
        }
    }

    normalizeThemeId(value) {
        if (value == null || value === '' || value === 'inherit' || value === 'default') {
            return null;
        }
        const id = String(value).toLowerCase();
        return this.isValidPreset(id) ? id : null;
    }

    normalizeHexColor(value) {
        if (value == null || value === '' || value === 'inherit') return null;
        if (typeof colorPaletteSystem !== 'undefined' && colorPaletteSystem.normalizeHex) {
            const hex = colorPaletteSystem.normalizeHex(value);
            return hex || null;
        }
        const s = String(value).trim();
        if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
        return null;
    }

    galaxyPaletteId(galaxyId) {
        const gid = String(galaxyId || 'galaxy').toLowerCase().replace(/[^a-z0-9_]+/g, '_');
        return 'gxy_' + gid;
    }

    ensureGalaxyPalette(galaxyId, baseColor) {
        const hex = this.normalizeHexColor(baseColor);
        if (!hex || typeof colorPaletteSystem === 'undefined') return null;
        const id = this.galaxyPaletteId(galaxyId);
        const name = (typeof planetConfigManager !== 'undefined'
            && planetConfigManager.getGalaxy
            && planetConfigManager.getGalaxy(galaxyId)
            && planetConfigManager.getGalaxy(galaxyId).name)
            || galaxyId
            || 'Galaxy';
        colorPaletteSystem.palettes[id] = this.expandWithAppRecipe({
            name: String(name),
            baseColor: hex
        });
        return id;
    }

    /**
     * Resolve theme for planet + optional stage.
     * @returns {{ palette: string, source: string, planetId: string|null, stageKey: string|null, galaxyId: string|null }}
     */
    resolveTheme(planetId, stageKey) {
        const pid = planetId ? String(planetId).toLowerCase() : null;
        const sk = stageKey != null ? String(stageKey) : null;
        let galaxyId = null;
        let stageTheme = null;
        let planetTheme = null;
        let galaxyPalette = null;

        if (typeof planetConfigManager !== 'undefined' && pid) {
            const cfg = planetConfigManager.getConfig(pid);
            galaxyId = planetConfigManager.getPlanetGalaxyId(pid);
            planetTheme = this.normalizeThemeId(cfg && cfg.theme);
            if (sk && cfg && cfg.stages && cfg.stages[sk]) {
                stageTheme = this.normalizeThemeId(cfg.stages[sk].theme);
            }
            const galaxy = planetConfigManager.getGalaxy(galaxyId);
            if (galaxy) {
                planetConfigManager.migrateGalaxyThemeToBaseColor(galaxy);
                if (galaxy.baseColor) {
                    galaxyPalette = this.ensureGalaxyPalette(galaxyId, galaxy.baseColor);
                } else {
                    galaxyPalette = this.normalizeThemeId(galaxy.theme);
                }
            }
        }

        if (stageTheme) {
            return { palette: stageTheme, source: 'stage', planetId: pid, stageKey: sk, galaxyId: galaxyId };
        }
        if (planetTheme) {
            return { palette: planetTheme, source: 'planet', planetId: pid, stageKey: sk, galaxyId: galaxyId };
        }
        if (galaxyPalette) {
            return { palette: galaxyPalette, source: 'galaxy', planetId: pid, stageKey: sk, galaxyId: galaxyId };
        }
        return { palette: this.appTheme, source: 'app', planetId: pid, stageKey: sk, galaxyId: galaxyId };
    }

    /**
     * Apply resolved theme for a planet/stage (gameplay or editor preview).
     */
    applyForPlanet(planetId, stageKey) {
        const resolved = this.resolveTheme(planetId, stageKey);
        if (resolved.source === 'app') {
            this.restoreAppTheme();
        } else {
            this.applyContextTheme(resolved.palette, {
                level: resolved.source,
                id: resolved.planetId,
                stageKey: resolved.stageKey,
                galaxyId: resolved.galaxyId,
                palette: resolved.palette
            });
        }
        return resolved;
    }

    /**
     * Apply from a CoreLevelManager level object.
     */
    applyForLevel(level) {
        if (!level) return this.restoreAppTheme();
        const planetId = (level.planetId || level.background || level.id || '')
            .toString().toLowerCase().split('-')[0];
        const stageKey = level.stageKey != null
            ? String(level.stageKey)
            : (level.isBoss ? 'boss' : (level.stage != null ? String(level.stage) : '1'));
        return this.applyForPlanet(planetId, stageKey);
    }
}

let themeContextManager = new ThemeContextManager();
