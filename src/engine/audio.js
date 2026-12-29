// Every sound is synthesised here; nothing is loaded.

/** Creates the sound player. The context starts on the first user gesture. */
export function createAudio(getVolume) {
  let ctx = null, master = null, noise = null;

  function unlock() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.connect(ctx.destination);
      const len = ctx.sampleRate * 0.4;
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch { ctx = null; }
  }

  function env(at, peak, dur) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    g.connect(master);
    return g;
  }
  function tone(freq, at, dur, peak = 0.2, type = 'triangle', to = freq) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, at + dur);
    o.connect(env(at, peak, dur));
    o.start(at); o.stop(at + dur + 0.02);
  }
  function hiss(freq, at, dur, peak = 0.2, q = 1, type = 'bandpass') {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f); f.connect(env(at, peak, dur));
    s.start(at, Math.random() * 0.2); s.stop(at + dur + 0.02);
  }

  const S = {
    click: (t) => { hiss(2600, t, 0.03, 0.18, 2); tone(900, t, 0.03, 0.05, 'square'); },
    page: (t) => { hiss(3400, t, 0.13, 0.12, 0.6); hiss(1900, t + 0.05, 0.1, 0.08, 0.6); },
    plug: (t) => { hiss(1800, t, 0.03, 0.2, 2); hiss(3600, t + 0.055, 0.025, 0.45, 3); tone(1500, t + 0.055, 0.03, 0.12, 'square'); },
    unplug: (t) => { hiss(3200, t, 0.02, 0.3, 3); hiss(1300, t + 0.04, 0.05, 0.18, 1.5); },
    place: (t) => { tone(150, t, 0.12, 0.4, 'triangle', 80); hiss(700, t, 0.07, 0.25, 1); hiss(2600, t + 0.09, 0.03, 0.14, 3); },
    pickup: (t) => { hiss(900, t, 0.07, 0.18, 1); tone(170, t + 0.02, 0.09, 0.2, 'triangle', 250); },
    error: (t) => { tone(210, t, 0.1, 0.22, 'square'); tone(160, t + 0.11, 0.16, 0.22, 'square'); },
    pass: (t) => { tone(523, t, 0.16, 0.22); tone(784, t + 0.13, 0.32, 0.24); },
    fail: (t) => { tone(330, t, 0.18, 0.2); tone(247, t + 0.16, 0.34, 0.2); },
    cash: (t) => { tone(1320, t, 0.07, 0.14, 'sine'); tone(1760, t + 0.07, 0.2, 0.16, 'sine'); hiss(5200, t, 0.05, 0.1, 2); },
    travel: (t) => { tone(70, t, 0.9, 0.3, 'sawtooth', 130); hiss(300, t, 0.9, 0.25, 0.7, 'lowpass'); hiss(1200, t + 0.02, 0.06, 0.3, 1); },
    step: (t) => { hiss(260 + Math.random() * 90, t, 0.075, 0.16, 0.9, 'lowpass'); hiss(1500, t + 0.012, 0.03, 0.03, 1); },
  };

  return {
    unlock,
    play(name) {
      const v = getVolume();
      if (!ctx || ctx.state !== 'running' || !S[name] || !(v > 0)) return;
      master.gain.value = v * v * 0.9;
      S[name](ctx.currentTime + 0.002);
    },
    dispose() { ctx?.close().catch(() => {}); ctx = null; },
  };
}
