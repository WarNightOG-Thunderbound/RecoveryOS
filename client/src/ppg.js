"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/sources/array.ts
var array_exports = {};
__export(array_exports, {
  ArraySource: () => ArraySource
});
export { ArraySource };

// src/core/filter.ts
var Biquad = class {
  constructor(coeffs) {
    this.x1 = 0;
    this.x2 = 0;
    this.y1 = 0;
    this.y2 = 0;
    this.c = coeffs;
  }
  reset() {
    this.x1 = 0;
    this.x2 = 0;
    this.y1 = 0;
    this.y2 = 0;
  }
  process(x) {
    const { b0, b1, b2, a1, a2 } = this.c;
    const y = b0 * x + b1 * this.x1 + b2 * this.x2 - a1 * this.y1 - a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
};
function butterworthQs(order) {
  const n = Math.max(2, Math.round(order / 2) * 2);
  const qs = [];
  for (let k = 1; k <= n / 2; k++) {
    qs.push(1 / (2 * Math.sin((2 * k - 1) * Math.PI / (2 * n))));
  }
  return qs;
}
function lowpassCoeffs(sampleRate, fc, q = Math.SQRT1_2) {
  const w0 = 2 * Math.PI * fc / sampleRate;
  const cosw0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return {
    b0: (1 - cosw0) / 2 / a0,
    b1: (1 - cosw0) / a0,
    b2: (1 - cosw0) / 2 / a0,
    a1: -2 * cosw0 / a0,
    a2: (1 - alpha) / a0
  };
}
function highpassCoeffs(sampleRate, fc, q = Math.SQRT1_2) {
  const w0 = 2 * Math.PI * fc / sampleRate;
  const cosw0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return {
    b0: (1 + cosw0) / 2 / a0,
    b1: -(1 + cosw0) / a0,
    b2: (1 + cosw0) / 2 / a0,
    a1: -2 * cosw0 / a0,
    a2: (1 - alpha) / a0
  };
}
function designBandpass(sampleRate, lowHz, highHz, highpassOrder = 4, lowpassOrder = 2) {
  const nyq = sampleRate / 2;
  const lo = Math.max(1e-3, Math.min(lowHz, nyq * 0.9));
  const hi = Math.max(lo * 1.01, Math.min(highHz, nyq * 0.95));
  const sections = [];
  for (const q of butterworthQs(highpassOrder)) sections.push(highpassCoeffs(sampleRate, lo, q));
  for (const q of butterworthQs(lowpassOrder)) sections.push(lowpassCoeffs(sampleRate, hi, q));
  return { sections, sampleRate, lowHz: lo, highHz: hi, highpassOrder, lowpassOrder };
}
function runCascade(sections, values, reverse) {
  const n = values.length;
  const out = new Float64Array(n);
  const bqs = sections.map((c) => new Biquad(c));
  if (!reverse) {
    for (let i = 0; i < n; i++) {
      let v = values[i];
      for (const bq of bqs) v = bq.process(v);
      out[i] = v;
    }
  } else {
    for (let i = n - 1; i >= 0; i--) {
      let v = values[i];
      for (const bq of bqs) v = bq.process(v);
      out[i] = v;
    }
  }
  return out;
}
function filtfilt(design, values) {
  return runCascade(design.sections, runCascade(design.sections, values, false), true);
}
function filtfiltPadded(design, values, padLen) {
  const n = values.length;
  if (n < 3) return new Float64Array(n);
  const pad = Math.max(0, Math.min(n - 1, Math.floor(padLen)));
  let mean = 0;
  for (let i = 0; i < n; i++) mean += values[i];
  mean /= n;
  const ext = new Float64Array(n + 2 * pad);
  const first = values[0] - mean, last = values[n - 1] - mean;
  for (let i = 0; i < pad; i++) ext[i] = 2 * first - (values[pad - i] - mean);
  for (let i = 0; i < n; i++) ext[pad + i] = values[i] - mean;
  for (let i = 0; i < pad; i++) ext[pad + n + i] = 2 * last - (values[n - 2 - i] - mean);
  return filtfilt(design, ext).slice(pad, pad + n);
}
function noiseGain(design, lengthSamples = 4096) {
  const impulse = new Float64Array(lengthSamples);
  impulse[Math.floor(lengthSamples / 2)] = 1;
  const h = filtfilt(design, impulse);
  let e = 0;
  for (let i = 0; i < h.length; i++) e += h[i] * h[i];
  return Math.sqrt(e);
}
function resampleToGrid(times, values, gridStart, dt, count) {
  const n = times.length;
  const out = new Float64Array(count);
  if (n === 0) return out;
  if (n === 1) {
    out.fill(values[0]);
    return out;
  }
  let j = 0;
  for (let i = 0; i < count; i++) {
    const t = gridStart + i * dt;
    while (j < n - 2 && times[j + 1] < t) j++;
    const ta = times[j], tb = times[j + 1];
    const va = values[j], vb = values[j + 1];
    if (t <= ta) {
      out[i] = va;
      continue;
    }
    if (t >= tb) {
      out[i] = vb;
      continue;
    }
    const frac = (t - ta) / (tb - ta);
    out[i] = va + (vb - va) * frac;
  }
  return out;
}

// src/core/fft.ts
function radix2FFT(real, imag) {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    const half = len / 2;
    for (let i = 0; i < n; i += len) {
      let curWr = 1, curWi = 0;
      for (let k = 0; k < half; k++) {
        const uR = real[i + k], uI = imag[i + k];
        const xr = real[i + k + half], xi = imag[i + k + half];
        const vR = xr * curWr - xi * curWi;
        const vI = xr * curWi + xi * curWr;
        real[i + k] = uR + vR;
        imag[i + k] = uI + vI;
        real[i + k + half] = uR - vR;
        imag[i + k + half] = uI - vI;
        const nextWr = curWr * wr - curWi * wi;
        const nextWi = curWr * wi + curWi * wr;
        curWr = nextWr;
        curWi = nextWi;
      }
    }
  }
}
function nextPowerOfTwo(n) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}
function computeFFT(signal, fftSize = 256, sampleRate = 60) {
  const n = signal.length;
  const size = nextPowerOfTwo(Math.max(fftSize, 4 * n, 2));
  const real = new Float64Array(size);
  const imag = new Float64Array(size);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += signal[i];
  mean = n ? mean / n : 0;
  for (let i = 0; i < n; i++) {
    const w = n > 1 ? 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)) : 1;
    real[i] = (signal[i] - mean) * w;
  }
  radix2FFT(real, imag);
  const psd = new Float32Array(size / 2);
  for (let i = 0; i < size / 2; i++) psd[i] = real[i] * real[i] + imag[i] * imag[i];
  return { psd, fftSize: size, sampleRate, freqResolution: sampleRate / size };
}
function refinePeakBin(psd, k) {
  if (k <= 0 || k >= psd.length - 1) return k;
  const l = Math.log(psd[k - 1] + 1e-20), c = Math.log(psd[k] + 1e-20), r = Math.log(psd[k + 1] + 1e-20);
  const denom = l - 2 * c + r;
  if (denom >= 0) return k;
  const delta = 0.5 * (l - r) / denom;
  return k + Math.max(-0.5, Math.min(0.5, delta));
}
function localMax(psd, bin, halfWidth) {
  const lo = Math.max(0, Math.floor(bin - halfWidth));
  const hi = Math.min(psd.length - 1, Math.ceil(bin + halfWidth));
  let m = 0;
  for (let i = lo; i <= hi; i++) if (psd[i] > m) m = psd[i];
  return m;
}
function calculateSNRFromPSD(psd, freqResolution, cardiacBandLow = 0.75, cardiacBandHigh = 4, subharmonicRatio = 0.35) {
  const lowIdx = Math.max(1, Math.floor(cardiacBandLow / freqResolution));
  const highIdx = Math.min(psd.length - 1, Math.ceil(cardiacBandHigh / freqResolution));
  let signalPower = 0, totalPower = 0, maxPower = 0, peakIdx = 0;
  for (let i = 1; i < psd.length; i++) {
    totalPower += psd[i];
    if (i >= lowIdx && i <= highIdx) {
      signalPower += psd[i];
      if (psd[i] > maxPower) {
        maxPower = psd[i];
        peakIdx = i;
      }
    }
  }
  const noisePower = totalPower - signalPower;
  const epsilon = 1e-10;
  const snr_dB = 10 * Math.log10((signalPower + epsilon) / (noisePower + epsilon));
  const rawBin = refinePeakBin(psd, peakIdx);
  const rawPeakFrequency = peakIdx > 0 ? rawBin * freqResolution : 0;
  let peakFrequency = rawPeakFrequency;
  let harmonicCorrected = false;
  if (peakIdx > 0) {
    const halfBin = rawBin / 2;
    if (halfBin * freqResolution >= cardiacBandLow) {
      const hw = Math.max(1, Math.round(halfBin * 0.03));
      const lo = Math.max(1, Math.floor(halfBin - hw)), hi = Math.min(psd.length - 2, Math.ceil(halfBin + hw));
      let best = -1, bestP = 0;
      for (let i = lo; i <= hi; i++) {
        if (psd[i] >= psd[i - 1] && psd[i] >= psd[i + 1] && psd[i] > bestP) {
          bestP = psd[i];
          best = i;
        }
      }
      if (best > 0 && bestP >= subharmonicRatio * maxPower) {
        peakFrequency = refinePeakBin(psd, best) * freqResolution;
        harmonicCorrected = true;
      }
    }
  }
  let second = 0;
  if (peakIdx > 0) {
    const excl = Math.max(2, Math.round(rawBin * 0.08));
    for (let i = lowIdx + 1; i < highIdx; i++) {
      if (Math.abs(i - rawBin) <= excl) continue;
      if (Math.abs(i - rawBin * 2) <= excl || Math.abs(i - rawBin / 2) <= excl) continue;
      if (psd[i] >= psd[i - 1] && psd[i] >= psd[i + 1] && psd[i] > second) second = psd[i];
    }
  }
  const peakDominance = maxPower > 0 ? Math.min(1, second / maxPower) : 1;
  return { snr_dB, peakIdx, peakFrequency, rawPeakFrequency, harmonicCorrected, peakDominance, signalPower, noisePower, totalPower };
}

// src/core/peaks.ts
function refineVertex(signal, i, halfWidth) {
  if (halfWidth < 1) return { offset: 0, sigma: 0.5, a: 0, sxx: 0 };
  let sx2 = 0, sx4 = 0, sy = 0, sxy = 0, sx2y = 0;
  for (let k = -halfWidth; k <= halfWidth; k++) {
    const x = k, y = signal[i + k];
    const x2 = x * x;
    sx2 += x2;
    sx4 += x2 * x2;
    sy += y;
    sxy += x * y;
    sx2y += x2 * y;
  }
  const n = 2 * halfWidth + 1;
  const det = n * sx4 - sx2 * sx2;
  if (det === 0 || sx2 === 0) return { offset: 0, sigma: 0.5, a: 0, sxx: sx2 };
  const b = sxy / sx2;
  const a = (n * sx2y - sx2 * sy) / det;
  const c = (sy - a * sx2) / n;
  if (a >= 0) return { offset: 0, sigma: 0.5, a, sxx: sx2 };
  let ss = 0;
  for (let k = -halfWidth; k <= halfWidth; k++) {
    const r = signal[i + k] - (a * k * k + b * k + c);
    ss += r * r;
  }
  const dof = Math.max(1, n - 3);
  const s = Math.sqrt(ss / dof);
  const vertexX = -b / (2 * a);
  const sigma = s / (2 * Math.abs(a) * Math.sqrt(sx2));
  return {
    offset: Math.max(-halfWidth, Math.min(halfWidth, vertexX)),
    sigma: Math.min(halfWidth, sigma),
    a,
    sxx: sx2
  };
}
function detectPeaksDetailed(signal, sampleRate, minRefractorySec = 0.3, envelopeWindowSec = 2, fitHalfWidthSec = 0.3) {
  const n = signal.length;
  if (n < 3) return [];
  const envelopeWindowSamples = Math.max(1, Math.round(envelopeWindowSec * sampleRate));
  const envelope = new Float64Array(n);
  const dq = [];
  for (let i = 0; i < n; i++) {
    const v = Math.abs(signal[i]);
    while (dq.length && Math.abs(signal[dq[dq.length - 1]]) <= v) dq.pop();
    dq.push(i);
    while (dq[0] <= i - envelopeWindowSamples) dq.shift();
    envelope[i] = Math.abs(signal[dq[0]]);
  }
  const minRefractorySamples = minRefractorySec * sampleRate;
  const halfWidthTarget = Math.max(2, Math.round(fitHalfWidthSec * sampleRate));
  const peaks = [];
  let lastPeakIdx = -Infinity;
  for (let i = 1; i < n - 1; i++) {
    const threshold = 0.4 * envelope[i];
    if (signal[i] > threshold && signal[i] > signal[i - 1] && signal[i] >= signal[i + 1] && i - lastPeakIdx >= minRefractorySamples) {
      const hw = Math.min(halfWidthTarget, i, n - 1 - i);
      const fit = refineVertex(signal, i, hw);
      const refined = i + fit.offset;
      peaks.push({ idx: i, refined, timeSec: refined / sampleRate, sigmaSec: fit.sigma / sampleRate, amplitude: signal[i], curvature: fit.a, sxx: fit.sxx });
      lastPeakIdx = i;
    }
  }
  return peaks;
}
function computeIBIs(peakTimes, minIbiMs = 300, maxIbiMs = 2e3, maxJumpFraction = 0.3, peakValid) {
  const ibisMs = [];
  const details = [];
  let artifactCount = 0;
  let recent = [];
  const RESEED_RUN = 4;
  let jumpRun = [];
  let settledAtSec = null;
  for (let i = 1; i < peakTimes.length; i++) {
    const ibi = (peakTimes[i] - peakTimes[i - 1]) * 1e3;
    let valid = ibi >= minIbiMs && ibi <= maxIbiMs;
    let reason = valid ? null : "out_of_range";
    let reseeded = false;
    if (valid && peakValid && (peakValid[i] === false || peakValid[i - 1] === false)) {
      valid = false;
      reason = "morphology";
    }
    if (valid && recent.length >= 3) {
      const median = medianOf(recent.slice(-5));
      const ratio = ibi / median;
      const isMissedBeatMultiple = [2, 3].some((k) => ratio >= k * 0.8 && ratio <= k * 1.2);
      if (isMissedBeatMultiple) {
        valid = false;
        reason = "missed_beat";
      } else if (Math.abs(ibi - median) / median > maxJumpFraction) {
        valid = false;
        reason = "jump_vs_median";
      }
    }
    if (reason === "jump_vs_median") {
      jumpRun.push(ibi);
      if (jumpRun.length >= RESEED_RUN) {
        const run = jumpRun.slice(-RESEED_RUN);
        const runMedian = medianOf(run);
        if (run.every((v) => Math.abs(v - runMedian) / runMedian <= maxJumpFraction)) {
          if (ibisMs.length < 2 * RESEED_RUN) {
            settledAtSec = details[details.length - (RESEED_RUN - 1)].peakTimeSec;
            for (const d of details) {
              if (d.valid && Math.abs(d.ibiMs - runMedian) / runMedian > maxJumpFraction) {
                d.valid = false;
                d.reason = "jump_vs_median";
                artifactCount++;
                ibisMs.splice(ibisMs.indexOf(d.ibiMs), 1);
              }
            }
          }
          for (let k = details.length - (RESEED_RUN - 1); k < details.length; k++) {
            details[k].valid = true;
            details[k].reason = null;
            artifactCount--;
            ibisMs.push(details[k].ibiMs);
          }
          valid = true;
          reason = null;
          reseeded = true;
          recent = run.slice();
          jumpRun = [];
        }
      }
    } else {
      jumpRun = [];
    }
    if (valid) {
      ibisMs.push(ibi);
      if (!reseeded) recent.push(ibi);
    } else {
      artifactCount++;
    }
    details.push({ peakTimeSec: peakTimes[i], ibiMs: ibi, valid, reason });
  }
  return { ibisMs, artifactCount, totalCount: Math.max(0, peakTimes.length - 1), details, settledAtSec };
}
function medianOf(arr) {
  const sorted = Array.from(arr).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
function heartRateFromIBIs(ibisMs, windowSize = 8) {
  if (ibisMs.length === 0) return 0;
  const window = Array.from(ibisMs).slice(-windowSize);
  const medianIbi = medianOf(window);
  return medianIbi > 0 ? 6e4 / medianIbi : 0;
}
function crossCheckHeartRate(ibiHrBpm, fftHrBpm, maxDisagreeFraction = 0.25) {
  if (!ibiHrBpm && !fftHrBpm) return { heartRate: 0, source: "none", disagree: false, disagreeKind: null };
  if (!ibiHrBpm) return { heartRate: fftHrBpm, source: "fft", disagree: false, disagreeKind: null };
  if (!fftHrBpm) return { heartRate: ibiHrBpm, source: "ibi", disagree: false, disagreeKind: null };
  const ratio = ibiHrBpm / fftHrBpm;
  if (Math.abs(ratio - 1) <= maxDisagreeFraction) {
    return { heartRate: ibiHrBpm, source: "ibi", disagree: false, disagreeKind: null };
  }
  let kind = "other";
  if (ratio > 1.7 && ratio < 2.3) kind = "double";
  else if (ratio > 0.43 && ratio < 0.6) kind = "half";
  return { heartRate: fftHrBpm, source: "fft", disagree: true, disagreeKind: kind };
}
function slewLimit(prevDisplayed, target, maxDeltaPerStep = 8) {
  if (!prevDisplayed || !target) return target;
  const delta = target - prevDisplayed;
  if (Math.abs(delta) <= maxDeltaPerStep) return target;
  return prevDisplayed + Math.sign(delta) * maxDeltaPerStep;
}
function rmssd(ibisMs, windowSize = Infinity) {
  const arr = Array.from(ibisMs);
  const window = Number.isFinite(windowSize) ? arr.slice(-windowSize) : arr;
  if (window.length < 2) return 0;
  let sumSq = 0;
  for (let i = 1; i < window.length; i++) {
    const diff = window[i] - window[i - 1];
    sumSq += diff * diff;
  }
  return Math.sqrt(sumSq / (window.length - 1));
}
function templateCorrelation(signal, sampleRate, peakSamples, points = 40) {
  const n = peakSamples.length;
  const perBeat = new Array(n).fill(NaN);
  if (n < 3) return { perBeat, median: NaN };
  const beats = [];
  const beatIdx = [];
  for (let i = 0; i < n; i++) {
    const prev = i > 0 ? peakSamples[i - 1] : null;
    const next = i < n - 1 ? peakSamples[i + 1] : null;
    const ibi = prev != null && next != null ? (next - prev) / 2 : prev != null ? peakSamples[i] - prev : next != null ? next - peakSamples[i] : 0;
    if (!(ibi > 0)) continue;
    const start = peakSamples[i] - 0.3 * ibi;
    const end = peakSamples[i] + 0.5 * ibi;
    if (start < 0 || end > signal.length - 1) continue;
    const beat = new Float64Array(points);
    let mean = 0;
    for (let k = 0; k < points; k++) {
      const pos = start + (end - start) * k / (points - 1);
      const i0 = Math.floor(pos), frac = pos - i0;
      const v = signal[i0] + (signal[Math.min(signal.length - 1, i0 + 1)] - signal[i0]) * frac;
      beat[k] = v;
      mean += v;
    }
    mean /= points;
    let norm = 0;
    for (let k = 0; k < points; k++) {
      beat[k] -= mean;
      norm += beat[k] * beat[k];
    }
    norm = Math.sqrt(norm) || 1;
    for (let k = 0; k < points; k++) beat[k] /= norm;
    beats.push(beat);
    beatIdx.push(i);
  }
  if (beats.length < 3) return { perBeat, median: NaN };
  const template = new Float64Array(points);
  for (const b of beats) for (let k = 0; k < points; k++) template[k] += b[k];
  let tn = 0;
  for (let k = 0; k < points; k++) tn += template[k] * template[k];
  tn = Math.sqrt(tn) || 1;
  for (let k = 0; k < points; k++) template[k] /= tn;
  const vals = [];
  beats.forEach((b, j) => {
    let c = 0;
    for (let k = 0; k < points; k++) c += b[k] * template[k];
    perBeat[beatIdx[j]] = c;
    vals.push(c);
  });
  return { perBeat, median: medianOf(vals) };
}

// src/core/hrv.ts
function sdnn(ibisMs, windowSize = Infinity) {
  const arr = Array.from(ibisMs);
  const window = Number.isFinite(windowSize) ? arr.slice(-windowSize) : arr;
  if (window.length < 2) return 0;
  const m = window.reduce((a, b) => a + b, 0) / window.length;
  const variance = window.reduce((a, b) => a + (b - m) ** 2, 0) / (window.length - 1);
  return Math.sqrt(variance);
}

// src/core/quality.ts
var DEFAULT_QUALITY = {
  minAcDc: 2e-3,
  maxArtifactRatio: 0.2,
  minIbiCount60s: 8,
  maxClippedFraction: 0.05,
  maxMotion: 1.5,
  minTemplateSqi: 0.6
};
function evaluateQuality(p, thresholds = {}) {
  const t = { ...DEFAULT_QUALITY, ...thresholds };
  let reason = null;
  let code = null;
  if (p.state !== "MEASURING") {
    code = p.state === "NO_FINGER" ? "no_finger" : "settling";
    reason = p.state === "NO_FINGER" ? "No finger detected" : "Settling";
  } else if (typeof p.clippedFraction === "number" && p.clippedFraction > t.maxClippedFraction) {
    code = "saturated";
    reason = "Too bright, ease off the flash";
  } else if (typeof p.motion === "number" && p.motion > t.maxMotion) {
    code = "motion";
    reason = "Hold the phone still";
  } else if (p.acdc < t.minAcDc) {
    code = "weak_pulse";
    reason = "Weak pulse";
  } else if (p.artifactRatio > t.maxArtifactRatio) {
    code = "irregular";
    reason = "Irregular beats detected, hold still";
  } else if (p.ibiCount < t.minIbiCount60s) {
    code = "collecting";
    reason = `Collecting beats ${p.ibiCount}/${t.minIbiCount60s}`;
  } else if (typeof p.templateSqi === "number" && !Number.isNaN(p.templateSqi) && p.templateSqi < t.minTemplateSqi) {
    code = "morphology";
    reason = "Pulse shape unstable, hold still";
  } else if (!p.fftAgree) {
    if (p.disagreeKind === "double") {
      code = "double_count";
      reason = "Beats double-counted, adjust pressure";
    } else if (p.disagreeKind === "half") {
      code = "missed_beats";
      reason = "Beats missed, adjust pressure";
    } else {
      code = "fft_disagree";
      reason = "Irregular beats detected, hold still";
    }
  }
  return { ...p, good: reason === null, reason, code };
}

// src/core/fingerState.ts
var STATE = {
  NO_FINGER: "NO_FINGER",
  SETTLING: "SETTLING",
  MEASURING: "MEASURING"
};
var DEFAULT_PRESENCE = { minRed: 60, minRedShare: 0.5, maxGreen: 0 };
function isFingerPresent(m, opts = {}) {
  const o = { ...DEFAULT_PRESENCE, ...opts };
  const sum = m.redMean + m.greenMean + m.blueMean;
  if (sum <= 0) return false;
  const share = m.redMean / sum;
  if (m.redMean < o.minRed) return false;
  if (share < o.minRedShare) return false;
  if (o.maxGreen > 0 && m.greenMean > o.maxGreen) return false;
  return true;
}
function selectChannel(prevChannel, redRatio, greenRatio, hysteresisFactor = 1.2) {
  if (prevChannel === "green") {
    return redRatio > greenRatio * hysteresisFactor ? "red" : "green";
  }
  return greenRatio > redRatio * hysteresisFactor ? "green" : "red";
}
var DEFAULT_FINGER_STATE = {
  settleSec: 6,
  driftEnterFraction: 0.03,
  driftExitFraction: 0.06,
  driftFloorCounts: 3,
  minAcDcRatio: 2e-3,
  debounceSec: 0.3,
  bounceGraceSec: 0.5,
  presence: {}
};
var FingerStateMachine = class {
  constructor(opts = {}) {
    this.state = STATE.NO_FINGER;
    this.stateEnteredAt = 0;
    this.lastReason = null;
    this._settlingEntryTSec = null;
    this._lastLeftSettlingAt = null;
    this.dcSamples = [];
    this.debouncedPresent = false;
    this.pendingPresent = null;
    this.pendingSince = 0;
    this.acdcHistory = [];
    this.lastAcDcSeen = null;
    this.largeDriftStreak = 0;
    const merged = { ...DEFAULT_FINGER_STATE, ...opts, presence: { ...opts.presence || {} } };
    if (typeof opts.driftEnterCounts === "number") {
      merged.driftFloorCounts = opts.driftEnterCounts;
      merged.driftEnterFraction = 0;
    }
    if (typeof opts.driftExitCounts === "number") {
      merged.driftExitFraction = 0;
    }
    this.opts = merged;
    this.settleSec = merged.settleSec;
    this._legacyExitCounts = typeof opts.driftExitCounts === "number" ? opts.driftExitCounts : null;
  }
  /** Seconds already spent in the current state (settle episode aware). */
  timeInState(tSec) {
    if (this.state === STATE.SETTLING && this._settlingEntryTSec != null) {
      return Math.max(0, tSec - this._settlingEntryTSec);
    }
    return Math.max(0, tSec - this.stateEnteredAt);
  }
  _debouncedPresence(tSec, rawPresent) {
    if (rawPresent === this.debouncedPresent) {
      this.pendingPresent = null;
      return this.debouncedPresent;
    }
    if (this.pendingPresent !== rawPresent) {
      this.pendingPresent = rawPresent;
      this.pendingSince = tSec;
    } else if (tSec - this.pendingSince >= this.opts.debounceSec) {
      this.debouncedPresent = rawPresent;
      this.pendingPresent = null;
    }
    return this.debouncedPresent;
  }
  /** |mean(last 1 s) - mean(1 s ending 3 s ago)| of red DC. */
  _drift(tSec) {
    let sa = 0, na = 0, sb = 0, nb = 0;
    for (const s of this.dcSamples) {
      if (s.t >= tSec - 1 && s.t <= tSec) {
        sa += s.dc;
        na++;
      } else if (s.t >= tSec - 4 && s.t <= tSec - 3) {
        sb += s.dc;
        nb++;
      }
    }
    if (!na || !nb) return 0;
    return Math.abs(sa / na - sb / nb);
  }
  _driftEnterThreshold(dc) {
    return Math.max(this.opts.driftFloorCounts, this.opts.driftEnterFraction * dc);
  }
  _driftExitThreshold(dc) {
    if (this._legacyExitCounts != null) return this._legacyExitCounts;
    return Math.max(this.opts.driftFloorCounts * 2, this.opts.driftExitFraction * dc);
  }
  update({ tSec, redMean, greenMean, blueMean, acDcRatio = 0 }) {
    const rawPresent = isFingerPresent({ redMean, greenMean, blueMean }, this.opts.presence);
    const present = this._debouncedPresence(tSec, rawPresent);
    this.dcSamples.push({ t: tSec, dc: redMean });
    while (this.dcSamples.length && tSec - this.dcSamples[0].t > 4) this.dcSamples.shift();
    const drift = this._drift(tSec);
    if (acDcRatio !== this.lastAcDcSeen) {
      this.acdcHistory.push(acDcRatio);
      if (this.acdcHistory.length > 2) this.acdcHistory.shift();
      this.lastAcDcSeen = acDcRatio;
    }
    const acdcStreakOk = this.acdcHistory.length >= 2 && this.acdcHistory.every((v) => v >= this.opts.minAcDcRatio);
    const prevState = this.state;
    let reason = null;
    if (!present) {
      if (prevState !== STATE.NO_FINGER) reason = "finger_lifted";
      if (prevState === STATE.SETTLING) this._lastLeftSettlingAt = tSec;
      this.state = STATE.NO_FINGER;
    } else if (prevState === STATE.NO_FINGER) {
      this.state = STATE.SETTLING;
      reason = "finger_placed";
      const bounced = this._settlingEntryTSec != null && this._lastLeftSettlingAt != null && tSec - this._lastLeftSettlingAt < this.opts.bounceGraceSec;
      if (!bounced) this._settlingEntryTSec = tSec;
    } else if (prevState === STATE.SETTLING) {
      const settled = this.timeInState(tSec) >= this.opts.settleSec;
      if (settled && drift < this._driftEnterThreshold(redMean) && acdcStreakOk) {
        this.state = STATE.MEASURING;
        reason = "settled";
      }
    } else if (prevState === STATE.MEASURING) {
      if (drift >= this._driftExitThreshold(redMean)) {
        this.largeDriftStreak++;
        if (this.largeDriftStreak >= 2) {
          this.state = STATE.SETTLING;
          reason = "large_drift";
        }
      } else {
        this.largeDriftStreak = 0;
      }
    }
    const changed = this.state !== prevState;
    if (changed) {
      this.stateEnteredAt = tSec;
      this.largeDriftStreak = 0;
    }
    if (reason) this.lastReason = reason;
    if (changed && this.state === STATE.MEASURING) this._settlingEntryTSec = null;
    if (changed && this.state === STATE.SETTLING && (reason === "large_drift" || this._settlingEntryTSec == null)) {
      this._settlingEntryTSec = tSec;
    }
    if (changed && this.state === STATE.SETTLING) {
      this.dcSamples = [{ t: tSec, dc: redMean }];
      this.acdcHistory = [];
      this.lastAcDcSeen = null;
    }
    return { state: this.state, changed, reason, drift, present };
  }
};

// src/core/respiration.ts
var HARMONIC_TOLERANCE = 0.15;
var RESPIRATION_BAND_HZ = [0.067, 0.5];
var CLEAR_SHARE = 0.35;
var WEAK_SHARE = 0.2;
var RESP_FS = 4;
var respDesign = null;
function highpass(y) {
  respDesign ??= designBandpass(RESP_FS, 0.06, 0.8, 2, 2);
  return filtfiltPadded(respDesign, y, y.length - 1);
}
function dominantRate(times, values, loHz = RESPIRATION_BAND_HZ[0], hiHz = RESPIRATION_BAND_HZ[1]) {
  if (times.length < 8) return null;
  const fs = RESP_FS;
  const t0 = times[0], t1 = times[times.length - 1];
  const count = Math.floor((t1 - t0) * fs) + 1;
  if (count < 32) return null;
  const det = highpass(resampleToGrid(times, values, t0, 1 / fs, count));
  const f = computeFFT(det, 512, fs);
  const lo = Math.max(1, Math.floor(loHz / f.freqResolution)), hi = Math.min(f.psd.length - 2, Math.ceil(hiHz / f.freqResolution));
  const hw = Math.max(1, Math.round(0.02 / f.freqResolution));
  let best = -1, bestP = 0, total = 0;
  for (let i = lo; i <= hi; i++) {
    total += f.psd[i];
    if (f.psd[i] > bestP) {
      bestP = f.psd[i];
      best = i;
    }
  }
  if (best < lo + hw) return null;
  if (best < 0 || total <= 0) return null;
  let peakBand = 0;
  for (let i = Math.max(lo, best - hw); i <= Math.min(hi, best + hw); i++) peakBand += f.psd[i];
  const l = Math.log(f.psd[best - 1] + 1e-20), c = Math.log(f.psd[best] + 1e-20), r = Math.log(f.psd[best + 1] + 1e-20);
  const dnm = l - 2 * c + r;
  const delta = dnm < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (l - r) / dnm)) : 0;
  return { rateBpm: (best + delta) * f.freqResolution * 60, share: peakBand / total };
}
function estimateRespiration(beats, opts = {}) {
  const tol = opts.agreeToleranceBpm ?? 4;
  const holdTol = opts.holdToleranceBpm ?? 1.5;
  const t = beats.map((b) => b.t);
  const sources = [
    dominantRate(t, beats.map((b) => b.ibiMs)),
    dominantRate(t, beats.map((b) => b.amplitude)),
    dominantRate(t, beats.map((b) => b.baseline))
  ];
  const usable = sources.map((s) => s && s.share >= WEAK_SHARE ? s : null);
  const [fromInterval, fromAmplitude, fromBaseline] = usable.map((s) => s ? s.rateBpm : null);
  const none = (basis = null, rateBpm = null, confidence = 0) => ({ rateBpm, confidence, basis, fromInterval, fromAmplitude, fromBaseline });
  const cands = usable.filter((s) => s != null).sort((a, b) => a.rateBpm - b.rateBpm);
  const clear = cands.filter((s) => s.share >= CLEAR_SHARE);
  let best = null;
  for (let i = 0; i < cands.length; i++) {
    for (let j = cands.length - 1; j > i; j--) {
      if (cands[j].rateBpm - cands[i].rateBpm > tol) continue;
      const group = cands.slice(i, j + 1);
      if (!group.some((s) => s.share >= CLEAR_SHARE)) continue;
      if (!best || group.length > best.length || group.length === best.length && group[group.length - 1].rateBpm - group[0].rateBpm < best[best.length - 1].rateBpm - best[0].rateBpm) best = group;
    }
  }
  const prev = opts.previousRateBpm != null && Number.isFinite(opts.previousRateBpm) ? opts.previousRateBpm : null;
  const tracking = prev == null ? void 0 : cands.filter((s) => Math.abs(s.rateBpm - prev) <= holdTol).sort((a, b) => b.share - a.share)[0];
  const held = prev != null && tracking ? none("held", (prev + tracking.rateBpm) / 2, 0.4) : null;
  const isHarmonic = (rate) => held != null && prev != null && Math.abs(rate / (2 * prev) - 1) <= HARMONIC_TOLERANCE;
  if (best) {
    const spread = best[best.length - 1].rateBpm - best[0].rateBpm;
    const mean = best.reduce((a, s) => a + s.rateBpm, 0) / best.length;
    if (!isHarmonic(mean)) {
      const allClear = best.every((s) => s.share >= CLEAR_SHARE);
      const confidence = best.length === 3 && allClear ? Math.max(0.6, 1 - spread / (2 * tol)) : allClear ? 0.6 : 0.5;
      return none("agreement", mean, confidence);
    }
  }
  if (clear.length === 1 && !isHarmonic(clear[0].rateBpm)) return none("single", clear[0].rateBpm, 0.3);
  return held ?? none();
}

// src/core/helpers.ts
function getQualityStatus(snr) {
  if (snr >= 10) return "Excellent";
  if (snr >= 5) return "Good";
  if (snr >= 0) return "Fair";
  return "Poor";
}

// src/core/sqi.ts
function skewnessSqi(x) {
  const n = x.length;
  if (n < 3) return NaN;
  let m = 0;
  for (let i = 0; i < n; i++) m += x[i];
  m /= n;
  let s2 = 0, s3 = 0;
  for (let i = 0; i < n; i++) {
    const d = x[i] - m;
    s2 += d * d;
    s3 += d * d * d;
  }
  const sd = Math.sqrt(s2 / n);
  return sd > 0 ? s3 / n / (sd * sd * sd) : 0;
}
function kurtosisSqi(x) {
  const n = x.length;
  if (n < 4) return NaN;
  let m = 0;
  for (let i = 0; i < n; i++) m += x[i];
  m /= n;
  let s2 = 0, s4 = 0;
  for (let i = 0; i < n; i++) {
    const d = x[i] - m;
    const d2 = d * d;
    s2 += d2;
    s4 += d2 * d2;
  }
  const v = s2 / n;
  return v > 0 ? s4 / n / (v * v) - 3 : 0;
}
function zeroCrossingRateSqi(x, sampleRate) {
  const n = x.length;
  if (n < 2 || !(sampleRate > 0)) return NaN;
  let c = 0;
  for (let i = 1; i < n; i++) if (x[i] >= 0 !== x[i - 1] >= 0) c++;
  return c / (n / sampleRate);
}
function relativePowerSqi(psd, freqResolution, lowHz, highHz) {
  let band = 0, total = 0;
  for (let i = 1; i < psd.length; i++) {
    const f = i * freqResolution;
    total += psd[i];
    if (f >= lowHz && f <= highHz) band += psd[i];
  }
  return total > 0 ? band / total : NaN;
}
function detectorAgreementSqi(hrIbi, hrFft) {
  if (!(hrIbi > 0) || !(hrFft > 0)) return NaN;
  return Math.max(0, Math.min(1, 1 - Math.abs(hrIbi - hrFft) / hrFft));
}
var clamp01 = (v) => Number.isNaN(v) ? NaN : Math.max(0, Math.min(1, v));
function compositeSqi(p) {
  const components = {
    template: clamp01((p.templateCorrelation - 0.5) / 0.45),
    artifacts: clamp01(1 - p.artifactRatio / 0.3),
    amplitude: clamp01(p.acDcRatio / (3 * Math.max(1e-6, p.minAcDc))),
    snr: clamp01((p.snrDb + 5) / 15),
    clipping: clamp01(1 - p.clippedFraction / 0.1),
    motion: clamp01(1 - p.motion / 3),
    agreement: clamp01(p.detectorAgreement)
  };
  let logSum = 0, count = 0;
  for (const v of Object.values(components)) {
    if (Number.isNaN(v)) continue;
    logSum += Math.log(Math.max(1e-3, v));
    count++;
  }
  const score = count ? Math.exp(logSum / count) : 0;
  return { score: Math.round(score * 1e3) / 1e3, components };
}

// src/core/engine.ts
var RESPIRATION_HOLD_SEC = 30;
var DEFAULT_ENGINE_OPTIONS = {
  windowSec: 5,
  hopSec: 5,
  contextSec: 3,
  gridHz: 60,
  cardiacBandLow: 0.75,
  cardiacBandHigh: 4,
  minChannelDc: 40,
  edgeGuardSec: 1.2,
  hrSlewPerWindow: 8,
  fingerState: {},
  quality: {},
  fftSize: 256,
  templateSqi: true,
  respiration: true,
  recoverMissedBeats: true
};
var TIMING_SIGMA_CALIBRATION = 4.7;
var PpgEngine = class {
  constructor(options = {}) {
    // Raw sample store (bounded to what a window + context needs).
    this.ts = [];
    this.rs = [];
    this.gs = [];
    this.bs = [];
    this.cl = [];
    this.mo = [];
    this.firstT = null;
    this.nextWindowEnd = null;
    this.analysisResetAt = -Infinity;
    this.selectedChannel = "red";
    this.lastAcDcRatio = 0;
    this.peaks = [];
    /** Last respiration rate obtained by agreement or a single clear estimate, for short holds. */
    this.lastFirmRespiration = null;
    this.lastPeakT = -Infinity;
    this.lastReportedPeakT = -Infinity;
    this.displayedHr = 0;
    this.previousVariance = 0;
    this.design = null;
    this.designNoiseGain = 1;
    this.wfBaseline = null;
    this.wfLastT = null;
    this.lastWindowValue = null;
    /** Session-long tachogram (every candidate IBI, tagged valid/good). */
    this.tachogram = [];
    /** Per-window good/HR/HRV log for session summaries. */
    this.windows = [];
    this.opts = {
      ...DEFAULT_ENGINE_OPTIONS,
      ...options,
      fingerState: { ...options.fingerState || {} },
      quality: { ...options.quality || {} }
    };
    if (options.hopSec === void 0) this.opts.hopSec = this.opts.windowSec;
    this.quality = { ...DEFAULT_QUALITY, ...this.opts.quality };
    const fsOpts = { minAcDcRatio: this.quality.minAcDc, ...this.opts.fingerState };
    this.fingerState = new FingerStateMachine(fsOpts);
  }
  /** Effective thresholds, for the debug log. */
  get config() {
    return { engine: this.opts, quality: this.quality, fingerState: this.fingerState.opts };
  }
  get lastWindow() {
    return this.lastWindowValue;
  }
  get state() {
    return this.fingerState.state;
  }
  get channel() {
    return this.selectedChannel;
  }
  /** Drop all signal state (a new placement or a camera re-acquire). Keeps the tachogram. */
  reset() {
    this.ts = [];
    this.rs = [];
    this.gs = [];
    this.bs = [];
    this.cl = [];
    this.mo = [];
    this.firstT = null;
    this.nextWindowEnd = null;
    this.analysisResetAt = -Infinity;
    this.peaks = [];
    this.lastPeakT = -Infinity;
    this.lastReportedPeakT = -Infinity;
    this.lastFirmRespiration = null;
    this.displayedHr = 0;
    this.previousVariance = 0;
    this.wfBaseline = null;
    this.wfLastT = null;
    this.lastAcDcRatio = 0;
    this.lastWindowValue = null;
    this.fingerState = new FingerStateMachine({ minAcDcRatio: this.quality.minAcDc, ...this.opts.fingerState });
  }
  /** Reset only the analysis (peaks/filter state) - used on a SETTLING entry. */
  resetAnalysis(t) {
    this.analysisResetAt = t;
    this.peaks = [];
    this.lastPeakT = -Infinity;
    this.lastReportedPeakT = -Infinity;
    this.lastFirmRespiration = null;
    this.displayedHr = 0;
    this.previousVariance = 0;
    this.nextWindowEnd = t + this.opts.windowSec;
    this.lastAcDcRatio = 0;
  }
  push(sample) {
    const t = sample.t;
    if (this.firstT === null) {
      this.firstT = t;
      this.nextWindowEnd = t + this.opts.windowSec;
    }
    if (this.ts.length && t <= this.ts[this.ts.length - 1]) {
      return { state: this.fingerState.state, stateChanged: false, stateReason: null, present: false, waveform: 0, window: null };
    }
    this.ts.push(t);
    this.rs.push(sample.r);
    this.gs.push(sample.g);
    this.bs.push(sample.b);
    this.cl.push(sample.clipped ?? 0);
    this.mo.push(sample.motion ?? 0);
    const keepSec = this.opts.windowSec + this.opts.contextSec + this.opts.hopSec + 1;
    while (this.ts.length && t - this.ts[0] > keepSec) {
      this.ts.shift();
      this.rs.shift();
      this.gs.shift();
      this.bs.shift();
      this.cl.shift();
      this.mo.shift();
    }
    const x = 1 - sample.r / 255;
    if (this.wfBaseline === null || this.wfLastT === null) {
      this.wfBaseline = x;
    } else {
      const dt = Math.max(1e-3, Math.min(0.2, t - this.wfLastT));
      const alpha = dt / (0.5 + dt);
      this.wfBaseline += alpha * (x - this.wfBaseline);
    }
    this.wfLastT = t;
    const waveform = x - this.wfBaseline;
    const fs = this.fingerState.update({ tSec: t, redMean: sample.r, greenMean: sample.g, blueMean: sample.b, acDcRatio: this.lastAcDcRatio });
    if (fs.changed && fs.state === STATE.SETTLING) this.resetAnalysis(t);
    let window = null;
    if (this.nextWindowEnd !== null && t >= this.nextWindowEnd) {
      const end = this.nextWindowEnd;
      window = this.analyzeWindow(end, fs.state);
      this.nextWindowEnd = end + this.opts.hopSec;
      if (t - this.nextWindowEnd > this.opts.hopSec) this.nextWindowEnd = t + this.opts.hopSec;
      this.lastWindowValue = window;
    }
    return { state: fs.state, stateChanged: fs.changed, stateReason: fs.reason, present: fs.present, waveform, window };
  }
  designFor(gridHz) {
    if (!this.design || this.design.sampleRate !== gridHz) {
      this.design = designBandpass(gridHz, this.opts.cardiacBandLow * 0.8, this.opts.cardiacBandHigh * 1.15, 4, 2);
      this.designNoiseGain = noiseGain(this.design);
    }
    return this.design;
  }
  emptyWindow(end, state, sampleRate, sampleCount, gap) {
    const q = evaluateQuality({ state, acdc: 0, artifactRatio: 0, ibiCount: 0, fftAgree: true }, this.quality);
    const settleRemainingSec = state === STATE.SETTLING ? Math.max(0, this.fingerState.settleSec - this.fingerState.timeInState(end)) : 0;
    return {
      t: end,
      windowStartSec: end - this.opts.windowSec,
      fingerState: state,
      selectedChannel: this.selectedChannel,
      sampleRate,
      sampleCount,
      gridHz: this.opts.gridHz,
      redDc: 0,
      greenDc: 0,
      clippedFraction: 0,
      motion: 0,
      acDcRatio: 0,
      rawRangeRatio: 0,
      perfusionIndex: 0,
      snr_dB: 0,
      heartRate: 0,
      heartRateRaw: 0,
      heartRateFFT: 0,
      heartRateIBI: 0,
      heartRateSource: "none",
      ibiFftDisagree: false,
      harmonicCorrected: false,
      ibi: 0,
      rmssd: 0,
      sdnn: 0,
      artifactRatio: 0,
      templateSqi: NaN,
      timingUncertaintyMs: 0,
      rmssdFloorMs: 0,
      signalStability: 0,
      qualityStatus: "Initializing",
      qualityScore: 0,
      guidanceMessage: q.reason || "",
      settleRemainingSec,
      quality: q,
      peakTimesSec: [],
      ibiDetails: [],
      respiration: null,
      sqi: null,
      filtered: new Float64Array(0),
      gap
    };
  }
  analyzeWindow(end, state) {
    const o = this.opts;
    const winStart = end - o.windowSec;
    const segStart = Math.max(this.analysisResetAt, winStart - o.contextSec, this.ts.length ? this.ts[0] : -Infinity);
    let n = 0, tFirst = Infinity, tLast = -Infinity, rSum = 0, gSum = 0, cSum = 0, mMax = 0, rMin = Infinity, rMax = -Infinity;
    for (let i = 0; i < this.ts.length; i++) {
      const t = this.ts[i];
      if (t < winStart || t > end) continue;
      n++;
      if (t < tFirst) tFirst = t;
      if (t > tLast) tLast = t;
      rSum += this.rs[i];
      gSum += this.gs[i];
      cSum += this.cl[i];
      if (this.mo[i] > mMax) mMax = this.mo[i];
      if (this.rs[i] < rMin) rMin = this.rs[i];
      if (this.rs[i] > rMax) rMax = this.rs[i];
    }
    const sampleRate = n > 1 && tLast > tFirst ? (n - 1) / (tLast - tFirst) : 0;
    const expected = sampleRate > 0 ? sampleRate * o.windowSec : 0;
    if (n < 10 || expected > 0 && n < 0.4 * expected) {
      const w = this.emptyWindow(end, state, sampleRate, n, true);
      this.windows.push({ t: end, good: false, heartRate: 0, rmssd: 0, sdnn: 0 });
      return w;
    }
    const redDc = rSum / n, greenDc = gSum / n, clippedFraction = cSum / n;
    if (state !== STATE.MEASURING) {
      const amp = this.channelAmplitudes(segStart, winStart, end, redDc, greenDc);
      this.lastAcDcRatio = amp.acDcRatio;
      this.selectedChannel = amp.channel;
      const w = this.emptyWindow(end, state, sampleRate, n, false);
      w.redDc = redDc;
      w.greenDc = greenDc;
      w.clippedFraction = clippedFraction;
      w.motion = mMax;
      w.acDcRatio = amp.acDcRatio;
      w.rawRangeRatio = redDc > 0 ? (rMax - rMin) / redDc : 0;
      w.selectedChannel = amp.channel;
      w.filtered = amp.filtered;
      this.windows.push({ t: end, good: false, heartRate: 0, rmssd: 0, sdnn: 0 });
      return w;
    }
    const gridHz = o.gridHz;
    const dt = 1 / gridHz;
    const gridStart = Math.ceil(segStart * gridHz) / gridHz;
    const count = Math.max(2, Math.floor((end - gridStart) * gridHz) + 1);
    const idx0 = this.ts.findIndex((t) => t >= segStart - dt);
    const tSeg = this.ts.slice(Math.max(0, idx0));
    const redSeg = this.rs.slice(Math.max(0, idx0));
    const greenSeg = this.gs.slice(Math.max(0, idx0));
    const redGrid = resampleToGrid(tSeg, redSeg, gridStart, dt, count);
    const greenGrid = resampleToGrid(tSeg, greenSeg, gridStart, dt, count);
    const design = this.designFor(gridHz);
    const padLen = Math.min(count - 1, Math.round(2 * gridHz));
    const filterChannel = (grid) => {
      const inv = new Float64Array(count);
      for (let i = 0; i < count; i++) inv[i] = -grid[i];
      return filtfiltPadded(design, inv, padLen);
    };
    const redF = filterChannel(redGrid);
    const greenF = filterChannel(greenGrid);
    const winIdx0 = Math.max(0, Math.round((winStart - gridStart) * gridHz));
    const spread = (f) => {
      const arr = Array.from(f.subarray(winIdx0)).sort((a, b) => a - b);
      if (arr.length < 4) return 0;
      return arr[Math.floor(arr.length * 0.95)] - arr[Math.floor(arr.length * 0.05)];
    };
    const redEligible = redDc > o.minChannelDc, greenEligible = greenDc > o.minChannelDc;
    const redRatio = redEligible ? spread(redF) / redDc : 0;
    const greenRatio = greenEligible ? spread(greenF) / greenDc : 0;
    this.selectedChannel = redEligible || greenEligible ? selectChannel(this.selectedChannel, redRatio, greenRatio) : "red";
    const filtered = this.selectedChannel === "green" ? greenF : redF;
    const rawGrid = this.selectedChannel === "green" ? greenGrid : redGrid;
    const dc = this.selectedChannel === "green" ? greenDc : redDc;
    const rawWin = rawGrid.subarray(winIdx0);
    const detr = linearDetrend(rawWin);
    for (let i = 0; i < detr.length; i++) detr[i] = -detr[i];
    const fft = computeFFT(detr, o.fftSize, gridHz);
    const snr = calculateSNRFromPSD(fft.psd, fft.freqResolution, o.cardiacBandLow, o.cardiacBandHigh);
    const heartRateFFT = snr.peakFrequency * 60;
    const expectedIbiSec = heartRateFFT > 0 ? 60 / heartRateFFT : 0;
    const refractorySec = expectedIbiSec > 0 ? Math.max(0.3, Math.min(1, 0.6 * expectedIbiSec)) : 0.3;
    const fitHalfWidthSec = Math.min(0.3, 0.35 * (expectedIbiSec || 0.8));
    const detected = detectPeaksDetailed(filtered, gridHz, refractorySec, 2, fitHalfWidthSec);
    const rawNoise = Math.max(0.1, secondDifferenceNoise(this.rs, this.ts, winStart, end));
    const filteredNoise = rawNoise * this.designNoiseGain;
    const peakSamples = detected.map((p) => p.refined);
    const tc = o.templateSqi ? templateCorrelation(filtered, gridHz, peakSamples) : { perBeat: detected.map(() => NaN), median: NaN };
    const acceptUntil = end - o.edgeGuardSec;
    const acceptFrom = Math.max(this.lastPeakT + 0.25, this.analysisResetAt + 0.8);
    const newPeaks = [];
    detected.forEach((p, i) => {
      const t = gridStart + p.refined * dt;
      if (t <= acceptFrom || t > acceptUntil) return;
      const back = Math.round(Math.max(3, (expectedIbiSec || 0.8) * 0.6 * gridHz));
      let trough = p.amplitude;
      for (let k = Math.max(0, p.idx - back); k < p.idx; k++) if (filtered[k] < trough) trough = filtered[k];
      const corr = tc.perBeat[i];
      const valid = !(typeof corr === "number" && !Number.isNaN(corr) && corr < this.quality.minTemplateSqi);
      const gi = Math.min(count - 1, Math.max(0, p.idx));
      const sigmaSamples = p.curvature < 0 && p.sxx > 0 ? TIMING_SIGMA_CALIBRATION * filteredNoise / (2 * Math.abs(p.curvature) * Math.sqrt(p.sxx)) : p.sigmaSec * gridHz;
      newPeaks.push({ t, sigma: Math.min(0.1, sigmaSamples * dt), amplitude: p.amplitude - trough, baseline: rawGrid[gi], valid, sqi: typeof corr === "number" && !Number.isNaN(corr) ? corr : void 0 });
    });
    if (o.recoverMissedBeats) this.recoverMissedBeats(newPeaks, filtered, gridStart, dt, rawGrid, acceptFrom, acceptUntil);
    for (const p of newPeaks) {
      this.peaks.push(p);
      this.lastPeakT = p.t;
    }
    if (o.onDebug) o.onDebug({ windowEnd: end, segStart, gridStart, detectedSec: detected.map((p) => gridStart + p.refined * dt), acceptFrom, acceptUntil, acceptedSec: newPeaks.map((p) => p.t) });
    this.peaks = this.peaks.filter((p) => end - p.t <= 70);
    const cont = computeIBIs(this.peaks.map((p) => p.t), 300, 2e3, 0.3, this.peaks.map((p) => p.valid));
    const lowSnrAt = /* @__PURE__ */ new Map();
    const sqiAt = /* @__PURE__ */ new Map();
    for (let i = 1; i < this.peaks.length; i++) {
      lowSnrAt.set(this.peaks[i].t, !!(this.peaks[i].lowSnr || this.peaks[i - 1].lowSnr));
      const a = this.peaks[i].sqi, b = this.peaks[i - 1].sqi;
      sqiAt.set(this.peaks[i].t, typeof a === "number" && typeof b === "number" ? Math.min(a, b) : typeof a === "number" ? a : typeof b === "number" ? b : null);
    }
    const withSnr = cont.details.map((d) => ({ ...d, lowSnr: lowSnrAt.get(d.peakTimeSec) === true, sqi: sqiAt.get(d.peakTimeSec) ?? null }));
    const newDetails = withSnr.filter((d) => d.peakTimeSec > this.lastReportedPeakT);
    if (newPeaks.length) this.lastReportedPeakT = newPeaks[newPeaks.length - 1].t;
    const last60 = withSnr.filter((d) => end - d.peakTimeSec <= 60);
    const accepted60 = last60.filter((d) => d.valid).map((d) => d.ibiMs);
    const hrv60 = last60.filter((d) => d.valid && !d.lowSnr).map((d) => d.ibiMs);
    const tallied = cont.settledAtSec == null ? last60 : last60.filter((d) => d.peakTimeSec >= cont.settledAtSec);
    const artifactRatio = tallied.length ? tallied.filter((d) => !d.valid).length / tallied.length : 0;
    const winBeats = newPeaks.filter((p) => p.valid);
    const beatAmp = winBeats.length >= 2 ? medianOf(winBeats.map((p) => p.amplitude)) : spread(filtered);
    const acDcRatio = dc > 0 ? beatAmp / dc : 0;
    this.lastAcDcRatio = acDcRatio;
    const heartRateIBI = heartRateFromIBIs(cont.ibisMs.slice(-40));
    const xc = crossCheckHeartRate(heartRateIBI, heartRateFFT);
    const heartRateRaw = xc.heartRate || heartRateFFT;
    this.displayedHr = this.lastWindowValue && this.lastWindowValue.quality.good ? slewLimit(this.displayedHr, heartRateRaw, o.hrSlewPerWindow) : heartRateRaw;
    const sig = this.peaks.filter((p) => end - p.t <= 60).map((p) => p.sigma);
    const timingUncertaintyMs = sig.length ? medianOf(sig) * 1e3 : 0;
    const rmssdFloorMs = 2 * timingUncertaintyMs;
    const quality = evaluateQuality({
      state,
      acdc: acDcRatio,
      artifactRatio,
      ibiCount: accepted60.length,
      fftAgree: !xc.disagree,
      disagreeKind: xc.disagreeKind,
      clippedFraction,
      motion: mMax,
      templateSqi: tc.median
    }, this.quality);
    const rmssdMs = rmssd(hrv60);
    const sdnnMs = sdnn(hrv60);
    const ibi = cont.ibisMs.length ? Math.round(cont.ibisMs[cont.ibisMs.length - 1]) : 0;
    let respiration = null;
    if (o.respiration) {
      const validPeaks = this.peaks.filter((p) => p.valid && end - p.t <= 60);
      if (validPeaks.length >= 30 && validPeaks[validPeaks.length - 1].t - validPeaks[0].t >= 40) {
        const beats = [];
        for (let i = 1; i < validPeaks.length; i++) {
          const ibiMs = (validPeaks[i].t - validPeaks[i - 1].t) * 1e3;
          if (ibiMs < 300 || ibiMs > 2e3) continue;
          beats.push({ t: validPeaks[i].t, ibiMs, amplitude: validPeaks[i].amplitude, baseline: validPeaks[i].baseline });
        }
        const firm = this.lastFirmRespiration;
        const previousRateBpm = firm && end - firm.t <= RESPIRATION_HOLD_SEC ? firm.rateBpm : null;
        respiration = estimateRespiration(beats, { previousRateBpm });
        if (respiration.rateBpm != null && respiration.basis !== "held") this.lastFirmRespiration = { rateBpm: respiration.rateBpm, t: end };
      }
    }
    const filteredWin = filtered.subarray(winIdx0);
    let varSum = 0;
    for (let i = 0; i < filteredWin.length; i++) varSum += filteredWin[i] * filteredWin[i];
    const variance = filteredWin.length ? varSum / filteredWin.length : 0;
    const signalStability = this.stability(variance);
    const perfusionIndex = acDcRatio * 100;
    const qualityStatus = getQualityStatus(snr.snr_dB);
    const qualityScore = quality.good ? scoreFrom(acDcRatio, artifactRatio, this.quality.minAcDc) : 0;
    const ibiDetails = newDetails.map((d) => ({ ...d, good: quality.good }));
    for (const d of ibiDetails) this.tachogram.push({ t: d.peakTimeSec, ibiMs: d.ibiMs, valid: d.valid, reason: d.reason, good: quality.good, lowSnr: d.lowSnr, sqi: d.sqi });
    const agreement = detectorAgreementSqi(heartRateIBI, heartRateFFT);
    const composite = compositeSqi({
      templateCorrelation: tc.median,
      artifactRatio,
      acDcRatio,
      minAcDc: this.quality.minAcDc,
      snrDb: snr.snr_dB,
      clippedFraction,
      motion: this.mo.some((v) => v > 0) ? mMax : NaN,
      detectorAgreement: agreement
    });
    const sqi = {
      score: composite.score,
      skewness: skewnessSqi(filteredWin),
      kurtosis: kurtosisSqi(filteredWin),
      perfusion: acDcRatio * 100,
      relativePower: relativePowerSqi(fft.psd, fft.freqResolution, o.cardiacBandLow, o.cardiacBandHigh),
      snrDb: snr.snr_dB,
      zeroCrossingRate: zeroCrossingRateSqi(filteredWin, gridHz),
      templateCorrelation: tc.median,
      detectorAgreement: agreement,
      artifactRatio,
      clippedFraction,
      motion: this.mo.some((v) => v > 0) ? mMax : NaN,
      components: composite.components
    };
    const heartRate = quality.good ? Math.round(this.displayedHr) : 0;
    this.windows.push({ t: end, good: quality.good, heartRate, rmssd: quality.good ? rmssdMs : 0, sdnn: quality.good ? sdnnMs : 0 });
    return {
      t: end,
      windowStartSec: winStart,
      fingerState: state,
      selectedChannel: this.selectedChannel,
      sampleRate,
      sampleCount: n,
      gridHz,
      redDc,
      greenDc,
      clippedFraction,
      motion: mMax,
      acDcRatio,
      rawRangeRatio: redDc > 0 ? (rMax - rMin) / redDc : 0,
      perfusionIndex,
      snr_dB: snr.snr_dB,
      heartRate,
      heartRateRaw: Math.round(heartRateRaw),
      heartRateFFT: Math.round(heartRateFFT * 10) / 10,
      heartRateIBI: Math.round(heartRateIBI * 10) / 10,
      heartRateSource: xc.source,
      ibiFftDisagree: xc.disagree,
      harmonicCorrected: snr.harmonicCorrected,
      ibi,
      rmssd: quality.good ? rmssdMs : 0,
      sdnn: quality.good ? sdnnMs : 0,
      artifactRatio,
      templateSqi: tc.median,
      timingUncertaintyMs,
      rmssdFloorMs,
      signalStability,
      qualityStatus,
      qualityScore,
      guidanceMessage: quality.reason || "",
      settleRemainingSec: 0,
      quality,
      peakTimesSec: newPeaks.map((p) => p.t),
      ibiDetails,
      respiration,
      sqi,
      filtered: Float64Array.from(filteredWin),
      gap: false
    };
  }
  /**
   * Missed-beat recovery: when the interval between two candidate peaks is
   * 1.6-2.4x the recent interval, a beat whose amplitude fell under the
   * 0.4 x envelope threshold probably sits in the middle. Accept the
   * largest local maximum in the middle 30-70% of the gap if it is at least
   * 12% of the neighbouring peaks' amplitude and clearly above the local
   * noise. HeartPy's adaptive threshold recovers these; without this step a
   * signal with one weak beat in five loses whole windows to the artifact
   * ratio. Mutates `newPeaks` in place (kept sorted).
   */
  recoverMissedBeats(newPeaks, filtered, gridStart, dt, rawGrid, acceptFrom, acceptUntil) {
    const prevTail = this.peaks.slice(-6).map((p) => p.t);
    const seq = [...prevTail, ...newPeaks.map((p) => p.t)].sort((a, b) => a - b);
    const ibis = [];
    for (let i = 1; i < seq.length; i++) ibis.push(seq[i] - seq[i - 1]);
    if (ibis.length < 3) return;
    const medIbi = medianOf(ibis.filter((v) => v > 0.3 && v < 2));
    if (!(medIbi > 0.3)) return;
    const inserted = [];
    for (let i = 1; i < seq.length; i++) {
      const a = seq[i - 1], b = seq[i];
      const ratio = (b - a) / medIbi;
      if (ratio < 1.6 || ratio > 2.4) continue;
      const lo = Math.round((a + 0.3 * (b - a) - gridStart) / dt), hi = Math.round((a + 0.7 * (b - a) - gridStart) / dt);
      if (lo < 2 || hi > filtered.length - 3) continue;
      let best = -1, bestV = -Infinity;
      for (let k = lo; k <= hi; k++) {
        if (filtered[k] > filtered[k - 1] && filtered[k] >= filtered[k + 1] && filtered[k] > bestV) {
          bestV = filtered[k];
          best = k;
        }
      }
      if (best < 0) continue;
      const ia = Math.round((a - gridStart) / dt), ib = Math.round((b - gridStart) / dt);
      const neighbourAmp = Math.max(ia >= 0 && ia < filtered.length ? filtered[ia] : 0, ib >= 0 && ib < filtered.length ? filtered[ib] : 0);
      if (!(neighbourAmp > 0) || bestV < 0.12 * neighbourAmp) continue;
      let trough = bestV;
      for (let k = Math.max(0, best - Math.round(0.3 * medIbi / dt)); k < best; k++) if (filtered[k] < trough) trough = filtered[k];
      if (bestV - trough < 0.08 * neighbourAmp) continue;
      const t = gridStart + best * dt;
      if (t <= acceptFrom || t > acceptUntil) continue;
      inserted.push({ t, sigma: 0.02, amplitude: bestV - trough, baseline: rawGrid[best], valid: true, lowSnr: true });
    }
    if (!inserted.length) return;
    newPeaks.push(...inserted);
    newPeaks.sort((x, y) => x.t - y.t);
  }
  /** Channel pulsatile amplitude while not MEASURING (drives the settle gate). */
  channelAmplitudes(segStart, winStart, end, redDc, greenDc) {
    const o = this.opts;
    const gridHz = o.gridHz, dt = 1 / gridHz;
    const gridStart = Math.ceil(segStart * gridHz) / gridHz;
    const count = Math.max(2, Math.floor((end - gridStart) * gridHz) + 1);
    const idx0 = Math.max(0, this.ts.findIndex((t) => t >= segStart - dt));
    const tSeg = this.ts.slice(idx0);
    const design = this.designFor(gridHz);
    const winIdx0 = Math.max(0, Math.round((winStart - gridStart) * gridHz));
    const padLen = Math.min(count - 1, Math.round(2 * gridHz));
    const amp = (vals) => {
      const grid = resampleToGrid(tSeg, vals, gridStart, dt, count);
      const inv = new Float64Array(count);
      for (let i = 0; i < count; i++) inv[i] = -grid[i];
      const f = filtfiltPadded(design, inv, padLen);
      const arr = Array.from(f.subarray(winIdx0)).sort((a, b) => a - b);
      const sp = arr.length >= 4 ? arr[Math.floor(arr.length * 0.95)] - arr[Math.floor(arr.length * 0.05)] : 0;
      return { ratio: sp, f: f.slice(winIdx0) };
    };
    const r = amp(this.rs.slice(idx0)), g = amp(this.gs.slice(idx0));
    const redRatio = redDc > o.minChannelDc ? r.ratio / redDc : 0;
    const greenRatio = greenDc > o.minChannelDc ? g.ratio / greenDc : 0;
    const channel = redDc > o.minChannelDc || greenDc > o.minChannelDc ? selectChannel(this.selectedChannel, redRatio, greenRatio) : "red";
    const ratio = (channel === "green" ? greenRatio : redRatio) / 1.2;
    return { acDcRatio: ratio, channel, filtered: channel === "green" ? g.f : r.f };
  }
  stability(currentVariance) {
    if (this.previousVariance === 0) {
      this.previousVariance = currentVariance;
      return 1;
    }
    const ratio = Math.min(currentVariance, this.previousVariance) / (Math.max(currentVariance, this.previousVariance) + 1e-20);
    this.previousVariance = currentVariance;
    return ratio;
  }
  /** Session summary over GOOD windows only. */
  getSessionSummary() {
    const good = this.windows.filter((w) => w.good);
    const stats = (arr) => arr.length ? { min: Math.min(...arr), median: medianOf(arr), max: Math.max(...arr) } : null;
    return {
      totalWindows: this.windows.length,
      goodWindows: good.length,
      goodFraction: this.windows.length ? good.length / this.windows.length : 0,
      hr: stats(good.map((w) => w.heartRate).filter((v) => v > 0)),
      rmssd: stats(good.map((w) => w.rmssd).filter((v) => v > 0)),
      sdnn: stats(good.map((w) => w.sdnn).filter((v) => v > 0))
    };
  }
  /** Tachogram; `goodOnly` keeps beats from good windows, `hrvOnly` also drops low-SNR (recovered) intervals. */
  getTachogram(opts = {}) {
    return this.tachogram.filter((p) => (!opts.goodOnly || p.good) && (!opts.hrvOnly || !p.lowSnr));
  }
};
function secondDifferenceNoise(values, times, t0, t1) {
  const d = [];
  for (let i = 2; i < values.length; i++) {
    if (times[i] < t0 || times[i] > t1) continue;
    d.push(Math.abs(values[i] - 2 * values[i - 1] + values[i - 2]));
  }
  if (d.length < 8) return 0;
  d.sort((a, b) => a - b);
  const mad = d[Math.floor(d.length / 2)];
  return mad / 0.6745 / Math.sqrt(6);
}
function linearDetrend(y) {
  const n = y.length;
  const out = new Float64Array(n);
  if (n < 2) return out;
  let sx = 0, sy = 0, sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) {
    sx += i;
    sy += y[i];
    sxy += i * y[i];
    sxx += i * i;
  }
  const den = n * sxx - sx * sx;
  const slope = den ? (n * sxy - sx * sy) / den : 0;
  const icpt = (sy - slope * sx) / n;
  for (let i = 0; i < n; i++) out[i] = y[i] - (icpt + slope * i);
  return out;
}
function scoreFrom(acDcRatio, artifactRatio, floor) {
  const span = Math.max(1e-6, floor * 5);
  const ratioScore = Math.max(0, Math.min(100, (acDcRatio - floor) / span * 100));
  const penalty = Math.min(50, artifactRatio * 100);
  return Math.round(Math.max(0, Math.min(100, ratioScore - penalty)));
}

// src/sources/array.ts
var ArraySource = class {
  constructor(options = {}) {
    this.engine = new PpgEngine(options);
  }
  /** Push all samples; returns every completed window in order. */
  run(samples) {
    const windows = [];
    if (!samples.length) return windows;
    const t0 = samples[0].t;
    for (const s of samples) {
      const sample = { t: (s.t - t0) / 1e3, r: s.r, g: s.g, b: s.b, clipped: s.clipped, motion: s.motion };
      const r = this.engine.push(sample);
      if (r.window) windows.push(r.window);
    }
    return windows;
  }
};

/* ---------- app helpers ---------- */
// Batch estimate: feed [{t(sec), r,g,b}] -> median HR of quality-good windows.
export function ppgEngineHR(samples, opts = {}) {
  try {
    const src = new ArraySource({ windowSec: opts.windowSec || 6, hopSec: opts.hopSec || 3, fingerState: opts.fingerState });
    const wins = src.run(samples.filter(s => s.r != null && s.g != null && s.b != null)
      .map(s => ({ t: s.t * 1000, r: s.r, g: s.g, b: s.b })));
    const hrs = wins.filter(w => w.quality && w.quality.good && w.heartRate >= 30 && w.heartRate <= 220)
      .map(w => w.heartRate).sort((a, b) => a - b);
    return hrs.length ? hrs[Math.floor(hrs.length / 2)] : null;
  } catch (e) { return null; }
}

// reader+library agreement fusion — per the model's accuracy report,
// "library + reader agree" scored 93% within 5 BPM on unseen recordings.
export function fusePulse(readerBpm, libBpm) {
  if (readerBpm && libBpm) {
    if (Math.abs(readerBpm - libBpm) <= 5)
      return { bpm: Math.round((readerBpm + libBpm) / 2), fused: true };
    return { bpm: readerBpm, fused: false, disagree: true };
  }
  if (libBpm) return { bpm: libBpm, fused: false, single: 'model' };
  if (readerBpm) return { bpm: readerBpm, fused: false, single: 'reader' };
  return null;
}
