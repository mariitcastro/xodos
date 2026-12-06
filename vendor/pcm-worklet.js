// Recebe o som do programa escolhido (PCM 48 kHz, estéreo, 16 bits) vindo do app do Windows e toca na transmissão.
// Mantém pouco atraso: se acumular demais, pula para perto do agora.
const CAP = 48000;
class XodosPcm extends AudioWorkletProcessor {
  constructor() {
    super();
    this.L = new Float32Array(CAP); this.R = new Float32Array(CAP);
    this.w = 0; this.r = 0; this.n = 0; this.playing = false;
    this.port.onmessage = e => {
      const s = new Int16Array(e.data), frames = s.length >> 1;
      for (let i = 0; i < frames; i++) {
        if (this.n >= CAP) { this.r = (this.r + 1) % CAP; this.n--; }
        this.L[this.w] = s[2 * i] / 32768; this.R[this.w] = s[2 * i + 1] / 32768;
        this.w = (this.w + 1) % CAP; this.n++;
      }
    };
  }
  process(_inputs, outputs) {
    const out = outputs[0], l = out[0], r = out[1] || out[0], N = l.length;
    if (this.n > 7200) { const skip = this.n - 2400; this.r = (this.r + skip) % CAP; this.n -= skip; } // mais de 150 ms: volta para 50 ms
    if (!this.playing && this.n < 1440) return true; // junta 30 ms antes de começar, para não picotar
    this.playing = true;
    for (let i = 0; i < N; i++) {
      if (this.n > 0) { l[i] = this.L[this.r]; r[i] = this.R[this.r]; this.r = (this.r + 1) % CAP; this.n--; }
      else { l[i] = 0; r[i] = 0; this.playing = false; }
    }
    return true;
  }
}
registerProcessor('xodos-pcm', XodosPcm);
