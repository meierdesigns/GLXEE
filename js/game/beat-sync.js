"use strict";

/**
 * Beat clock synced to planet soundtrack / procedural ambient.
 * YouTube audio cannot be analyzed in-browser; BPM + start time drive the pulse.
 */
class BeatSyncManager {
    constructor() {
        this.active = false;
        this.bpm = 120;
        this.beatsPerBar = 4;
        this.startMs = 0;
        this.offsetMs = 0;
        this.planetId = null;
        this.gameplayEnabled = false;

        this.beatIndex = 0;
        this.barBeat = 0;
        this.phase = 0;
        this.barPhase = 0;
        this.pulse = 0;
        this.justBeat = false;
        this.justDownbeat = false;
        this._lastBeatIndex = -1;

        // Beat-synced critical / power shots removed — groove still drives enemy motion.
        this.powerWindow = 0;
        this.powerDamageMul = 1;
        this.powerCooldownMul = 1;
        this._powerConsumedBeat = -1;

        // Curated to match the tempo/feel of the procedural ambient drone in
        // sounds.js (planetAmbient lfo/filter/base) used when no YouTube
        // soundtrack link is configured, rather than an arbitrary guess.
        this.defaultBpm = {
            mars: 92,
            jupiter: 84,
            saturn: 100,
            neptune: 96,
            pluto: 118
        };
    }

    resolveBpm(planetId) {
        const id = String(planetId || '').toLowerCase().split('-')[0];
        if (typeof planetConfigManager !== 'undefined' && id) {
            const cfg = planetConfigManager.getConfig(id);
            if (cfg && cfg.soundtrackBpm != null) {
                const n = Number(cfg.soundtrackBpm);
                if (Number.isFinite(n) && n >= 60 && n <= 220) return n;
            }
        }
        return this.defaultBpm[id] || 120;
    }

    start(planetId, bpm) {
        const id = String(planetId || 'mars').toLowerCase().split('-')[0];
        this.planetId = id;
        this.bpm = Math.max(60, Math.min(960, Number(bpm) || this.resolveBpm(id)));
        this.startMs = performance.now();
        this.offsetMs = 0;
        this.active = true;
        this._lastBeatIndex = -1;
        this._powerConsumedBeat = -1;
        this.justBeat = false;
        this.justDownbeat = false;
        this.update(0);
    }

    restartFromNow() {
        if (!this.active) return;
        this.startMs = performance.now();
        this._lastBeatIndex = -1;
        this._powerConsumedBeat = -1;
    }

    stop() {
        this.active = false;
        this.pulse = 0;
        this.phase = 0;
        this.justBeat = false;
        this.justDownbeat = false;
        this._lastBeatIndex = -1;
        this._powerConsumedBeat = -1;
    }

    setBpm(bpm) {
        const n = Number(bpm);
        if (!Number.isFinite(n)) return;
        this.bpm = Math.max(60, Math.min(960, n));
    }

    beatDurationMs() {
        return 60000 / Math.max(1, this.bpm);
    }

    update(deltaTime) {
        this.justBeat = false;
        this.justDownbeat = false;
        if (!this.active) {
            this.pulse = 0;
            this.phase = 0;
            return;
        }

        const elapsed = Math.max(0, performance.now() - this.startMs - this.offsetMs);
        const beatMs = this.beatDurationMs();
        const rawBeat = elapsed / beatMs;
        const beatIndex = Math.floor(rawBeat);
        this.phase = rawBeat - beatIndex;
        this.beatIndex = beatIndex;
        this.barBeat = ((beatIndex % this.beatsPerBar) + this.beatsPerBar) % this.beatsPerBar;
        this.barPhase = (this.barBeat + this.phase) / this.beatsPerBar;

        // Sharp attack pulse on each beat
        const attack = Math.max(0, 1 - this.phase / 0.22);
        this.pulse = attack * attack;

        if (beatIndex !== this._lastBeatIndex) {
            this.justBeat = true;
            this.justDownbeat = this.barBeat === 0;
            this._lastBeatIndex = beatIndex;
        }

        if (deltaTime == null) return;
    }

    isPowerBeatWindow() {
        return false;
    }

    consumePowerShot() {}

    getEnemySpeedMul() {
        if (!this.active) return 1;
        // Idle groove + kick surge
        const groove = 0.82 + 0.18 * Math.sin(this.barPhase * Math.PI * 2);
        const kick = 1 + 0.45 * this.pulse * (this.barBeat === 0 ? 1.25 : 0.85);
        return Math.max(0.55, Math.min(1.75, groove * kick));
    }

    getEnemyBobOffset() {
        if (!this.active) return 0;
        return Math.sin(this.barPhase * Math.PI * 2) * (1.2 + 1.8 * this.pulse);
    }

    getWobbleAmpMul() {
        if (!this.active) return 1;
        return this.justDownbeat ? 1.6 : (1 + 0.25 * this.pulse);
    }

    getFormationPulseMul() {
        if (!this.active) return 1;
        return this.justDownbeat ? 1.3 : 1;
    }

    getEvasionFreqPulse() {
        return (this.active && this.justDownbeat) ? 1.25 : 1;
    }

    getPlayerDamageMul() {
        if (!this.isPowerBeatWindow()) return 1;
        return this.powerDamageMul;
    }

    getPlayerCooldownMul() {
        if (!this.isPowerBeatWindow()) return 1;
        return this.powerCooldownMul;
    }

    getShotOptions() {
        return { chargeMult: 1, beatPower: false };
    }

    getPulse() {
        return this.active ? this.pulse : 0;
    }

    getBpm() {
        return this.bpm;
    }

    isActive() {
        return this.active;
    }

    /**
     * Whether the music tempo may steer gameplay (enemy speed, bob, wobble, fire timing).
     * Off: enemies and player run at their own stats regardless of the soundtrack BPM;
     * the beat clock still drives purely visual pulses.
     */
    drivesGameplay() {
        return this.active && this.gameplayEnabled === true;
    }
}

const beatSyncManager = new BeatSyncManager();
window.beatSyncManager = beatSyncManager;
