export type KickSoundVariant =
  | 'shot_power'
  | 'shot_low'
  | 'shot_normal'
  | 'shot_chip'
  | 'pass'
  | 'lob_pass'
  | 'header'
  | 'throw_in';

/**
 * Motor de áudio procedural via Web Audio API.
 * Gera SFX leves de futebol diferenciados por tipo de impacto sem depender de arquivos externos.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public playKick(power = 0.6, variant: KickSoundVariant = 'shot_normal'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const p = Math.max(0.1, Math.min(1, power));

    if (variant === 'throw_in') {
      // Som leve de arremesso lateral (sopro curto de mão na bola)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(78, now + 0.07);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
      return;
    }

    if (variant === 'header') {
      // Baque abafado de cabeceio (grave seco sem estalo metálico)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(98 + p * 26, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + 0.09);
      gain.gain.setValueAtTime(0.2 + p * 0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
      return;
    }

    if (variant === 'shot_chip' || variant === 'lob_pass') {
      // Toque mais seco e leve de cavadinha / lançamento por baixo da bola
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(215 + p * 85, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.085);
      gain.gain.setValueAtTime(0.14 + p * 0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
      return;
    }

    if (variant === 'pass') {
      // Toque limpo de chapa no passe
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(148 + p * 45, now);
      osc.frequency.exponentialRampToValueAtTime(50, now + 0.08);
      gain.gain.setValueAtTime(0.12 + p * 0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
      return;
    }

    // Chutes (normal, rasteiro ou bomba): corpo grave + estalo curto de couro
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = variant === 'shot_power' || variant === 'shot_low' ? 'sawtooth' : 'triangle';
    const startFreq =
      variant === 'shot_power'
        ? 145 + p * 75
        : variant === 'shot_low'
          ? 135 + p * 55
          : 125 + p * 70;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.125);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(
      variant === 'shot_power' ? 680 : variant === 'shot_low' ? 540 : 820,
      now,
    );

    const vol = Math.min(0.48, (variant === 'shot_power' ? 0.22 : 0.16) + p * 0.28);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.15);

    // Estalo curto de impacto forte em chutes potentes
    if (variant === 'shot_power' || p >= 0.72) {
      const snapSize = Math.floor(ctx.sampleRate * 0.045);
      const snapBuf = ctx.createBuffer(1, snapSize, ctx.sampleRate);
      const snapData = snapBuf.getChannelData(0);
      for (let i = 0; i < snapSize; i++) {
        snapData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (snapSize * 0.22));
      }
      const snapSrc = ctx.createBufferSource();
      snapSrc.buffer = snapBuf;
      const snapFilter = ctx.createBiquadFilter();
      snapFilter.type = 'bandpass';
      snapFilter.frequency.setValueAtTime(1150, now);
      const snapGain = ctx.createGain();
      snapGain.gain.setValueAtTime(0.16 * p, now);
      snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      snapSrc.connect(snapFilter);
      snapFilter.connect(snapGain);
      snapGain.connect(ctx.destination);
      snapSrc.start(now);
    }
  }

  public playTackle(kind: 'stand' | 'slide', won = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = kind === 'slide' ? 0.2 : 0.09;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const decay = kind === 'slide' ? 0.55 : 0.3;
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * decay));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(kind === 'slide' ? 920 : 420, now);
    filter.Q.setValueAtTime(kind === 'slide' ? 1.1 : 1.8, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(kind === 'slide' ? 0.2 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);

    if (won) {
      const thump = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(135, now);
      thump.frequency.exponentialRampToValueAtTime(44, now + 0.075);
      thumpGain.gain.setValueAtTime(0.22, now);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      thump.connect(thumpGain);
      thumpGain.connect(ctx.destination);
      thump.start(now);
      thump.stop(now + 0.09);
    }
  }

  public playBounce(intensity = 0.5): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.06);

    const vol = Math.min(0.18, 0.04 + intensity * 0.12);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playPostHit(intensity = 0.7): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = [520, 785, 1140];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);

      gain.gain.setValueAtTime(0.12 * intensity, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.44);
    }
  }

  public playSave(intensity = 0.7, kind: 'catch' | 'parry' = 'parry'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = kind === 'catch' ? 0.095 : 0.14;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(kind === 'catch' ? 340 : 620, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(
      (kind === 'catch' ? 0.22 : 0.32) * Math.max(0.4, intensity),
      now,
    );
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  public playCrowdReaction(kind: 'ooh' | 'boo' = 'ooh'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = kind === 'ooh' ? 0.55 : 0.65;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    if (kind === 'ooh') {
      filter.frequency.setValueAtTime(920, now);
      filter.frequency.exponentialRampToValueAtTime(520, now + duration);
      filter.Q.setValueAtTime(1.4, now);
    } else {
      filter.frequency.setValueAtTime(420, now);
      filter.frequency.exponentialRampToValueAtTime(280, now + duration);
      filter.Q.setValueAtTime(1.8, now);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  public playGoal(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Fanfarra curta + ruído de torcida filtrado
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.075;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.34);
    });

    // Ruído suave simulando grito da torcida
    const duration = 0.85;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const crowd = ctx.createBufferSource();
    crowd.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(850, now);
    filter.Q.setValueAtTime(0.8, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    crowd.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    crowd.start(now);
  }

  public playWhistle(kind: 'short' | 'long' | 'foul' | 'penalty' = 'short'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const bursts =
      kind === 'long'
        ? [
            { start: 0, dur: 0.14 },
            { start: 0.2, dur: 0.14 },
            { start: 0.4, dur: 0.36 },
          ]
        : kind === 'penalty'
          ? [
              { start: 0, dur: 0.12 },
              { start: 0.16, dur: 0.38 },
            ]
          : kind === 'foul'
            ? [{ start: 0, dur: 0.32 }]
            : [{ start: 0, dur: 0.22 }];

    for (const burst of bursts) {
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(2820, now + burst.start);

      // Leve vibração da bolinha do apito
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(34, now + burst.start);
      lfoGain.gain.setValueAtTime(75, now + burst.start);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.001, now + burst.start);
      gain.gain.linearRampToValueAtTime(0.11, now + burst.start + 0.02);
      gain.gain.setValueAtTime(0.1, now + burst.start + burst.dur - 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + burst.start + burst.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + burst.start);
      lfo.start(now + burst.start);
      osc.stop(now + burst.start + burst.dur + 0.02);
      lfo.stop(now + burst.start + burst.dur + 0.02);
    }
  }

  public playCallForPass(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.09);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }
}
