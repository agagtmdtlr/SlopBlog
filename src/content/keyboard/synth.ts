import { noteFrequency } from './keys';

/**
 * 전자 피아노 소리 (docs/content/keyboard.md "소리"). 소리 리소스 없이 Web Audio로 만든다.
 * 음 하나는 사인파 둘의 FM이다: 같은 높이의 변조파가 소리를 밝게 하다가 빨리 줄어 "땡" 하는 쇳소리가 남고(트인 금속 막대 소리),
 * 몸통 사인파는 `decaySeconds`에 걸쳐 사라진다. 떼면 `releaseSeconds`에 걸쳐 멈춘다.
 * 모든 음은 주 음량 → 리미터를 지나 나가서 여러 건반을 한꺼번에 눌러도 깨지지 않는다.
 * 브라우저는 누르기 전 소리를 막으므로 컨텍스트는 누르기·키 입력 안에서 부르는 `unlock()`이 연다.
 */

export interface SynthValues {
  readonly volume: number;
  readonly brightness: number;
  readonly decaySeconds: number;
  readonly releaseSeconds: number;
}

/** 한 음의 크기 (여러 음이 겹치니 1보다 한참 작다) */
const VOICE_GAIN = 0.22;
/** 소리가 처음 커지는 시간 (초): 너무 짧으면 딸깍 소리가 난다 */
const ATTACK_SECONDS = 0.004;
/** 변조가 줄어드는 시간은 울림 길이의 이만큼 */
const MOD_DECAY_RATIO = 0.18;

interface Voice {
  readonly carrier: OscillatorNode;
  readonly modulator: OscillatorNode;
  readonly amp: GainNode;
  readonly modGain: GainNode;
}

export class PianoSynth {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly voices = new Map<number, Voice>();
  private disposed = false;

  constructor(private readonly values: () => SynthValues) {}

  /** 누르기·키 입력 안에서 부른다: 컨텍스트를 열거나 깨운다 */
  unlock(): void {
    if (this.disposed) return;
    if (!this.context) {
      const Context = globalThis.AudioContext;
      if (!Context) return;
      const context = new Context({ latencyHint: 'interactive' });
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.2;
      limiter.connect(context.destination);
      const master = context.createGain();
      master.connect(limiter);
      this.context = context;
      this.master = master;
    }
    if (this.context.state === 'suspended') void this.context.resume();
  }

  /** 소리를 낼 수 있는지 (열렸고 멈춰 있지 않다) */
  get running(): boolean {
    return this.context?.state === 'running';
  }

  noteOn(note: number): void {
    const { context, master } = this;
    if (!context || !master) return;
    this.noteOff(note, 0.01);
    const v = this.values();
    master.gain.value = v.volume;
    const now = context.currentTime;
    const frequency = noteFrequency(note);
    // 높은 음은 짧게 운다
    const decay = v.decaySeconds * Math.min(1.4, Math.max(0.35, 261.6 / frequency) ** 0.5);

    const amp = context.createGain();
    amp.gain.setValueAtTime(0, now);
    amp.gain.linearRampToValueAtTime(VOICE_GAIN, now + ATTACK_SECONDS);
    amp.gain.setTargetAtTime(0, now + ATTACK_SECONDS, decay / 3);
    amp.connect(master);

    const carrier = context.createOscillator();
    carrier.frequency.value = frequency;
    carrier.connect(amp);

    const modulator = context.createOscillator();
    modulator.frequency.value = frequency;
    const modGain = context.createGain();
    const depth = frequency * v.brightness;
    modGain.gain.setValueAtTime(depth, now);
    modGain.gain.setTargetAtTime(depth * 0.08, now, (decay * MOD_DECAY_RATIO) / 3);
    modulator.connect(modGain);
    modGain.connect(carrier.frequency);

    carrier.start(now);
    modulator.start(now);
    // 다 사라진 뒤 저절로 멈춘다 (뗄 때는 더 일찍)
    const end = now + ATTACK_SECONDS + decay * 2.5;
    carrier.stop(end);
    modulator.stop(end);
    const voice = { carrier, modulator, amp, modGain };
    carrier.onended = () => {
      amp.disconnect();
      modGain.disconnect();
      if (this.voices.get(note) === voice) this.voices.delete(note);
    };
    this.voices.set(note, voice);
  }

  noteOff(note: number, seconds = this.values().releaseSeconds): void {
    const voice = this.voices.get(note);
    const context = this.context;
    if (!voice || !context) return;
    this.voices.delete(note);
    const now = context.currentTime;
    voice.amp.gain.cancelScheduledValues(now);
    voice.amp.gain.setValueAtTime(voice.amp.gain.value, now);
    voice.amp.gain.setTargetAtTime(0, now, Math.max(0.005, seconds / 4));
    const end = now + seconds + 0.05;
    try {
      voice.carrier.stop(end);
      voice.modulator.stop(end);
    } catch {
      /* 이미 멈췄다 */
    }
  }

  allOff(): void {
    for (const note of [...this.voices.keys()]) this.noteOff(note);
  }

  /** 지금 울리는 음 수 */
  get voiceCount(): number {
    return this.voices.size;
  }

  dispose(): void {
    this.disposed = true;
    this.voices.clear();
    void this.context?.close();
    this.context = null;
    this.master = null;
  }
}
