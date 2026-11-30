/**
 * Lecture d'un ticket sur l'appareil (Tesseract, WebAssembly). Rien n'est envoyé :
 * le moteur et le français sont servis par l'appli (dossier /tesseract), puis gardés hors ligne.
 */

export interface PreparedImage {
  /** Image améliorée pour la lecture (niveaux de gris, contraste). */
  canvas: HTMLCanvasElement;
  /** Aperçu JPEG (aussi envoyé à l'IA si l'utilisateur la choisit). */
  jpeg: string;
}

/** Redresse (EXIF), réduit et améliore la photo : la lecture est bien meilleure ainsi. */
export async function prepareImage(file: Blob): Promise<PreparedImage> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const maxSide = 2000;
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);

  const color = document.createElement('canvas');
  color.width = w;
  color.height = h;
  color.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const jpeg = color.toDataURL('image/jpeg', 0.85);

  // Niveaux de gris puis étirement du contraste (2 % les plus sombres → noir, 2 % les plus clairs → blanc)
  const gray = document.createElement('canvas');
  gray.width = w;
  gray.height = h;
  const g = gray.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(color, 0, 0);
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const y = Math.round(0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!);
    d[i] = y;
    hist[y]!++;
  }
  const n = w * h;
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && (acc += hist[lo]!) < n * 0.02; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]!) < n * 0.02; hi--);
  const span = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((d[i]! - lo) * 255) / span));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  g.putImageData(img, 0, 0);
  return { canvas: gray, jpeg };
}

/** URL absolue du dossier du moteur (l'appli peut être servie dans un sous-dossier). */
function enginePath(): string {
  return new URL(`${import.meta.env.BASE_URL}tesseract`, window.location.href).href;
}

/** Lit le texte d'une image. `onProgress` reçoit une valeur de 0 à 1. */
export async function readText(image: HTMLCanvasElement, onProgress?: (p: number, step: string) => void): Promise<string> {
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  const base = enginePath();
  onProgress?.(0.02, 'Préparation');
  const worker = await createWorker('fra', OEM.LSTM_ONLY, {
    workerPath: `${base}/worker.min.js`,
    corePath: base,
    langPath: base,
    gzip: true,
    // Pas de worker en « blob: » : la CSP n'autorise que les scripts de l'appli
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress?.(0.3 + m.progress * 0.7, 'Lecture du ticket');
      else if (/load|initializ/i.test(m.status)) onProgress?.(0.05 + m.progress * 0.25, 'Chargement du moteur');
    },
  });
  try {
    // Ticket = un bloc de lignes « libellé … prix » : le mode « bloc » garde les prix alignés à droite
    // (le mode « colonne » les écartait comme une seconde colonne)
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: '1' });
    const { data } = await worker.recognize(image);
    onProgress?.(1, 'Terminé');
    return data.text;
  } finally {
    await worker.terminate();
  }
}
