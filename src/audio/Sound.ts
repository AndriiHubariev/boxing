/** Synthesised sound: no audio files yet. Must be unlocked from a click. */
export class Sound {
  private ac: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private crowd: GainNode | null = null;

  unlock() {
    if (this.ac) return;
    try { this.ac = new AudioContext(); } catch { return; }
    const ac = this.ac;
    this.noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // crowd murmur bed
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 480;
    bp.Q.value = .6;
    this.crowd = ac.createGain();
    this.crowd.gain.value = .05;
    src.connect(bp).connect(this.crowd).connect(ac.destination);
    src.start();
  }

  private noise(dur: number, freq: number, type: BiquadFilterType, vol: number, q = 1) {
    const ac = this.ac;
    if (!ac || !this.noiseBuf) return null;
    const t = ac.currentTime;
    const s = ac.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(f).connect(g).connect(ac.destination);
    s.start(t, Math.random());
    s.stop(t + dur);
    return f;
  }

  thud(power: number, blocked: boolean) {
    const ac = this.ac;
    if (!ac) return;
    const t = ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(blocked ? 160 : 110, t);
    o.frequency.exponentialRampToValueAtTime(40, t + .16);
    g.gain.setValueAtTime(power * .7, t);
    g.gain.exponentialRampToValueAtTime(.001, t + .2);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + .22);
    this.noise(blocked ? .06 : .1, blocked ? 2400 : 1400, 'lowpass', power * .6);
  }

  swish(v: number) {
    const f = this.noise(.12, 2600, 'bandpass', v * .12, 1.2);
    if (f && this.ac) f.frequency.exponentialRampToValueAtTime(700, this.ac.currentTime + .12);
  }

  bell(times = 1) {
    const ac = this.ac;
    if (!ac) return;
    for (let n = 0; n < times; n++) {
      const t = ac.currentTime + n * .32;
      for (const [fr, v] of [[880, .25], [1320, .1], [2210, .06]]) {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = fr;
        g.gain.setValueAtTime(v, t);
        g.gain.exponentialRampToValueAtTime(.001, t + 1.4);
        o.connect(g).connect(ac.destination);
        o.start(t);
        o.stop(t + 1.5);
      }
    }
  }

  crowdSwell(v: number) {
    const ac = this.ac, g = this.crowd;
    if (!ac || !g) return;
    const t = ac.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(.05 + v * .25, t + .25);
    g.gain.linearRampToValueAtTime(.05, t + 2.6);
  }
}
