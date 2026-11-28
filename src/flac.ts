/**
 * FLAC decoder, enough for sample libraries: fixed and LPC subframes, rice
 * residuals, stereo decorrelation, wasted bits. CRCs are read but not checked.
 */

class Bits {
  pos = 0;
  constructor(private readonly b: Uint8Array) {}

  read(n: number): number {
    let v = 0;
    while (n > 0) {
      const off = this.pos & 7;
      const take = Math.min(8 - off, n);
      const byte = this.b[this.pos >>> 3];
      v = v * (1 << take) + ((byte >>> (8 - off - take)) & ((1 << take) - 1));
      this.pos += take;
      n -= take;
    }
    return v;
  }

  signed(n: number): number {
    if (n === 0) return 0;
    const v = this.read(n);
    const half = 2 ** (n - 1);
    return v >= half ? v - 2 * half : v;
  }

  /** Count zero bits up to the next 1, and consume the 1. */
  unary(): number {
    let count = 0;
    for (;;) {
      const off = this.pos & 7;
      const rest = (this.b[this.pos >>> 3] << off) & 0xff;
      if (rest === 0) {
        count += 8 - off;
        this.pos += 8 - off;
        if (this.pos >>> 3 >= this.b.length) throw new Error('FLAC: unexpected end of data');
        continue;
      }
      const zeros = Math.clz32(rest) - 24;
      this.pos += zeros + 1;
      return count + zeros;
    }
  }

  align(): void {
    this.pos = (this.pos + 7) & ~7;
  }

  get byte(): number {
    return this.pos >>> 3;
  }
}

export interface DecodedFlac {
  sampleRate: number;
  channels: Float32Array[];
}

const BLOCK_SIZES = [0, 192, 576, 1152, 2304, 4608, 0, 0, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768];
const SAMPLE_RATES = [0, 88200, 176400, 192000, 8000, 16000, 22050, 24000, 32000, 44100, 48000, 96000];
const SAMPLE_SIZES = [0, 8, 12, 0, 16, 20, 24, 32];

function residual(bits: Bits, out: Int32Array | Float64Array, order: number, blockSize: number): void {
  const method = bits.read(2);
  if (method > 1) throw new Error('FLAC: reserved residual coding method');
  const paramBits = method === 0 ? 4 : 5;
  const escape = method === 0 ? 15 : 31;
  const partitionOrder = bits.read(4);
  const partitions = 1 << partitionOrder;
  let i = order;
  for (let p = 0; p < partitions; p++) {
    const count = (blockSize >> partitionOrder) - (p === 0 ? order : 0);
    const k = bits.read(paramBits);
    if (k === escape) {
      const raw = bits.read(5);
      for (let j = 0; j < count; j++) out[i++] = bits.signed(raw);
      continue;
    }
    for (let j = 0; j < count; j++) {
      const v = bits.unary() * 2 ** k + (k ? bits.read(k) : 0);
      out[i++] = v % 2 === 0 ? v / 2 : -(v + 1) / 2;
    }
  }
}

function subframe(bits: Bits, blockSize: number, bps: number): Float64Array {
  if (bits.read(1) !== 0) throw new Error('FLAC: bad subframe padding');
  const type = bits.read(6);
  let wasted = 0;
  if (bits.read(1)) wasted = bits.unary() + 1;
  const size = bps - wasted;
  const s = new Float64Array(blockSize);

  if (type === 0) {
    s.fill(bits.signed(size));
  } else if (type === 1) {
    for (let i = 0; i < blockSize; i++) s[i] = bits.signed(size);
  } else if (type >= 8 && type <= 12) {
    const order = type - 8;
    for (let i = 0; i < order; i++) s[i] = bits.signed(size);
    residual(bits, s, order, blockSize);
    for (let i = order; i < blockSize; i++) {
      switch (order) {
        case 1: s[i] += s[i - 1]; break;
        case 2: s[i] += 2 * s[i - 1] - s[i - 2]; break;
        case 3: s[i] += 3 * s[i - 1] - 3 * s[i - 2] + s[i - 3]; break;
        case 4: s[i] += 4 * s[i - 1] - 6 * s[i - 2] + 4 * s[i - 3] - s[i - 4]; break;
      }
    }
  } else if (type >= 32) {
    const order = type - 31;
    for (let i = 0; i < order; i++) s[i] = bits.signed(size);
    const precision = bits.read(4) + 1;
    if (precision === 16) throw new Error('FLAC: invalid LPC precision');
    const shift = bits.signed(5);
    const coefs = new Float64Array(order);
    for (let i = 0; i < order; i++) coefs[i] = bits.signed(precision);
    residual(bits, s, order, blockSize);
    const div = 2 ** shift;
    for (let i = order; i < blockSize; i++) {
      let sum = 0;
      for (let j = 0; j < order; j++) sum += coefs[j] * s[i - 1 - j];
      s[i] += Math.floor(sum / div);
    }
  } else {
    throw new Error(`FLAC: reserved subframe type ${type}`);
  }
  if (wasted) for (let i = 0; i < blockSize; i++) s[i] *= 2 ** wasted;
  return s;
}

export function decodeFlac(input: Uint8Array): DecodedFlac {
  if (input[0] !== 0x66 || input[1] !== 0x4c || input[2] !== 0x61 || input[3] !== 0x43) throw new Error('Not a FLAC file');
  let pos = 4;
  let sampleRate = 0;
  let channelCount = 0;
  let bitsPerSample = 0;
  let total = 0;
  for (;;) {
    const header = input[pos];
    const length = (input[pos + 1] << 16) | (input[pos + 2] << 8) | input[pos + 3];
    if ((header & 0x7f) === 0) {
      const b = pos + 4;
      sampleRate = (input[b + 10] << 12) | (input[b + 11] << 4) | (input[b + 12] >> 4);
      channelCount = ((input[b + 12] >> 1) & 7) + 1;
      bitsPerSample = (((input[b + 12] & 1) << 4) | (input[b + 13] >> 4)) + 1;
      total = (input[b + 13] & 0x0f) * 2 ** 32 + ((input[b + 14] << 24) >>> 0) + (input[b + 15] << 16) + (input[b + 16] << 8) + input[b + 17];
    }
    pos += 4 + length;
    if (header & 0x80) break;
    if (pos >= input.length) throw new Error('FLAC: metadata runs past the end');
  }

  const chunks: Float32Array[][] = Array.from({ length: channelCount }, () => []);
  let decoded = 0;
  const bits = new Bits(input);
  bits.pos = pos * 8;
  while (bits.byte + 2 < input.length && (total === 0 || decoded < total)) {
    if (bits.read(14) !== 0x3ffe) throw new Error(`FLAC: lost frame sync at byte ${bits.byte}`);
    bits.read(2);
    const bsCode = bits.read(4);
    const srCode = bits.read(4);
    const assignment = bits.read(4);
    const sizeCode = bits.read(3);
    bits.read(1);
    // UTF-8 style frame or sample number: we only need to skip it.
    const first = bits.read(8);
    let extra = 0;
    for (let mask = 0x80; first & mask && mask > 1; mask >>= 1) extra++;
    for (let i = 1; i < extra; i++) bits.read(8);
    let blockSize = BLOCK_SIZES[bsCode];
    if (bsCode === 6) blockSize = bits.read(8) + 1;
    else if (bsCode === 7) blockSize = bits.read(16) + 1;
    if (srCode === 12) bits.read(8);
    else if (srCode === 13 || srCode === 14) bits.read(16);
    else if (!sampleRate && SAMPLE_RATES[srCode]) sampleRate = SAMPLE_RATES[srCode];
    bits.read(8); // CRC-8
    const bps = sizeCode === 0 ? bitsPerSample : SAMPLE_SIZES[sizeCode];
    if (!bps) throw new Error('FLAC: reserved sample size');

    const chans = assignment < 8 ? assignment + 1 : 2;
    const subs: Float64Array[] = [];
    for (let c = 0; c < chans; c++) {
      const side = (assignment === 8 && c === 1) || (assignment === 9 && c === 0) || (assignment === 10 && c === 1);
      subs.push(subframe(bits, blockSize, bps + (side ? 1 : 0)));
    }
    if (assignment === 8) {
      for (let i = 0; i < blockSize; i++) subs[1][i] = subs[0][i] - subs[1][i];
    } else if (assignment === 9) {
      for (let i = 0; i < blockSize; i++) subs[0][i] += subs[1][i];
    } else if (assignment === 10) {
      for (let i = 0; i < blockSize; i++) {
        const side = subs[1][i];
        const mid = subs[0][i] * 2 + (Math.abs(side) % 2);
        subs[0][i] = (mid + side) / 2;
        subs[1][i] = (mid - side) / 2;
      }
    }
    bits.align();
    bits.read(16); // CRC-16

    const scale = 1 / 2 ** (bps - 1);
    const take = total ? Math.min(blockSize, total - decoded) : blockSize;
    for (let c = 0; c < chans && c < channelCount; c++) {
      const out = new Float32Array(take);
      for (let i = 0; i < take; i++) out[i] = subs[c][i] * scale;
      chunks[c].push(out);
    }
    decoded += take;
  }

  const channels = chunks.map((parts) => {
    const out = new Float32Array(decoded);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  });
  return { sampleRate, channels };
}
