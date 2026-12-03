/* Prebuilt VisualTone Rust Electronic & Drum Synthesis Core Loader (Multi-OS + Full WASM Fallback) */
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

function isMusl() {
  if (process.platform !== 'linux') return false;
  if (!process.report || typeof process.report.getReport !== 'function') {
    try {
      const lddPath = execSync('which ldd', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
      return fs.readFileSync(lddPath, 'utf8').includes('musl');
    } catch {
      return true;
    }
  }
  const rep = process.report.getReport();
  const header = typeof rep === 'string' ? JSON.parse(rep).header : rep.header;
  return !Boolean(header && header.glibcVersionRuntime);
}

function createWasmBinding(wasmPath) {
  const mod = new WebAssembly.Module(fs.readFileSync(wasmPath));
  const inst = new WebAssembly.Instance(mod, {});
  const ex = inst.exports;
  const BASE_HITS = [
    'kick', 'snare', 'clap', 'rim', 'hat', 'openhat',
    'tom-low', 'tom-mid', 'tom-high', 'crash', 'ride', 'shaker',
  ];
  const VOICES = [
    'epiano', 'piano', 'organ', 'bass', 'synth-bass', 'sub',
    'pluck', 'pad', 'strings', 'lead', 'bell', 'marimba',
    'acoustic-guitar', 'felt-piano', 'fm-epiano', 'clavinet', 'upright-bass',
    'supersaw', 'reese-bass', 'sweep-pad', 'arp-pluck', 'acid-bass',
  ];
  const TAILS = [
    0.65, 0.55, 0.22, 0.22, 0.22, 0.28, 0.55, 1.35, 0.95, 0.32, 1.85, 0.95,
    0.95, 0.85, 0.75, 0.32, 0.38, 0.55, 0.32, 1.45, 0.42, 0.24,
  ];
  const HITS = [
    ...BASE_HITS,
    ...BASE_HITS.map((h) => 'acoustic:' + h),
    ...BASE_HITS.map((h) => 'hand:' + h),
  ];

  return {
    backend: 'wasm',
    electronicTail: (v) => {
      const i = VOICES.indexOf(v);
      return i >= 0 ? TAILS[i] : null;
    },
    renderElectronic: (v, midi, dur, vel, bright, sr, seed) => {
      const i = VOICES.indexOf(v);
      if (i < 0) throw new Error('unknown electronic voice: ' + v);
      const len = ex.vt_render_electronic(i, midi, dur, vel, bright, sr, seed >>> 0);
      const lPtr = ex.vt_last_left_ptr();
      const rPtr = ex.vt_last_right_ptr();
      return {
        left: new Float32Array(ex.memory.buffer, lPtr, len).slice(),
        right: new Float32Array(ex.memory.buffer, rPtr, len).slice(),
      };
    },
    renderDrum: (hit, vel, sr, seed, tr, dr, vr, chokeAt) => {
      const i = HITS.indexOf(hit);
      if (i < 0) throw new Error('unknown drum hit: ' + hit);
      const len = ex.vt_render_drum(i, vel, sr, seed >>> 0, tr, dr, vr, chokeAt);
      const lPtr = ex.vt_last_left_ptr();
      const rPtr = ex.vt_last_right_ptr();
      return {
        left: new Float32Array(ex.memory.buffer, lPtr, len).slice(),
        right: new Float32Array(ex.memory.buffer, rPtr, len).slice(),
      };
    },
    runTrackStrip: (left, right, isDrums, drive, comp, width, sr) => {
      const n = left.length;
      if (!n) return;
      const lPtr = ex.vt_alloc_f32(n);
      const rPtr = ex.vt_alloc_f32(n);
      try {
        new Float32Array(ex.memory.buffer, lPtr, n).set(left);
        new Float32Array(ex.memory.buffer, rPtr, n).set(right);
        ex.vt_run_track_strip(lPtr, rPtr, n, isDrums ? 1 : 0, drive, comp, width, sr);
        left.set(new Float32Array(ex.memory.buffer, lPtr, n));
        right.set(new Float32Array(ex.memory.buffer, rPtr, n));
      } finally {
        ex.vt_free_f32(lPtr, n);
        ex.vt_free_f32(rPtr, n);
      }
    },
    runElectronicMaster: (left, right, sr) => {
      const n = left.length;
      if (!n) return;
      const lPtr = ex.vt_alloc_f32(n);
      const rPtr = ex.vt_alloc_f32(n);
      try {
        new Float32Array(ex.memory.buffer, lPtr, n).set(left);
        new Float32Array(ex.memory.buffer, rPtr, n).set(right);
        ex.vt_run_electronic_master(lPtr, rPtr, n, sr);
        left.set(new Float32Array(ex.memory.buffer, lPtr, n));
        right.set(new Float32Array(ex.memory.buffer, rPtr, n));
      } finally {
        ex.vt_free_f32(lPtr, n);
        ex.vt_free_f32(rPtr, n);
      }
    },
  };
}

function loadBinding() {
  const wasmPath = path.join(__dirname, 'vt-lite-core.wasm');
  if (process.env.VT_FORCE_WASM === '1') {
    if (!fs.existsSync(wasmPath)) {
      throw new Error(`vt-lite-core: VT_FORCE_WASM=1 set, but ${wasmPath} is missing`);
    }
    return createWasmBinding(wasmPath);
  }

  const { platform, arch } = process;
  const candidates = [];
  if (platform === 'darwin') {
    candidates.push('vt-lite-core.darwin-universal.node', `vt-lite-core.darwin-${arch}.node`);
  } else if (platform === 'win32') {
    candidates.push(`vt-lite-core.win32-${arch}-msvc.node`);
  } else if (platform === 'linux') {
    if (isMusl()) {
      candidates.push(`vt-lite-core.linux-${arch}-musl.node`, `vt-lite-core.linux-${arch}-gnu.node`);
    } else {
      candidates.push(`vt-lite-core.linux-${arch}-gnu.node`, `vt-lite-core.linux-${arch}-musl.node`);
    }
  } else {
    candidates.push(`vt-lite-core.${platform}-${arch}.node`);
  }

  let nativeErr = null;
  for (const file of candidates) {
    const full = path.join(__dirname, file);
    if (fs.existsSync(full)) {
      try {
        const mod = require(full);
        const pakPath = path.join(__dirname, 'studio.vtpak');
        let studioLoaded = false;
        if (typeof mod.loadStudioPak === 'function' && fs.existsSync(pakPath)) {
          try {
            studioLoaded = Boolean(mod.loadStudioPak(pakPath));
          } catch {
            studioLoaded = false;
          }
        }
        return Object.assign({ backend: `native:${file}`, studioLoaded }, mod);
      } catch (err) {
        nativeErr = err;
      }
    }
  }

  if (fs.existsSync(wasmPath)) {
    return createWasmBinding(wasmPath);
  }

  const detail = nativeErr ? ` (${nativeErr.message})` : '';
  throw new Error(`vt-lite-core: no compatible native .node or .wasm binary for ${platform}-${arch} in ${__dirname}${detail}`);
}

module.exports = loadBinding();
