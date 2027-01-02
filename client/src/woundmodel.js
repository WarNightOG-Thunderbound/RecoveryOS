// Wound infection-risk classifier — EfficientNet-B0 ONNX (SurgWound-trained).
// Runs fully on-device via onnxruntime-web (~16MB, lazy-loaded only when used).
// Input: 224x224 RGB, ImageNet-normalized. Output: logits[2] -> P(infection risk).
// Classes from training: low vs (medium|high) wound healing risk.

const ORT_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.2/dist/ort.min.js';
const ORT_WASM = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.2/dist/';
const MODEL_URL = 'models/wound_v3.onnx'; // served relative to /app/

let sessionP = null;

function loadORT() {
  if (window.ort) return Promise.resolve(window.ort);
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = ORT_CDN; s.onload = res; s.onerror = () => rej(new Error('onnxruntime failed to load'));
    document.head.appendChild(s);
  });
}

export async function loadWoundModel() {
  if (sessionP) return sessionP;
  sessionP = (async () => {
    const ort = await loadORT();
    ort.env.wasm.wasmPaths = ORT_WASM;
    ort.env.wasm.numThreads = Math.min(4, navigator.hardwareConcurrency || 2);
    return ort.InferenceSession.create(MODEL_URL);
  })();
  sessionP.catch(() => { sessionP = null; });
  return sessionP;
}

// image/canvas -> { risk: 0..1, band: 'low'|'medium'|'high', note }
export async function classifyWound(img) {
  const session = await loadWoundModel();
  const ort = window.ort;
  // preprocess: center-crop square -> 224x224 -> CHW float32, ImageNet norm
  const size = 224;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const w = img.width || img.videoWidth, h = img.height || img.videoHeight;
  const side = Math.min(w, h);
  ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
  const d = ctx.getImageData(0, 0, size, size).data;
  const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
  const plane = size * size;
  const tensor = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    tensor[i] = (d[i * 4] / 255 - mean[0]) / std[0];
    tensor[plane + i] = (d[i * 4 + 1] / 255 - mean[1]) / std[1];
    tensor[2 * plane + i] = (d[i * 4 + 2] / 255 - mean[2]) / std[2];
  }
  const feeds = { image: new ort.Tensor('float32', tensor, [1, 3, size, size]) };
  const out = await session.run(feeds);
  const logits = out.logits?.data || Object.values(out)[0].data;
  // softmax over 2 classes; class 1 = infection-risk band (medium|high merged at training)
  const mx = Math.max(logits[0], logits[1]);
  const e0 = Math.exp(logits[0] - mx), e1 = Math.exp(logits[1] - mx);
  const p = e1 / (e0 + e1);
  const band = p < 0.35 ? 'low' : p < 0.7 ? 'medium' : 'high';
  return { risk: +p.toFixed(3), band, note: band === 'low' ? 'Model reads this as low infection risk' : band === 'medium' ? 'Model reads some infection-risk features' : 'Model flags high infection-risk features' };
}
