import QRCode from 'qrcode';
import jsQR from 'jsqr';

export async function renderQr(text, canvas) {
  await QRCode.toCanvas(canvas, text, { errorCorrectionLevel: 'M', margin: 4, scale: 6 });
}

export function decodeQr(imageData) {
  const found = jsQR(imageData.data, imageData.width, imageData.height);
  return found ? found.data : null;
}

export async function startScanner(videoEl, onText, { signal } = {}) {
  if (signal?.aborted) return () => {};
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  const stopTracks = () => stream.getTracks().forEach((t) => t.stop());
  if (signal?.aborted) {
    stopTracks();
    return () => {};
  }
  let timer = null;
  let stopped = false;
  const stop = () => {
    stopped = true;
    if (timer) clearInterval(timer);
    stopTracks();
  };
  signal?.addEventListener('abort', stop, { once: true });
  try {
    videoEl.srcObject = stream;
    await videoEl.play();
    if (stopped) return () => {};
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    timer = setInterval(() => {
      if (!videoEl.videoWidth) return;
      canvas.width = videoEl.videoWidth;
      canvas.height = videoEl.videoHeight;
      ctx.drawImage(videoEl, 0, 0);
      const text = decodeQr(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (text) onText(text);
    }, 200);
  } catch (err) {
    stop();
    throw err;
  }
  return stop;
}
