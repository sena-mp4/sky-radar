/**
 * Procedural Web Audio API spatial soundscape (100% CSP-safe, zero external audio assets).
 * Features:
 *  - Warm melancholic ambient space drone fed through a damped stereo feedback-delay reverb tail.
 *  - Zero harsh wind noise during normal camera orbit/pan/zoom.
 *  - Ultra-soft, heavily low-passed atmospheric silk strictly below 160 km during fast dives.
 *  - Deep resonant harmonic warp shimmer strictly during interplanetary/intergalactic flyTo.
 *  - Cinematic multi-voice harmonic chord swells tailored by destination class (black hole,
 *    galaxy, nebula, star, planet/moon/exoplanet, spacecraft/comet/asteroid).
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
  private reverbSend: GainNode | null = null;

  // Ambient drone nodes
  private subOsc: OscillatorNode | null = null;
  private padOscA: OscillatorNode | null = null;
  private padOscB: OscillatorNode | null = null;
  private padOscC: OscillatorNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;

  // Ultra-soft deep-atmosphere silk wind nodes (only < 160 km & moving)
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // Smooth harmonic warp shimmer nodes (only during flyTo transitions)
  private warpOscA: OscillatorNode | null = null;
  private warpOscB: OscillatorNode | null = null;
  private warpFilter: BiquadFilterNode | null = null;
  private warpGain: GainNode | null = null;

  // Celestial signature nodes
  private sigOscA: OscillatorNode | null = null;
  private sigOscB: OscillatorNode | null = null;
  private sigFilter: BiquadFilterNode | null = null;
  private sigEnvGain: GainNode | null = null;
  private pulseLfo: OscillatorNode | null = null;
  private pulseDepth: GainNode | null = null;

  private prefs: AudioPreferences = {
    enabled: false,
    ambientVolume: 0.45,
    signatureVolume: 0.45,
    uiVolume: 0.35,
  };
  private disposed = false;
  private wasFlyingTo = false;
  private lastFocusId = 'earth';
  private lastFocusKind = 'planet';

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

    // 1. Scale-reactive dreamy melancholic ambient drone (warm fifth + ninth feel)
    const baseFreq = 38 + solar * 9 + planet * 6 + atmosphere * 3 - galaxy * 7;
    const cutoff = 120 + solar * 120 + planet * 105 + atmosphere * 85 + galaxy * 75;
    this.subOsc?.frequency.setTargetAtTime(Math.max(28, baseFreq), t, 0.55);
    this.padOscA?.frequency.setTargetAtTime(baseFreq * 1.5, t, 0.65); // pure fifth
    this.padOscB?.frequency.setTargetAtTime(baseFreq * (2.0 + galaxy * 0.2), t, 0.65);
    this.padOscC?.frequency.setTargetAtTime(baseFreq * 2.25, t, 0.8); // soft ninth shimmer
    this.droneFilter?.frequency.setTargetAtTime(cutoff, t, 0.55);

    // 2. Ultra-soft warm atmospheric silk ONLY deep inside an atmosphere (< 160 km) while moving
    const isAtmoWorld = ATMOSPHERIC_WORLDS.has(frame.focusId);
    const speedSoft = Math.max(0, Math.min(1, (frame.cameraSpeedKms - 8) / 140));
    const windAmt =
      isAtmoWorld && frame.altitudeKm < 160
        ? Math.max(0, Math.min(1, 1 - frame.altitudeKm / 160)) * speedSoft
        : 0;
    this.windGain?.gain.setTargetAtTime(windAmt * 0.085, t, 0.35);
    this.windFilter?.frequency.setTargetAtTime(160 + windAmt * 240, t, 0.35);

    // 3. Silky deeply low-passed harmonic shimmer strictly during flyTo (ZERO camera-drag wind!)
    const warpTarget = frame.isFlyingTo ? 0.14 : 0.0;
    const warpFreq = frame.isFlyingTo ? 110 + galaxy * 40 + (1 - atmosphere) * 55 : 98;
    this.warpGain?.gain.setTargetAtTime(warpTarget, t, frame.isFlyingTo ? 0.35 : 0.55);
    this.warpOscA?.frequency.setTargetAtTime(warpFreq, t, 0.45);
    this.warpOscB?.frequency.setTargetAtTime(warpFreq * 1.502, t, 0.45);
    this.warpFilter?.frequency.setTargetAtTime(frame.isFlyingTo ? 420 : 180, t, 0.45);

    // Soft arrival harmonic bloom when a flyTo finishes
    if (this.wasFlyingTo && !frame.isFlyingTo) {
      this.playArrivalBloom(frame.focusKind, frame.focusId);
    }
    this.wasFlyingTo = frame.isFlyingTo;
    this.lastFocusId = frame.focusId;
    this.lastFocusKind = frame.focusKind;

    // 4. Context-aware subtle celestial sonic signatures
    let sigFreqA = 110;
    let sigFreqB = 165;
    let sigCutoff = 360;
    let sigAmp = 0.0;
    let pulseAmt = 0.0;

    if (frame.focusId === 'sgr-a' || frame.focusId === 'cygnus-x1') {
      sigFreqA = 44;
      sigFreqB = 65.8;
      sigCutoff = 165;
      sigAmp = 0.24;
    } else if (frame.focusId === 'crab-pulsar') {
      sigFreqA = 220;
      sigFreqB = 330.6;
      sigCutoff = 820;
      sigAmp = 0.12;
      pulseAmt = 0.08;
    } else if (frame.focusId === 'sun') {
      sigFreqA = 65.4;
      sigFreqB = 98.0;
      sigCutoff = 260;
      sigAmp = 0.16;
    } else if (frame.focusKind === 'nebula' || frame.focusKind === 'galaxy') {
      sigFreqA = 146.83;
      sigFreqB = 220.0;
      sigCutoff = 620;
      sigAmp = 0.10;
    } else if (frame.focusId === 'saturn' || frame.focusId === 'jupiter') {
      sigFreqA = 110 + Math.sin(elapsedSec * 0.22) * 2.2;
      sigFreqB = 165;
      sigCutoff = 480;
      sigAmp = 0.09;
    }

    this.sigOscA?.frequency.setTargetAtTime(sigFreqA, t, 0.45);
    this.sigOscB?.frequency.setTargetAtTime(sigFreqB, t, 0.45);
    this.sigFilter?.frequency.setTargetAtTime(sigCutoff, t, 0.45);
    this.sigEnvGain?.gain.setTargetAtTime(sigAmp, t, 0.55);
    this.pulseDepth?.gain.setTargetAtTime(pulseAmt, t, 0.25);
  }

  public playSelectClick(): void {
    if (!this.prefs.enabled || this.prefs.uiVolume <= 0.005 || this.disposed) return;
    this.unlockFromGesture();
    if (!this.ctx || !this.uiGain || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(340, t + 0.055);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.08, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    osc.connect(env).connect(this.uiGain);
    if (this.reverbSend) env.connect(this.reverbSend);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  /**
   * Rich melancholic multi-voice harmonic swell on warp departure,
   * subtly voiced to the destination class (replaces the old plain beep).
   */
  public playLockChime(targetKind?: string, targetId?: string): void {
    if (!this.prefs.enabled || this.prefs.uiVolume <= 0.005 || this.disposed) return;
    this.unlockFromGesture();
    if (!this.ctx || !this.uiGain || this.ctx.state !== 'running') return;

    const kind = targetKind ?? this.lastFocusKind;
    const id = targetId ?? this.lastFocusId;
    const t = this.ctx.currentTime;

    const isDeep =
      kind === 'galactic-center' ||
      kind === 'galaxy' ||
      id === 'sgr-a' ||
      id === 'cygnus-x1' ||
      id.includes('andromeda') ||
      id.includes('sombrero') ||
      id.includes('whirlpool') ||
      id.includes('triangulum') ||
      id === 'lmc' ||
      id === 'smc';
    const isSmall = kind === 'spacecraft' || kind === 'asteroid' || kind === 'comet';
    const isAiry = kind === 'nebula' || kind === 'star';

    let notes: number[];
    let attack: number;
    let release: number;
    let cutoff: number;
    let gainScale: number;
    let oscType: OscillatorType = 'triangle';

    if (isDeep) {
      // Cathedral organ fifth + minor ninth (D2, A2, F3, E4)
      notes = [73.42, 110.0, 174.61, 220.0];
      attack = 0.24;
      release = 2.6;
      cutoff = 520;
      gainScale = 0.14;
      oscType = 'sawtooth';
    } else if (isSmall) {
      // Delicate soft glassy telemetry harmonic pair
      notes = [329.63, 493.88, 659.25];
      attack = 0.04;
      release = 0.95;
      cutoff = 1150;
      gainScale = 0.075;
      oscType = 'sine';
    } else if (isAiry) {
      // Ethereal shimmering fifth + ninth swell (E3, B3, F#4, D5)
      notes = [164.81, 246.94, 369.99, 493.88];
      attack = 0.22;
      release = 2.2;
      cutoff = 1050;
      gainScale = 0.085;
      oscType = 'sine';
    } else {
      // Warm glassy melancholic chord for planets, moons, dwarfs & exoplanets (A2, E3, B3, C#4)
      notes = [110.0, 164.81, 246.94, 293.66];
      attack = 0.14;
      release = 1.9;
      cutoff = 780;
      gainScale = 0.105;
      oscType = 'triangle';
    }

    this.triggerPadChord(t, notes, attack, release, cutoff, gainScale, oscType);
  }

  private playArrivalBloom(targetKind: string, targetId: string): void {
    if (!this.ctx || !this.signatureGain || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const isDeep =
      targetKind === 'galactic-center' ||
      targetKind === 'galaxy' ||
      targetId === 'sgr-a' ||
      targetId === 'cygnus-x1';
    const notes = isDeep ? [55.0, 82.41, 164.81] : [146.83, 220.0, 329.63];
    this.triggerPadChord(t, notes, 0.35, 2.4, isDeep ? 420 : 680, isDeep ? 0.08 : 0.055, 'sine');
  }

  private triggerPadChord(
    startTime: number,
    frequencies: number[],
    attack: number,
    release: number,
    cutoffHz: number,
    peakGain: number,
    wave: OscillatorType,
  ): void {
    if (!this.ctx || !this.uiGain) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz * 0.45, startTime);
    filter.frequency.exponentialRampToValueAtTime(cutoffHz, startTime + attack);
    filter.frequency.exponentialRampToValueAtTime(Math.max(140, cutoffHz * 0.32), startTime + attack + release);
    filter.Q.value = 0.85;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + attack + release);

    filter.connect(env).connect(this.uiGain);
    if (this.reverbSend) env.connect(this.reverbSend);

    const perVoice = 1 / Math.max(1, frequencies.length);
    frequencies.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const vg = this.ctx.createGain();
      osc.type = i === 0 && wave === 'sawtooth' ? 'triangle' : wave;
      // Subtle organic detune gives rich cinema width
      osc.frequency.setValueAtTime(freq, startTime);
      osc.detune.setValueAtTime((i % 2 === 0 ? -1 : 1) * (3.5 + i * 1.2), startTime);
      vg.gain.value = perVoice * (i === 0 ? 1.15 : 0.9);
      osc.connect(vg).connect(filter);
      osc.start(startTime);
      osc.stop(startTime + attack + release + 0.08);
    });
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

    // Warm dreamy stereo ping-pong feedback delay / reverb sheen
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.52;
    const delayL = ctx.createDelay(1.2);
    const delayR = ctx.createDelay(1.2);
    delayL.delayTime.value = 0.37;
    delayR.delayTime.value = 0.53;
    const dampL = ctx.createBiquadFilter();
    const dampR = ctx.createBiquadFilter();
    dampL.type = 'lowpass';
    dampR.type = 'lowpass';
    dampL.frequency.value = 1150;
    dampR.frequency.value = 920;
    const fbL = ctx.createGain();
    const fbR = ctx.createGain();
    fbL.gain.value = 0.48;
    fbR.gain.value = 0.44;
    const wetMix = ctx.createGain();
    wetMix.gain.value = 0.46;

    this.reverbSend.connect(delayL);
    this.reverbSend.connect(delayR);
    delayL.connect(dampL).connect(fbL).connect(delayR);
    delayR.connect(dampR).connect(fbR).connect(delayL);

    if (typeof ctx.createStereoPanner === 'function') {
      const panL = ctx.createStereoPanner();
      const panR = ctx.createStereoPanner();
      panL.pan.value = -0.58;
      panR.pan.value = 0.58;
      dampL.connect(panL).connect(wetMix);
      dampR.connect(panR).connect(wetMix);
    } else {
      dampL.connect(wetMix);
      dampR.connect(wetMix);
    }
    wetMix.connect(this.masterGain);

    // Sub-bass + warm harmonic pad drone (fifth + ninth shimmer)
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 180;
    this.droneFilter.Q.value = 1.1;

    const droneMix = ctx.createGain();
    droneMix.gain.value = 0.17;
    this.droneFilter.connect(droneMix);
    droneMix.connect(this.ambientGain);
    droneMix.connect(this.reverbSend);

    this.subOsc = ctx.createOscillator();
    this.subOsc.type = 'sine';
    this.subOsc.frequency.value = 42;
    this.subOsc.connect(this.droneFilter);

    this.padOscA = ctx.createOscillator();
    this.padOscA.type = 'triangle';
    this.padOscA.frequency.value = 63;
    const padGainA = ctx.createGain();
    padGainA.gain.value = 0.34;
    this.padOscA.connect(padGainA).connect(this.droneFilter);

    this.padOscB = ctx.createOscillator();
    this.padOscB.type = 'sine';
    this.padOscB.frequency.value = 84;
    const padGainB = ctx.createGain();
    padGainB.gain.value = 0.24;
    this.padOscB.connect(padGainB).connect(this.droneFilter);

    this.padOscC = ctx.createOscillator();
    this.padOscC.type = 'sine';
    this.padOscC.frequency.value = 94.5;
    const padGainC = ctx.createGain();
    padGainC.gain.value = 0.16;
    this.padOscC.connect(padGainC).connect(this.droneFilter);

    // Deep brown-noise buffer strictly for ultra-soft silk wind (< 160 km fast dive)
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, length, sampleRate);
    const data = noiseBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = Math.max(-1, Math.min(1, lastOut * 2.2));
    }

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 220;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.ambientGain);

    // Silky harmonic warp shimmer strictly during flyTo (replaces harsh wind noise!)
    this.warpFilter = ctx.createBiquadFilter();
    this.warpFilter.type = 'lowpass';
    this.warpFilter.frequency.value = 240;
    this.warpFilter.Q.value = 1.2;
    this.warpGain = ctx.createGain();
    this.warpGain.gain.value = 0;
    this.warpFilter.connect(this.warpGain);
    this.warpGain.connect(this.signatureGain);
    this.warpGain.connect(this.reverbSend);

    this.warpOscA = ctx.createOscillator();
    this.warpOscA.type = 'sine';
    this.warpOscA.frequency.value = 110;
    const warpGainA = ctx.createGain();
    warpGainA.gain.value = 0.55;
    this.warpOscA.connect(warpGainA).connect(this.warpFilter);

    this.warpOscB = ctx.createOscillator();
    this.warpOscB.type = 'triangle';
    this.warpOscB.frequency.value = 165.2;
    const warpGainB = ctx.createGain();
    warpGainB.gain.value = 0.32;
    this.warpOscB.connect(warpGainB).connect(this.warpFilter);

    // Celestial signature voices
    this.sigFilter = ctx.createBiquadFilter();
    this.sigFilter.type = 'lowpass';
    this.sigFilter.frequency.value = 340;
    this.sigEnvGain = ctx.createGain();
    this.sigEnvGain.gain.value = 0;
    this.sigFilter.connect(this.sigEnvGain);
    this.sigEnvGain.connect(this.signatureGain);
    this.sigEnvGain.connect(this.reverbSend);

    this.sigOscA = ctx.createOscillator();
    this.sigOscA.type = 'triangle';
    this.sigOscA.frequency.value = 110;
    const sigGainA = ctx.createGain();
    sigGainA.gain.value = 0.28;
    this.sigOscA.connect(sigGainA).connect(this.sigFilter);

    this.sigOscB = ctx.createOscillator();
    this.sigOscB.type = 'sine';
    this.sigOscB.frequency.value = 165;
    const sigGainB = ctx.createGain();
    sigGainB.gain.value = 0.42;
    this.sigOscB.connect(sigGainB).connect(this.sigFilter);

    // Subtle rhythmic modulation for Crab Pulsar
    this.pulseLfo = ctx.createOscillator();
    this.pulseLfo.type = 'sine';
    this.pulseLfo.frequency.value = 2.8;
    this.pulseDepth = ctx.createGain();
    this.pulseDepth.gain.value = 0;
    this.pulseLfo.connect(this.pulseDepth).connect(this.sigEnvGain.gain);

    this.subOsc.start();
    this.padOscA.start();
    this.padOscB.start();
    this.padOscC.start();
    windSrc.start();
    this.warpOscA.start();
    this.warpOscB.start();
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
    this.masterGain.gain.setTargetAtTime(this.prefs.enabled ? 0.88 : 0.0, t, 0.12);
    this.ambientGain.gain.setTargetAtTime(this.prefs.ambientVolume, t, 0.12);
    this.signatureGain.gain.setTargetAtTime(this.prefs.signatureVolume, t, 0.12);
    this.uiGain.gain.setTargetAtTime(this.prefs.uiVolume, t, 0.12);
  }
}
