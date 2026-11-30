// Copie le moteur de lecture des tickets (Tesseract) dans public/tesseract :
// l'appli le sert elle-même (hors ligne, sans service externe, compatible avec la CSP).
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'tesseract');
mkdirSync(out, { recursive: true });
const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  // Variantes « LSTM » seulement (le moteur moderne) ; le navigateur n'en télécharge qu'une
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  // Français, modèle « best_int » : bon compromis précision / poids (≈ 700 Ko)
  ['node_modules/@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz', 'fra.traineddata.gz'],
];
for (const [from, to] of files) {
  const src = join(root, from);
  if (!existsSync(src)) throw new Error(`Fichier manquant : ${from} (npm install ?)`);
  copyFileSync(src, join(out, to));
}
console.log(`Tesseract copié dans public/tesseract (${files.length} fichiers)`);
