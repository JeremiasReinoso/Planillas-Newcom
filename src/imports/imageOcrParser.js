import { createWorker } from 'tesseract.js';
import { parsearTextoOcrAPlantel } from '@/imports/tabularUtils';

function cargarElementoImagen(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen seleccionada.'));
    img.src = src;
  });
}

/**
 * Redimensiona y comprime una foto de lista en papel a un DataURL JPEG liviano
 * respetando la orientación EXIF del dispositivo.
 */
export async function procesarImagenParaLista(file, { maxDimension = 1600, quality = 0.82 } = {}) {
  let bitmap = null;
  let objectUrl = null;

  try {
    let source;
    let srcWidth;
    let srcHeight;

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        source = bitmap;
        srcWidth = bitmap.width;
        srcHeight = bitmap.height;
      } catch {
        // Fallback a HTMLImageElement si el formato no soporta createImageBitmap con opciones
      }
    }

    if (!source) {
      objectUrl = URL.createObjectURL(file);
      const img = await cargarElementoImagen(objectUrl);
      source = img;
      srcWidth = img.naturalWidth || img.width;
      srcHeight = img.naturalHeight || img.height;
    }

    const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight, 1));
    const width = Math.max(1, Math.round(srcWidth * scale));
    const height = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('El navegador no pudo inicializar el lienzo para procesar la foto.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    return {
      fileName: file.name || `foto-lista-${Date.now()}.jpg`,
      mimeType: 'image/jpeg',
      dataUrl,
      width,
      height,
    };
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * Rota un DataURL de imagen en múltiplos de 90 grados.
 */
export async function rotarImagenDataUrl(dataUrl, degrees = 90) {
  const img = await cargarElementoImagen(dataUrl);
  const normalized = ((degrees % 360) + 360) % 360;
  const swapAxes = normalized === 90 || normalized === 270;

  const canvas = document.createElement('canvas');
  canvas.width = swapAxes ? img.height : img.width;
  canvas.height = swapAxes ? img.width : img.height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl, width: img.width, height: img.height };

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((normalized * Math.PI) / 180);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);

  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.85),
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * Preprocesa la imagen en escala de grises y mejora de contraste para OCR en papel.
 */
async function prepararImagenParaOcr(dataUrl, highContrast = true) {
  if (!highContrast) return dataUrl;

  const img = await cargarElementoImagen(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;

  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;

  // Escala de grises + estiramiento de contraste moderado
  const factor = 1.35;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const stretched = Math.max(0, Math.min(255, factor * (gray - 128) + 128));
    data[i] = stretched;
    data[i + 1] = stretched;
    data[i + 2] = stretched;
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/png');
}

const OCR_STATUS_LABELS = {
  'loading tesseract core': 'Iniciando motor OCR',
  'initializing tesseract': 'Preparando reconocimiento',
  'loading language traineddata': 'Descargando idioma español',
  'initializing api': 'Configurando lector',
  'recognizing text': 'Leyendo texto de la imagen',
};

/**
 * Ejecuta OCR en español sobre una imagen/foto y extrae jugadores y cuerpo técnico.
 */
export async function ejecutarOcrImagen(dataUrl, { highContrast = true, onProgress } = {}) {
  const inputForOcr = await prepararImagenParaOcr(dataUrl, highContrast);
  let worker = null;

  try {
    worker = await createWorker('spa', 1, {
      logger: (msg) => {
        if (!onProgress) return;
        const label = OCR_STATUS_LABELS[msg?.status] || msg?.status || 'Procesando OCR';
        const pct = typeof msg?.progress === 'number' ? Math.round(msg.progress * 100) : null;
        onProgress({ label, progress: pct });
      },
    });

    await worker.setParameters({
      preserve_interword_spaces: '1',
    });

    const result = await worker.recognize(inputForOcr);
    const rawText = String(result?.data?.text ?? '').trim();
    return parsearTextoOcrAPlantel(rawText);
  } catch (err) {
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    if (offline) {
      throw new Error(
        'No se pudo ejecutar el lector OCR automático porque no hay conexión para descargar el modelo de idioma. Podés cargar los jugadores manualmente mirando la foto al lado.'
      );
    }
    throw new Error(
      err?.message ||
        'No se pudo leer el texto de la imagen con OCR. Podés rotar la foto o transcribir los datos manualmente mirando la imagen.'
    );
  } finally {
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // Ignorar errores al liberar worker
      }
    }
  }
}
