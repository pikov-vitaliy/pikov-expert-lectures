import { isOpaque } from '/shared/upload.js';

const LONGEST_SIDE = 640;
const SHORTEST_SIDE = 64;

/** A large photo is reduced, a tiny icon is enlarged without blur; an opaque 16×16 file is taken as it is. */
export function rasterize(bitmap) {
  if (bitmap.width === 16 && bitmap.height === 16) {
    const exact = draw(bitmap, 1);
    if (isOpaque(exact.rgba)) return exact;
  }
  const longest = Math.max(bitmap.width, bitmap.height);
  let scale = 1;
  if (longest > LONGEST_SIDE) scale = LONGEST_SIDE / longest;
  else if (longest < SHORTEST_SIDE) scale = Math.ceil(SHORTEST_SIDE / longest);
  return draw(bitmap, scale);
}

function draw(bitmap, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingEnabled = scale < 1;
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const { width, height } = canvas;
  return { rgba: context.getImageData(0, 0, width, height).data, width, height };
}
