export type SoundscapePresetId = "rain" | "bowl" | "ocean";

export type SoundscapePreset = {
  id: SoundscapePresetId;
  label: string;
  subtitle: string;
};

export const SOUNDSCAPE_PRESETS: readonly SoundscapePreset[] = [
  { id: "rain", label: "细雨粉噪", subtitle: "柔和低通雨声 · 阻隔杂念" },
  { id: "bowl", label: "温润钵音", subtitle: "432Hz 泛音共振 · 静心着陆" },
  { id: "ocean", label: "海浪呼吸", subtitle: "慢速潮汐节拍 · 舒缓助眠" },
] as const;

export type SoundscapeHandle = {
  stop: () => void;
};

/**
 * Pure client-side Web Audio API ambient soundscape generator (zero external
 * audio downloads, zero network latency). Returns null safely when AudioContext
 * is unavailable (e.g. SSR or restricted headless environments).
 */
export function startSoundscape(preset: SoundscapePresetId): SoundscapeHandle | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  try {
    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 1.2);
    master.connect(ctx.destination);

    const stopNodes: Array<{ stop?: () => void; disconnect?: () => void }> = [];

    if (preset === "rain" || preset === "ocean") {
      // Pink-ish noise buffer (2 seconds looped)
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < bufferSize; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.05;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = preset === "rain" ? 1100 : 520;

      if (preset === "ocean") {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = 0.11; // ~9s gentle wave cycle
        lfoGain.gain.value = 260;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
        stopNodes.push(lfo);
      }

      source.connect(filter);
      filter.connect(master);
      source.start();
      stopNodes.push(source);
    } else {
      // Warm 432Hz harmonic singing bowl drone
      const freqs = [216, 432, 648];
      const gains = [0.22, 0.45, 0.12];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.value = freq;
        const g = ctx.createGain();
        g.gain.value = gains[idx];
        osc.connect(g);
        g.connect(master);
        osc.start();
        stopNodes.push(osc);
      });
    }

    return {
      stop: () => {
        try {
          master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15);
        } catch {
          /* ignore */
        }
        window.setTimeout(() => {
          for (const node of stopNodes) {
            try {
              node.stop?.();
            } catch {
              /* ignore */
            }
          }
          void ctx.close().catch(() => undefined);
        }, 220);
      },
    };
  } catch {
    return null;
  }
}
