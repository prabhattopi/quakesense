/**
 * Procedural Web Audio API seismic sonification engine.
 * Translates real-time P-wave, S-wave, and structural stress telemetry
 * into sub-bass ground rumble, high-frequency arrival texture, and stress harmonics.
 */
export class SeismicAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rumbleGain: GainNode | null = null;
  private rumbleFilter: BiquadFilterNode | null = null;
  private stressGain: GainNode | null = null;
  private stressOsc: OscillatorNode | null = null;
  private pWaveGain: GainNode | null = null;
  private pWaveFilter: BiquadFilterNode | null = null;
  private isMuted = true;
  private isStarted = false;

  public start(): void {
    if (typeof window === 'undefined') return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : 0.45;
      this.masterGain.connect(this.ctx.destination);

      // 1. S-Wave Sub-Bass Brown Noise Rumble
      const noiseBuffer = this.createBrownNoiseBuffer(this.ctx, 3);
      const rumbleSource = this.ctx.createBufferSource();
      rumbleSource.buffer = noiseBuffer;
      rumbleSource.loop = true;

      this.rumbleFilter = this.ctx.createBiquadFilter();
      this.rumbleFilter.type = 'lowpass';
      this.rumbleFilter.frequency.value = 65;
      this.rumbleFilter.Q.value = 1.8;

      this.rumbleGain = this.ctx.createGain();
      this.rumbleGain.gain.value = 0;

      rumbleSource.connect(this.rumbleFilter);
      this.rumbleFilter.connect(this.rumbleGain);
      this.rumbleGain.connect(this.masterGain);
      rumbleSource.start();

      // 2. P-Wave Bandpass Arrival Texture
      const pNoiseSource = this.ctx.createBufferSource();
      pNoiseSource.buffer = noiseBuffer;
      pNoiseSource.loop = true;

      this.pWaveFilter = this.ctx.createBiquadFilter();
      this.pWaveFilter.type = 'bandpass';
      this.pWaveFilter.frequency.value = 280;
      this.pWaveFilter.Q.value = 3.2;

      this.pWaveGain = this.ctx.createGain();
      this.pWaveGain.gain.value = 0;

      pNoiseSource.connect(this.pWaveFilter);
      this.pWaveFilter.connect(this.pWaveGain);
      this.pWaveGain.connect(this.masterGain);
      pNoiseSource.start();

      // 3. Structural Stress / Yield Resonance Drone
      this.stressOsc = this.ctx.createOscillator();
      this.stressOsc.type = 'triangle';
      this.stressOsc.frequency.value = 140;

      this.stressGain = this.ctx.createGain();
      this.stressGain.gain.value = 0;

      this.stressOsc.connect(this.stressGain);
      this.stressGain.connect(this.masterGain);
      this.stressOsc.start();

      this.isStarted = true;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (!muted && !this.isStarted) {
      this.start();
    }
    if (this.ctx && this.masterGain) {
      if (!muted && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.05);
    }
  }

  public update(accelP: number, accelS: number, maxStressNormalized: number, isRunning: boolean): void {
    if (!this.ctx || !this.isStarted || !this.rumbleGain || !this.rumbleFilter || !this.pWaveGain || !this.stressGain || !this.stressOsc) {
      return;
    }

    const now = this.ctx.currentTime;

    if (!isRunning || this.isMuted) {
      this.rumbleGain.gain.setTargetAtTime(0, now, 0.08);
      this.pWaveGain.gain.setTargetAtTime(0, now, 0.08);
      this.stressGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    // Normalize seismic accelerations (m/s^2) into comfortable audio ranges
    const pEnergy = Math.min(1, Math.abs(accelP) / 4.0);
    const sEnergy = Math.min(1, Math.abs(accelS) / 7.5);
    const stressExcess = Math.max(0, Math.min(1, (maxStressNormalized - 0.55) / 0.95));

    this.pWaveGain.gain.setTargetAtTime(pEnergy * 0.35, now, 0.04);
    this.rumbleGain.gain.setTargetAtTime(sEnergy * 0.9, now, 0.05);
    this.rumbleFilter.frequency.setTargetAtTime(52 + sEnergy * 95, now, 0.06);

    // Metallic tension pitch rises as inter-story drift pushes past yield threshold
    this.stressOsc.frequency.setTargetAtTime(115 + stressExcess * 240, now, 0.08);
    this.stressGain.gain.setTargetAtTime(stressExcess * 0.14, now, 0.07);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.rumbleGain = null;
      this.rumbleFilter = null;
      this.pWaveGain = null;
      this.pWaveFilter = null;
      this.stressGain = null;
      this.stressOsc = null;
      this.isStarted = false;
    }
  }

  private createBrownNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const bufferSize = ctx.sampleRate * durationSec;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 3.2; // boost perceived sub-bass energy
    }

    return buffer;
  }
}

export const seismicAudio = new SeismicAudioEngine();