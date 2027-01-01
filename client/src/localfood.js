// Local on-device food recognition — TensorFlow.js COCO-SSD object detector.
// Runs fully in the browser (WASM/WebGL), ~27MB model cached after first load.
// Detects items on a plate -> maps to local nutrition table -> per-100g profile
// compatible with FuelPage's rateFood(). Zero API cost, works offline after first load.

const TFJS = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.17.0/dist/tf.min.js';
const COCO = 'https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js';

let loader = null, model = null;

function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('failed to load ' + src));
    document.head.appendChild(s);
  });
}

export function loadLocalFoodAI() {
  if (model) return Promise.resolve(model);
  if (loader) return loader;
  loader = (async () => {
    await loadScript(TFJS);
    await loadScript(COCO);
    model = await window.cocoSsd.load({ base: 'lite_mobilenet_v2' }); // smallest variant
    return model;
  })();
  return loader;
}

// COCO-SSD food-ish classes -> typical item nutrition (per typical unit).
// Values are standard references per 100g; `grams` = assumed typical portion.
const FOOD_DB = {
  banana:   { name: 'Banana',        grams: 118, kcal: 89,  protein: 1.1,  carbs: 22.8, fat: 0.3,  satfat: 0.1, sugar: 12.2, salt: 0.0, fiber: 2.6 },
  apple:    { name: 'Apple',         grams: 182, kcal: 52,  protein: 0.3,  carbs: 13.8, fat: 0.2,  satfat: 0.0, sugar: 10.4, salt: 0.0, fiber: 2.4 },
  orange:   { name: 'Orange',        grams: 131, kcal: 47,  protein: 0.9,  carbs: 11.8, fat: 0.1,  satfat: 0.0, sugar: 9.4,  salt: 0.0, fiber: 2.4 },
  carrot:   { name: 'Carrots',       grams: 61,  kcal: 41,  protein: 0.9,  carbs: 9.6,  fat: 0.2,  satfat: 0.0, sugar: 4.7,  salt: 0.1, fiber: 2.8 },
  broccoli: { name: 'Broccoli',      grams: 91,  kcal: 34,  protein: 2.8,  carbs: 6.6,  fat: 0.4,  satfat: 0.1, sugar: 1.7,  salt: 0.3, fiber: 2.6 },
  sandwich: { name: 'Sandwich',      grams: 200, kcal: 250, protein: 10.0, carbs: 30.0, fat: 10.0, satfat: 3.5, sugar: 3.0,  salt: 1.2, fiber: 2.0 },
  'hot dog':{ name: 'Hot dog',       grams: 60,  kcal: 290, protein: 12.0, carbs: 20.0, fat: 18.0, satfat: 6.0, sugar: 3.0,  salt: 1.5, fiber: 0.5 },
  pizza:    { name: 'Pizza',         grams: 107, kcal: 266, protein: 11.0, carbs: 33.0, fat: 10.0, satfat: 4.5, sugar: 3.8,  salt: 1.2, fiber: 2.3 },
  donut:    { name: 'Donut',         grams: 60,  kcal: 452, protein: 5.0,  carbs: 51.0, fat: 25.0, satfat: 12.0,sugar: 24.0, salt: 0.4, fiber: 1.0 },
  cake:     { name: 'Cake',          grams: 100, kcal: 350, protein: 5.0,  carbs: 55.0, fat: 15.0, satfat: 8.0, sugar: 35.0, salt: 0.4, fiber: 1.0 },
};

const MIN_SCORE = 0.35;

// Detect food items in an image/canvas -> aggregated per-100g nutrition profile.
// Returns null if nothing food-like was detected with reasonable confidence.
export async function detectPlate(img) {
  const m = await loadLocalFoodAI();
  const preds = await m.detect(img);
  const hits = preds
    .filter(p => FOOD_DB[p.class] && p.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  if (!hits.length) return null;

  // sum total nutrition across detected items, track total grams
  let grams = 0, kcal = 0, protein = 0, carbs = 0, fat = 0, satfat = 0, sugar = 0, salt = 0, fiber = 0;
  const items = hits.map(p => {
    const f = FOOD_DB[p.class];
    const k = f.grams / 100;
    grams += f.grams;
    kcal += f.kcal * k; protein += f.protein * k; carbs += f.carbs * k; fat += f.fat * k;
    satfat += f.satfat * k; sugar += f.sugar * k; salt += f.salt * k; fiber += f.fiber * k;
    return { name: f.name, score: +p.score.toFixed(2) };
  });

  const per100 = v => Math.round((v / grams) * 100 * 10) / 10;
  return {
    items,
    portion_g: Math.round(grams),
    name: items.map(i => i.name).join(' + '),
    kcal: per100(kcal), sugar: per100(sugar), salt: per100(salt), fat: per100(fat),
    satfat: per100(satfat), protein: per100(protein), fiber: per100(fiber),
    confidence: hits[0].score > 0.6 ? 'medium' : 'low',
  };
}
