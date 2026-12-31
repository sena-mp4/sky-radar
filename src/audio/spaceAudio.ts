/**
 * Procedural Web Audio API spatial soundscape (100% CSP-safe, zero external audio assets).
 * Clean user-gesture unlock, independent gain buses (`ambient`, `signature`, `ui`),
 * smooth `setTargetAtTime` transitions (zero clicks/pops), and strict `.dispose()`.
 */

import type { AudioPreferences } from '../core/preferences';
import type { ScaleWeights } from '../core/universeScale';

const ATMOSPHERIC_WORLDS = new Set(['earth', 'mars', 'venus', 'titan']);

export interface SpaceAudioFrame {
  scaleWeights: ScaleWeights;
  focusId: string;
  focusKind: string;
  altitudeKm: number;
  isFlyingTo: boolean;
  cameraSpeedKms: number;
}

export class SpaceAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private signatureGain: GainNode | null = null;
  private uiGain: GainNode | null = null;

  // Ambient drone nodes
  private subOsc: OscillatorNode | null = null;
  private padOscA: OscillatorNode | null = null;
  private padOscB: OscillatorNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;

  // Atmospheric wind noise nodes
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // Celestial signature nodes
  private sigOscA: OscillatorNode | null = null;
  private sigOscB: OscillatorNode | null = null;
  private sigFilter: BiquadFilterNode | null = null;
  private sigEnvGain: GainNode | null = null;
  private pulseLfo: OscillatorNode | null = null;
  private pulseDepth: GainNode | null = null;

  // Warp sweep filter/gain
  private warpFilter: BiquadFilterNode | null = null;
  private warpGain: GainNode | null = null;

  private prefs: AudioPreferences = {
    enabled: false,
    ambientVolume: 0.45,
    signatureVolume: 0.45,
    uiVolume: 0.35,
  };
  private disposed = false;

  public setPreferences(prefs: AudioPreferences): void {
    this.prefs = { ...prefs };
    if (this.prefs.enabled && !this.disposed) {
      this.ensureInitialized();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // Browser may wait for the next user gesture
        });
      }
    }
    this.syncGainBuses();
  }

  public unlockFromGesture(): void {
    if (this.disposed || !this.prefs.enabled) return;
    this.ensureInitialized();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public update(frame: SpaceAudioFrame, elapsedSec: number): void {
    if (!this.ctx || !this.prefs.enabled || this.ctx.state !== 'running' || this.disposed) return;
    const t = this.ctx.currentTime;
    const { galaxy, solar, planet, atmosphere } = frame.scaleWeights;

    // 1. Scale-reactive melancholic ambient drone
    const baseFreq = 38 + solar * 11 + planet * 7 + atmosphere * 3 - galaxy * 8;
    const cutoff = 110 + solar * 140 + planet * 120 + atmosphere * 90 + galaxy * 60;
    this.subOsc?.frequency.setTargetAtTime(Math.max(28, baseFreq), t, 0.35);
    this.padOscA?.frequency.setTargetAtTime(baseFreq * 1.5, t, 0.45);
    this.padOscB?.frequency.setTargetAtTime(baseFreq * (2.0 + galaxy * 0.25), t, 0.45);
    this.droneFilter?.frequency.setTargetAtTime(cutoff, t, 0.35);

    // 2. Atmospheric entry wind rising organically below ~300 km
    const isAtmoWorld = ATMOSPHERIC_WORLDS.has(frame.focusId);
    const windAmt =
      isAtmoWorld && frame.altitudeKm < 320
        ? Math.max(0, Math.min(1, 1 - frame.altitudeKm / 320))
        : 0;
    this.windGain?.gain.setTargetAtTime(windAmt * 0.22, t, 0.25);
    this.windFilter?.frequency.setTargetAtTime(220 + windAmt * 680, t, 0.25);

    // 3. Velocity-driven warp sweep during fly-to / fast zoom
    const speedFactor = frame.isFlyingTo
      ? 0.85
      : Math.max(0, Math.min(1, (frame.cameraSpeedKms - 180) / 1400));
    this.warpGain?.gain.setTargetAtTime(speedFactor * 0.14, t, 0.18);
    this.warpFilter?.frequency.setTargetAtTime(260 + speedFactor * 1650, t, 0.18);

    // 4. Context-aware celestial sonic signatures
    let sigFreqA = 110;
    let sigFreqB = 165;
    let sigCutoff = 420;
    let sigAmp = 0.0;
    let pulseAmt = 0.0;

    if (frame.focusId === 'sgr-a' || frame.focusId === 'cygnus-x1') {
      sigFreqA = 44;
      sigFreqB = 66.2;
      sigCutoff = 160;
      sigAmp = 0.32;
    } else if (frame.focusId === 'crab-pulsar') {
      sigFreqA = 240;
      sigFreqB = 362;
      sigCutoff = 1100;
      sigAmp = 0.18;
      pulseAmt = 0.14;
    } else if (frame.focusId === 'sun') {
      sigFreqA = 65;
      sigFreqB = 97.5;
      sigCutoff = 280;
      sigAmp = 0.22;
    } else if (frame.focusKind === 'nebula') {
      sigFreqA = 196;
      sigFreqB = 293.66;
      sigCutoff = 840;
      sigAmp = 0.14;
    } else if (frame.focusId === 'saturn' || frame.focusId === 'jupiter') {
      sigFreqA = 146.8 + Math.sin(elapsedSec * 0.25) * 4;
      sigFreqB = 220;
      sigCutoff = 620;
      sigAmp = 0.13;
    }

    this.sigOscA?.frequency.setTargetAtTime(sigFreqA, t, 0.32);
    this.sigOscB?.frequency.setTargetAtTime(sigFreqB, t, 0.32);
    this.sigFilter?.frequency.setTargetAtTime(sigCutoff, t, 0.32);
    this.sigEnvGain?.gain.setTargetAtTime(sigAmp, t, 0.4);
    this.pulseDepth?.gain.setTargetAtTime(pulseAmt, t, 0.2);
  }

  public playSelectClick(): void {
    if (!this.prefs.enabled || this.prefs.uiVolume <= 0.005 || this.disposed) return;
    this.unlockFromGesture();
    if (!this.ctx || !this.uiGain || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.045);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.18, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    osc.connect(env).connect(this.uiGain);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  public playLockChime(): void {
    if (!this.prefs.enabled || this.prefs.uiVolume <= 0.005 || this.disposed) return;
    this.unlockFromGesture();
    if (!this.ctx || !this.uiGain || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, t);
    osc.frequency.exponentialRampToValueAtTime(783.99, t + 0.14);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.14, t + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    osc.connect(env).connect(this.uiGain);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) {
      void ctx.close().catch(() => {});
    }
  }

  private ensureInitialized(): void {
    if (this.ctx || typeof window === 'undefined') return;
    const AudioCtor =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;

    const ctx = new AudioCtor();
    this.ctx = ctx;

    this.masterGain = ctx.createGain();
    this.ambientGain = ctx.createGain();
    this.signatureGain = ctx.createGain();
    this.uiGain = ctx.createGain();

    this.masterGain.connect(ctx.destination);
    this.ambientGain.connect(this.masterGain);
    this.signatureGain.connect(this.masterGain);
    this.uiGain.connect(this.masterGain);

    // Sub-bass + harmonic pad drone
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 180;
    this.droneFilter.Q.value = 1.4;

    const droneMix = ctx.createGain();
    droneMix.gain.value = 0.16;
    this.droneFilter.connect(droneMix).connect(this.ambientGain);

    this.subOsc = ctx.createOscillator();
    this.subOsc.type = 'sine';
    this.subOsc.frequency.value = 42;
    this.subOsc.connect(this.droneFilter);

    this.padOscA = ctx.createOscillator();
    this.padOscA.type = 'triangle';
    this.padOscA.frequency.value = 63;
    const padGainA = ctx.createGain();
    padGainA.gain.value = 0.35;
    this.padOscA.connect(padGainA).connect(this.droneFilter);

    this.padOscB = ctx.createOscillator();
    this.padOscB.type = 'sine';
    this.padOscB.frequency.value = 84;
    const padGainB = ctx.createGain();
    padGainB.gain.value = 0.25;
    this.padOscB.connect(padGainB).connect(this.droneFilter);

    // Shared procedural brown/pink noise buffer for wind & warp whoosh
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, length, sampleRate);
    const data = noiseBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = Math.max(-1, Math.min(1, lastOut * 2.8));
    }

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 0.85;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.ambientGain);

    const warpSrc = ctx.createBufferSource();
    warpSrc.buffer = noiseBuf;
    warpSrc.loop = true;
    this.warpFilter = ctx.createBiquadFilter();
    this.warpFilter.type = 'bandpass';
    this.warpFilter.frequency.value = 600;
    this.warpFilter.Q.value = 1.6;
    this.warpGain = ctx.createGain();
    this.warpGain.gain.value = 0;
    warpSrc.connect(this.warpFilter).connect(this.warpGain).connect(this.signatureGain);

    // Celestial signature voices
    this.sigFilter = ctx.createBiquadFilter();
    this.sigFilter.type = 'lowpass';
    this.sigFilter.frequency.value = 380;
    this.sigEnvGain = ctx.createGain();
    this.sigEnvGain.gain.value = 0;
    this.sigFilter.connect(this.sigEnvGain).connect(this.signatureGain);

    this.sigOscA = ctx.createOscillator();
    this.sigOscA.type = 'sawtooth';
    this.sigOscA.frequency.value = 110;
    const sigGainA = ctx.createGain();
    sigGainA.gain.value = 0.25;
    this.sigOscA.connect(sigGainA).connect(this.sigFilter);

    this.sigOscB = ctx.createOscillator();
    this.sigOscB.type = 'sine';
    this.sigOscB.frequency.value = 165;
    const sigGainB = ctx.createGain();
    sigGainB.gain.value = 0.45;
    this.sigOscB.connect(sigGainB).connect(this.sigFilter);

    // Subtle rhythmic modulation for Crab Pulsar
    this.pulseLfo = ctx.createOscillator();
    this.pulseLfo.type = 'sine';
    this.pulseLfo.frequency.value = 3.2;
    this.pulseDepth = ctx.createGain();
    this.pulseDepth.gain.value = 0;
    this.pulseLfo.connect(this.pulseDepth).connect(this.sigEnvGain.gain);

    this.subOsc.start();
    this.padOscA.start();
    this.padOscB.start();
    windSrc.start();
    warpSrc.start();
    this.sigOscA.start();
    this.sigOscB.start();
    this.pulseLfo.start();

    this.syncGainBuses();
  }

  private syncGainBuses(): void {
    if (!this.ctx || !this.masterGain || !this.ambientGain || !this.signatureGain || !this.uiGain) {
      return;
    }
    const t = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.prefs.enabled ? 0.9 : 0.0, t, 0.08);
    this.ambientGain.gain.setTargetAtTime(this.prefs.ambientVolume, t, 0.08);
    this.signatureGain.gain.setTargetAtTime(this.prefs.signatureVolume, t, 0.08);
    this.uiGain.gain.setTargetAtTime(this.prefs.uiVolume, t, 0.08);
  }
}
