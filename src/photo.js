// Shrinks a picked photo on the device to at most `max` px on its longest side and returns
// it as an embedded JPEG (data:image/jpeg;...), so the election file stays small and offline.
export async function shrinkPhoto(file, max = 240) {
  if (file.size > 25 * 1024 * 1024) throw new Error('This photo is too large (over 25 MB). Pick a smaller one.');
  let bitmap;
  try {
    // Respect the camera's rotation tag so phone photos are not sideways.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This photo could not be read. Try a JPEG or PNG photo.');
  }
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff'; // transparent PNGs get a white background instead of black
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.8);
}
