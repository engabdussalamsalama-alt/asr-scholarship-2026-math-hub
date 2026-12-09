export interface ProcessedNotebookImage {
  dataUrl: string;
  width: number;
  height: number;
  warnings: string[];
  blurScore: number;
  brightness: number;
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ছবিটি পড়া যায়নি।'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ছবির ফরম্যাট সঠিক নয়।'));
      img.onload = () => resolve(img);
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function computeQualityMetrics(canvas: HTMLCanvasElement): {
  blurScore: number;
  brightness: number;
  warnings: string[];
} {
  const sampleW = 240;
  const scale = sampleW / Math.max(1, canvas.width);
  const sampleH = Math.max(40, Math.round(canvas.height * scale));

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = sampleW;
  tempCanvas.height = sampleH;
  const tctx = tempCanvas.getContext('2d');
  if (!tctx) {
    return { blurScore: 100, brightness: 160, warnings: [] };
  }

  tctx.drawImage(canvas, 0, 0, sampleW, sampleH);
  const imgData = tctx.getImageData(0, 0, sampleW, sampleH).data;
  const gray = new Float32Array(sampleW * sampleH);

  let lumSum = 0;
  for (let i = 0; i < sampleW * sampleH; i++) {
    const idx = i * 4;
    const lum = 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2];
    gray[i] = lum;
    lumSum += lum;
  }
  const brightness = lumSum / Math.max(1, sampleW * sampleH);

  // Discrete Laplacian variance to estimate focus sharpness
  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  for (let y = 1; y < sampleH - 1; y++) {
    for (let x = 1; x < sampleW - 1; x++) {
      const c = y * sampleW + x;
      const lap =
        4 * gray[c] -
        gray[c - 1] -
        gray[c + 1] -
        gray[c - sampleW] -
        gray[c + sampleW];
      lapSum += lap;
      lapSqSum += lap * lap;
      count++;
    }
  }

  const mean = lapSum / Math.max(1, count);
  const variance = lapSqSum / Math.max(1, count) - mean * mean;

  const warnings: string[] = [];
  if (variance < 42) {
    warnings.push('ছবিটি কিছুটা ঝাপসা মনে হচ্ছে — লেখা স্পষ্ট না হলে ক্যামেরা স্থির রেখে আবার তোলো।');
  }
  if (brightness < 65) {
    warnings.push('ছবিটি বেশ অন্ধকার — উজ্জ্বল আলোতে ছবি তুললে পরীক্ষক ও AI ভালোভাবে পড়তে পারবে।');
  } else if (brightness > 242) {
    warnings.push('ছবিতে আলো বা ফ্ল্যাশ খুব বেশি — ফ্ল্যাশ বন্ধ করে সমান আলোতে তোলো।');
  }

  const aspect = canvas.width / Math.max(1, canvas.height);
  if (aspect > 1.45 || aspect < 0.38) {
    warnings.push('খাতার ছবিটি কাত বা চ্যাপ্টা হতে পারে — খাতার ঠিক ওপর থেকে সোজা ধরে ছবি তোলো।');
  }

  return {
    blurScore: Math.round(variance),
    brightness: Math.round(brightness),
    warnings,
  };
}

export async function processNotebookPhoto(file: File): Promise<ProcessedNotebookImage> {
  const img = await loadImageFromFile(file);
  const maxDim = 1360;
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;

  const ratio = Math.min(1, maxDim / Math.max(origW, origH));
  const targetW = Math.max(1, Math.round(origW * ratio));
  const targetH = Math.max(1, Math.round(origH * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('ক্যানভাস তৈরি করা যায়নি।');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const metrics = computeQualityMetrics(canvas);

  const qualities = [0.8, 0.72, 0.62, 0.52, 0.42];
  let dataUrl = canvas.toDataURL('image/jpeg', qualities[0]);
  for (const q of qualities) {
    dataUrl = canvas.toDataURL('image/jpeg', q);
    if (dataUrl.length <= 720000) {
      break;
    }
  }

  if (dataUrl.length > 760000) {
    // Further downscale by 0.78x to guarantee safe Firestore document size
    const downCanvas = document.createElement('canvas');
    downCanvas.width = Math.round(targetW * 0.78);
    downCanvas.height = Math.round(targetH * 0.78);
    const dctx = downCanvas.getContext('2d');
    if (dctx) {
      dctx.drawImage(canvas, 0, 0, downCanvas.width, downCanvas.height);
      dataUrl = downCanvas.toDataURL('image/jpeg', 0.65);
    }
  }

  return {
    dataUrl,
    width: targetW,
    height: targetH,
    warnings: metrics.warnings,
    blurScore: metrics.blurScore,
    brightness: metrics.brightness,
  };
}
