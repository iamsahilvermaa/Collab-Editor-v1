import { createWorker, OEM } from 'tesseract.js';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';

const MAX_PIXELS = 4_800_000;
const MAX_EDGE = 2600;

// Loaded only for a raster page with no text layer. Neither the PDF nor its page images leave the browser.
export async function openScanReader() {
  const langPath = new URL(`${import.meta.env.BASE_URL}ocr-data`, window.location.origin).href;
  let failInit;
  const failure = new Promise((_, reject) => { failInit = reject; });
  // Some worker-level init errors do not reject createWorker consistently. Surface them in the picker.
  const starting = createWorker('eng+hin', OEM.LSTM_ONLY, {
    workerPath, corePath, langPath, workerBlobURL: false,
    errorHandler: error => failInit(new Error(String(error))),
  });
  let timer;
  let worker;
  try {
    worker = await Promise.race([starting, failure, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('OCR engine initialization timed out.')), 45_000);
    })]);
  } catch (err) {
    void starting.then(lateWorker => lateWorker.terminate(), () => {});
    throw err;
  } finally { clearTimeout(timer); }
  return {
    async recognize(page) {
      const base = page.getViewport({ scale: 1 });
      const { width, height } = base;
      if (width <= 0 || height <= 0 || !Number.isFinite(width * height)) throw new Error('This scanned page has invalid dimensions.');
      const scale = Math.min(3, MAX_EDGE / Math.max(width, height), Math.sqrt(MAX_PIXELS / (width * height)));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      try {
        await page.render({ canvas, viewport, background: '#fff' }).promise;
        const { data } = await Promise.race([worker.recognize(canvas), failure]);
        return data.text.trim();
      } finally {
        canvas.width = canvas.height = 1;
      }
    },
    close: () => worker.terminate(),
  };
}
