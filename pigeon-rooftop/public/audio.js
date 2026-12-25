// 全部声音由 WebAudio 合成，没有外部素材。
let ctx, noiseBuf;

export function unlock() {
  ctx ??= new AudioContext();
  ctx.resume();
  if (noiseBuf) return;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

/** 按声源相对镜头的位置算音量与左右声道。 */
function out(vol, at, cam) {
  const g = ctx.createGain(), p = ctx.createStereoPanner();
  if (at) {
    const dx = at.x - cam.x, dz = at.z - cam.z, d = Math.hypot(dx, at.y - cam.y, dz);
    vol /= 1 + d * 0.06;
    p.pan.value = Math.max(-0.9, Math.min(0.9, (dx * Math.cos(cam.yaw) - dz * Math.sin(cam.yaw)) / (d + 2)));
  }
  g.gain.value = vol;
  g.connect(p).connect(ctx.destination);
  return g;
}

function burst(dest, freq, len, type = "lowpass", when = 0) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime + when;
  s.buffer = noiseBuf;
  f.type = type;
  f.frequency.value = freq;
  g.gain.setValueAtTime(1, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  s.connect(f).connect(g).connect(dest);
  s.start(t, Math.random() * 0.5, len);
}

function tone(dest, from, to, len, type = "sine", when = 0) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + when;
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(1, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + len);
}

export function play(name, at, cam) {
  if (!ctx || ctx.state !== "running") return;
  if (name === "shot") { const o = out(0.9, at, cam); burst(o, 2600, 0.3); tone(o, 170, 40, 0.18, "square"); }
  if (name === "coo") { const o = out(0.07, at, cam); tone(o, 330, 400, 0.18); tone(o, 420, 300, 0.4, "sine", 0.2); }
  if (name === "wings") { const o = out(0.35, at, cam); for (let i = 0; i < 9; i++) burst(o, 900, 0.07, "bandpass", i * 0.085); }
  if (name === "hit") tone(out(0.18), 900, 1300, 0.09, "square");
  if (name === "hurt") tone(out(0.4), 240, 70, 0.25, "sawtooth");
  if (name === "click") burst(out(0.3), 3500, 0.04, "highpass");
  if (name === "win") [523, 659, 784, 1046].forEach((f, i) => tone(out(0.14), f, f, 0.3, "triangle", i * 0.13));
}
