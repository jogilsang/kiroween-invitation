// R84, R81: every synthesized effect, as the real player (app/audio.js) schedules it, stays under -1 dBFS.
// Node has no OfflineAudioContext, so the fake context records the oscillator/gain graph and this file
// renders it sample by sample (the same math a WebAudio engine does: linear ramps, naive waveforms).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createAudioController } from "../app/audio.js";
import { SFX } from "../engine/sfx.js";

const SR = 44100;
const LIMIT = Math.pow(10, -1 / 20); // -1 dBFS

function param(v = 0) {
  return { value: v, ev: [], cancelScheduledValues() {}, setValueAtTime(x, t) { this.ev.push([t, x, "set"]); }, linearRampToValueAtTime(x, t) { this.ev.push([t, x, "ramp"]); } };
}
// value of an automation timeline at time t (set = jump, ramp = linear from previous event)
function at(ev, t, dflt = 0) {
  let prev = [0, dflt];
  for (const e of ev) {
    if (t < e[0]) {
      if (e[2] === "ramp") { const k = (t - prev[0]) / (e[0] - prev[0] || 1); return prev[1] + (e[1] - prev[1]) * k; }
      return prev[1];
    }
    prev = e;
  }
  return prev[1];
}
const wave = (type, ph) => {
  const f = ph - Math.floor(ph);
  if (type === "sine") return Math.sin(2 * Math.PI * f);
  if (type === "square") return f < 0.5 ? 1 : -1;
  if (type === "sawtooth") return 2 * f - 1;
  return 4 * Math.abs(f - 0.5) - 1; // triangle
};

function fakeCtx() {
  const oscs = [];
  const ctx = {
    state: "running", currentTime: 0, destination: { id: "dest" },
    resume: async () => {},
    createGain: () => ({ gain: param(1), connect(n) { this.to = n; } }),
    createBufferSource: () => ({ connect() {}, start() {}, stop() {} }),
    createOscillator() { const o = { type: "", frequency: param(), connect(n) { this.to = n; }, start(t) { this.t0 = t; }, stop(t) { this.t1 = t; } }; oscs.push(o); return o; },
    decodeAudioData: async () => ({}),
  };
  return { ctx, oscs };
}

/** Peak of the summed output of one effect, rendered offline. */
function renderPeak(name, volume) {
  const { ctx, oscs } = fakeCtx();
  const a = createAudioController({ createContext: () => ctx, fetchBytes: async () => new Uint8Array(1), storage: null });
  return a.enable().then(() => {
    a.setVolume(volume);
    a.playSfx(name);
    assert.ok(oscs.length >= 1, name + " schedules at least one oscillator");
    const end = Math.max(...oscs.map((o) => o.t1));
    let peak = 0;
    const phase = oscs.map(() => 0);
    for (let n = 0; n < Math.ceil(end * SR); n++) {
      const t = n / SR;
      let sum = 0;
      oscs.forEach((o, i) => {
        if (t < o.t0 || t >= o.t1) return;
        phase[i] += at(o.frequency.ev, t) / SR;
        sum += wave(o.type, phase[i]) * at(o.to.gain.ev, t);
      });
      peak = Math.max(peak, Math.abs(sum));
    }
    return peak;
  });
}

test("test_every_sfx_peaks_below_minus_1_dbfs: all effects, at default and at full volume", async () => {
  for (const name of Object.keys(SFX)) {
    for (const vol of [0.5, 1]) {
      const peak = await renderPeak(name, vol);
      assert.ok(peak > 0.005, `${name}@${vol} is audible (peak ${peak.toFixed(3)})`);
      assert.ok(peak <= LIMIT, `${name}@${vol} peak ${peak.toFixed(3)} (${(20 * Math.log10(peak)).toFixed(1)} dBFS) must be <= -1 dBFS`);
    }
  }
});

test("test_peak_check_catches_a_loud_effect: the renderer would notice a too-hot gain", () => {
  // sanity of the renderer itself: a single full-scale sine is about 0 dBFS, which must fail the limit
  const ev = [[0, 1, "set"]];
  let peak = 0;
  for (let n = 0; n < SR / 100; n++) peak = Math.max(peak, Math.abs(wave("sine", (n * 440) / SR)) * at(ev, n / SR));
  assert.ok(peak > LIMIT);
});

test("test_no_sound_or_fetch_before_gesture: no effect makes a node, context or fetch until enable()", () => {
  const log = { ctx: 0, fetch: 0 };
  const { ctx, oscs } = fakeCtx();
  const a = createAudioController({ createContext: () => { log.ctx++; return ctx; }, fetchBytes: async () => { log.fetch++; return new Uint8Array(1); }, storage: null });
  for (const name of Object.keys(SFX)) a.playSfx(name);
  assert.deepEqual([log.ctx, log.fetch, oscs.length], [0, 0, 0]);
});

test("test_muted_after_disable: effects stay silent after the user turns sound off", async () => {
  const { ctx, oscs } = fakeCtx();
  const a = createAudioController({ createContext: () => ctx, fetchBytes: async () => new Uint8Array(1), storage: null });
  await a.enable();
  await a.disable();
  a.playSfx("chime");
  assert.equal(oscs.length, 0);
});

test("test_creak_plays_only_on_costume_cycle: creak is tied to the head zone, not the face", () => {
  const main = readFileSync(new URL("../app/main.js", import.meta.url), "utf8");
  assert.match(main, /if \(zone === "head"\) audio\.playSfx\("creak"\)/);
  assert.equal(main.match(/playSfx\("creak"\)/g).length, 1);
});

test("test_creak_is_silent_when_off: no oscillator before enable() or after disable()", async () => {
  const { ctx, oscs } = fakeCtx();
  const a = createAudioController({ createContext: () => ctx, fetchBytes: async () => new Uint8Array(1), storage: null });
  a.playSfx("creak");
  assert.equal(oscs.length, 0);
  await a.enable();
  a.playSfx("creak");
  assert.equal(oscs.length, SFX.creak.length);
  await a.disable();
  a.playSfx("creak");
  assert.equal(oscs.length, SFX.creak.length);
});

test("test_app_calls_the_new_effects: main.js plays open, chime and tick, and index.html has no audio element", () => {
  const main = readFileSync(new URL("../app/main.js", import.meta.url), "utf8");
  for (const n of ["open", "chime", "tick", "pop", "squish", "creak"]) assert.match(main, new RegExp(`playSfx\\("${n}"\\)`), n);
  const html = readFileSync(new URL("../app/index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /<audio|<video|<source/i);
});
