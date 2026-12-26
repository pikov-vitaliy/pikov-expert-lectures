import { IMAGE_SIZE as GRID, normalizePixels } from './image.js';

/**
 * Turns a picture from a file into "ink": a grid where the background is 0 and the digit is close to 1.
 * It has to cope with what people really bring: a phone photo with a shadow across the sheet, a sheet
 * on a dark table, a small digit on a large page, white chalk, a transparent PNG. No canvas here.
 */
const LUMA = [0.2126, 0.7152, 0.0722];
const LEAST_CONTRAST = 0.08;
const LONGEST = 12;
/** Share of the picture. A smaller piece beside a table is a speck. */
const SMALLEST_DIGIT = 0.0002;

/** Brightness from 0 to 1. Transparent areas get the background that the visible part contrasts with. */
export function toGray(rgba, count) {
  if (!rgba || rgba.length !== count * 4) throw new RangeError('RGBA length must match the picture size');
  const gray = new Float32Array(count);
  let visible = 0;
  let light = 0;
  for (let index = 0; index < count; index += 1) {
    const at = index * 4;
    gray[index] = (rgba[at] * LUMA[0] + rgba[at + 1] * LUMA[1] + rgba[at + 2] * LUMA[2]) / 255;
    visible += rgba[at + 3] / 255;
    light += gray[index] * rgba[at + 3] / 255;
  }
  if (visible === count) return gray;
  const backdrop = visible > 0 && light / visible > 0.5 ? 0 : 1;
  for (let index = 0; index < count; index += 1) {
    const alpha = rgba[index * 4 + 3] / 255;
    gray[index] = gray[index] * alpha + backdrop * (1 - alpha);
  }
  return gray;
}

export function isOpaque(rgba) {
  for (let at = 3; at < rgba.length; at += 4) if (rgba[at] !== 255) return false;
  return true;
}

/** The value below which the given share of the numbers lies. */
function quantile(values, share) {
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.round(share * (sorted.length - 1))];
}

/** How much neighbouring points differ for no reason: the grain of the camera. */
function grain(gray, width) {
  const steps = [];
  for (let index = 1; index < gray.length; index += 1) {
    if (index % width) steps.push(Math.abs(gray[index] - gray[index - 1]));
  }
  return steps.length ? quantile(steps, 0.5) : 0;
}

function framePoints(gray, width, height) {
  const band = Math.max(1, Math.round(Math.min(width, height) * 0.04));
  const points = [];
  for (let y = 0; y < height; y += 1) {
    const edgeRow = y < band || y >= height - band;
    for (let x = 0; x < width; x += 1) {
      if (edgeRow || x < band || x >= width - band) points.push([x / width - 0.5, y / height - 0.5, gray[y * width + x]]);
    }
  }
  return points;
}

/** The sheet of paper as a tilted plane, because the light usually falls from one side. */
function background(gray, width, height) {
  const points = framePoints(gray, width, height);
  const values = points.map((point) => point[2]);
  const near = ([a, b, c], limit) => points.filter(([x, y, value]) => Math.abs(value - a - b * x - c * y) <= limit);
  // Two first guesses, because each fails alone: the plane through everything is pulled away by a dark
  // strip along one edge, the level sheet does not survive a strong shadow.
  let best = { plane: null, count: 0 };
  for (let plane of [fitPlane(points), [quantile(values, 0.5), 0, 0]]) {
    for (const limit of [0.2, 0.12, 0.08]) {
      const kept = near(plane, limit);
      if (kept.length < points.length / 2) break;
      plane = fitPlane(kept);
    }
    const count = near(plane, 0.08).length;
    if (count > best.count) best = { plane, count };
  }
  if (best.count >= points.length * 0.7) return best.plane;
  // Strokes fill the frame of a tight crop, so the frame is no evidence. Paper is light, a board is dark.
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return [quantile(values, mean > 0.5 ? 0.9 : 0.1), 0, 0];
}

function fitPlane(points) {
  let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sv = 0, sxv = 0, syv = 0;
  for (const [x, y, value] of points) {
    n += 1; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
    sv += value; sxv += x * value; syv += y * value;
  }
  const determinant = n * (sxx * syy - sxy * sxy) - sx * (sx * syy - sxy * sy) + sy * (sx * sxy - sxx * sy);
  if (Math.abs(determinant) < 1e-9) return [sv / n, 0, 0];
  return [
    (sv * (sxx * syy - sxy * sxy) - sx * (sxv * syy - sxy * syv) + sy * (sxv * sxy - sxx * syv)) / determinant,
    (n * (sxv * syy - syv * sxy) - sv * (sx * syy - sxy * sy) + sy * (sx * syv - sxv * sy)) / determinant,
    (n * (sxx * syv - sxy * sxv) - sx * (sx * syv - sxv * sy) + sv * (sx * sxy - sxx * sy)) / determinant,
  ];
}

/** Softens the grain of a photo: the mean over a 3×3 neighbourhood. */
function smooth(values, width, height) {
  const result = new Float32Array(values.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let count = 0;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny += 1) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx += 1) {
          sum += values[ny * width + nx];
          count += 1;
        }
      }
      result[y * width + x] = sum / count;
    }
  }
  return result;
}

/** Solid pieces of ink: their size, their box and whether they stick in from the edge of the picture. */
function findPieces(ink, width, height) {
  const owner = new Int32Array(ink.length).fill(-1);
  const pieces = [];
  const queue = new Int32Array(ink.length);
  for (let start = 0; start < ink.length; start += 1) {
    if (owner[start] !== -1 || ink[start] < 0.5) continue;
    const piece = { size: 0, contact: 0, corner: false, left: width, top: height, right: -1, bottom: -1 };
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    owner[start] = pieces.length;
    while (head < tail) {
      const at = queue[head++];
      const x = at % width;
      const y = (at - x) / width;
      piece.size += 1;
      const side = x === 0 || x === width - 1;
      const end = y === 0 || y === height - 1;
      if (side || end) piece.contact += 1;
      if (side && end) piece.corner = true;
      piece.left = Math.min(piece.left, x);
      piece.right = Math.max(piece.right, x);
      piece.top = Math.min(piece.top, y);
      piece.bottom = Math.max(piece.bottom, y);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny += 1) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx += 1) {
          const next = ny * width + nx;
          if (owner[next] === -1 && ink[next] >= 0.5) {
            owner[next] = pieces.length;
            queue[tail++] = next;
          }
        }
      }
    }
    pieces.push(piece);
  }
  return { owner, pieces };
}

const largestOf = (pieces) => pieces.reduce((best, piece) => (piece.size > best.size ? piece : best), { size: 0 });
const largestInside = (pieces) => largestOf(pieces.filter((piece) => !piece.contact));

/** Marks the chosen pieces together with their pale rim, two points wide. */
function around(owner, width, height, isChosen) {
  const near = new Uint8Array(owner.length);
  for (let index = 0; index < owner.length; index += 1) {
    if (owner[index] === -1 || !isChosen(owner[index])) continue;
    const x = index % width;
    const y = (index - x) / width;
    for (let ny = Math.max(0, y - 2); ny <= Math.min(height - 1, y + 2); ny += 1) {
      for (let nx = Math.max(0, x - 2); nx <= Math.min(width - 1, x + 2); nx += 1) near[ny * width + nx] = 1;
    }
  }
  return near;
}

/** Erases specks and what sticks in from the edge, if a digit is left without them. */
function keepDigit(ink, width, height, { owner, pieces }) {
  const inner = largestInside(pieces);
  const dropEdge = inner.size > 0 && inner.size >= largestOf(pieces).size * 0.05;
  const leader = dropEdge ? inner : largestOf(pieces);
  const kept = pieces.map((piece) => piece.size >= leader.size * 0.05 && !(dropEdge && piece.contact));
  // The pale rim belongs to the piece it touches: clear only what no kept piece reaches.
  const near = around(owner, width, height, (piece) => kept[piece]);
  return ink.map((value, index) => (near[index] && (owner[index] === -1 || kept[owner[index]]) ? value : 0));
}

/** The light sheet itself was taken for ink: a big solid light rectangle on a dark table. */
function findSheet(pieces) {
  const sheet = largestOf(pieces);
  const boxWidth = sheet.right - sheet.left + 1;
  const boxHeight = sheet.bottom - sheet.top + 1;
  if (sheet.size < boxWidth * boxHeight * 0.7) return null;
  const inset = Math.round(Math.min(boxWidth, boxHeight) * 0.08);
  const box = { left: sheet.left + inset, top: sheet.top + inset, width: boxWidth - 2 * inset, height: boxHeight - 2 * inset };
  return box.width >= GRID && box.height >= GRID ? box : null;
}

/**
 * The pieces that are the table around the sheet. The table starts in a corner and lies on the frame with
 * its whole length, a digit cut by the frame does not. A digit that fills a tight crop does, but its strokes
 * run between gaps, and nothing of a table lies between two points of the sheet.
 */
function findTables(width, height, { owner, pieces }) {
  const between = new Int32Array(pieces.length);
  const count = (lines, length, indexOf) => {
    for (let line = 0; line < lines; line += 1) {
      // The first run and the last one reach the frame, so there is nothing of the sheet on their other side.
      for (let at = 0, from = 0; at + 1 < length; at += 1) {
        const piece = owner[indexOf(line, at)];
        if (owner[indexOf(line, at + 1)] === piece) continue;
        if (piece !== -1 && from > 0) between[piece] += at + 1 - from;
        from = at + 1;
      }
    }
  };
  count(height, width, (y, x) => y * width + x);
  count(width, height, (x, y) => y * width + x);
  return pieces.map((piece, index) => piece.corner && between[index] <= piece.size * 0.1 &&
    piece.contact >= 0.9 * Math.max(piece.right - piece.left, piece.bottom - piece.top));
}

/**
 * A dark table along the edge of the photo outshines a pale digit. If nothing but the table was found,
 * looks at the sheet alone, and a sheet without a digit is an empty one: the table is never the answer.
 */
function besideTable(relative, width, height, found, least) {
  const { owner, pieces } = found;
  if (largestInside(pieces).size >= largestOf(pieces).size * 0.05) return null;
  const isTable = findTables(width, height, found);
  if (!isTable.includes(true)) return null;
  const table = around(owner, width, height, (piece) => isTable[piece]);
  const rest = relative.map((value, index) => (table[index] ? 0 : value));
  const contrast = quantile(rest, 0.9995);
  if (contrast >= least) {
    const ink = stretch(rest, contrast);
    const again = findPieces(ink, width, height);
    if (largestInside(again.pieces).size >= ink.length * SMALLEST_DIGIT) return keepDigit(ink, width, height, again);
  }
  return new Float32Array(relative.length);
}

const stretch = (relative, contrast) => relative.map((value) => Math.min(1, Math.max(0, (value / contrast - 0.3) / 0.45)));

function inkOf(gray, width, height, mayBeSheet) {
  const empty = () => new Float32Array(gray.length);
  const calm = smooth(gray, width, height);
  const [base, tiltX, tiltY] = background(calm, width, height);
  const sheet = calm.map((_, index) => {
    const x = index % width;
    return base + tiltX * (x / width - 0.5) + tiltY * ((index - x) / width / height - 0.5);
  });
  const difference = calm.map((value, index) => value - sheet[index]);
  // The very last points are left out: a few of them say nothing about the ink. They are counted after smoothing, which makes a thin stroke wider.
  const darkest = -quantile(difference, 0.0005);
  const lightest = quantile(difference, 0.9995);
  // Decided before the contrast is stretched: a blank sheet must stay blank.
  const least = Math.max(LEAST_CONTRAST, 1.8 * grain(gray, width));
  if (Math.max(darkest, lightest) < least) return empty();
  const sign = darkest >= lightest ? -1 : 1;
  // In the shadow both the paper and the ink are darker, their ratio is not.
  const relative = difference.map((value, index) => sign * value / Math.max(0.04, sheet[index]));
  const ink = stretch(relative, quantile(relative, 0.9995));
  const found = findPieces(ink, width, height);
  if (!found.pieces.length) return empty();
  const box = mayBeSheet && sign > 0 ? findSheet(found.pieces) : null;
  if (box) {
    const inside = new Float32Array(box.width * box.height);
    for (let y = 0; y < box.height; y += 1) {
      const from = (y + box.top) * width + box.left;
      inside.set(gray.subarray(from, from + box.width), y * box.width);
    }
    const written = inkOf(inside, box.width, box.height, false);
    if (written.some((value) => value >= 0.5)) {
      const result = empty();
      for (let y = 0; y < box.height; y += 1) {
        result.set(written.subarray(y * box.width, (y + 1) * box.width), (y + box.top) * width + box.left);
      }
      return result;
    }
  }
  return besideTable(relative, width, height, found, least) ?? keepDigit(ink, width, height, found);
}

/**
 * Ink of a picture: 0 for the background, up to 1 for the digit, whichever of the two was darker.
 * All zeros mean that nothing stands out from the background.
 */
export function extractInk(rgba, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('Picture size must be positive');
  }
  return inkOf(toGray(rgba, width * height), width, height, true);
}

/**
 * A digit in thin strokes reduced to 12 cells along its longer side: a cell gets the mean of the points it covers.
 * normalizePixels takes separate points and misses a stroke thinner than the step between them. A thicker
 * one it cannot miss, and such a digit goes to it as it is.
 */
function shrink(ink, width, height) {
  let left = width, top = height, right = -1, bottom = -1, area = 0, outline = 0;
  const at = (x, y) => (x >= 0 && y >= 0 && x < width && y < height ? ink[y * width + x] : 0);
  // One step beyond the picture, because the outline of a digit cut by the frame runs along the frame.
  for (let y = 0; y <= height; y += 1) {
    for (let x = 0; x <= width; x += 1) {
      const value = at(x, y);
      area += value;
      outline += Math.sqrt((value - at(x - 1, y)) ** 2 + (value - at(x, y - 1)) ** 2);
      if (value <= 0.12) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  const boxWidth = right - left + 1;
  const boxHeight = bottom - top + 1;
  const scale = LONGEST / Math.max(boxWidth, boxHeight);
  // Two sides of the outline run along every stroke, so the mean width is the area over half the outline.
  // The ends of the strokes and the grain are in the outline too: a stroke one step wide measures about 0.9.
  if (right < 0 || scale >= 1 || 2 * area / outline * scale >= 0.9) return { ink, width, height };
  const columns = Math.max(1, Math.round(boxWidth * scale));
  const rows = Math.max(1, Math.round(boxHeight * scale));
  const cells = new Float32Array(GRID * GRID);
  for (let y = 0; y < boxHeight; y += 1) {
    const [row, below] = share(y, rows / boxHeight);
    for (let x = 0; x < boxWidth; x += 1) {
      const value = ink[(y + top) * width + x + left];
      if (!value) continue;
      const [column, beside] = share(x, columns / boxWidth);
      const cell = (row + 1) * GRID + column + 1;
      cells[cell] += value * (1 - beside) * (1 - below);
      cells[cell + 1] += value * beside * (1 - below);
      cells[cell + GRID] += value * (1 - beside) * below;
      cells[cell + GRID + 1] += value * beside * below;
    }
  }
  // A thin stroke covers a small part of a cell, but it is full ink and not a pale shade. The strongest cell
  // is where strokes meet, a plain stroke has less.
  const full = 0.8 * cells.reduce((best, value) => Math.max(best, value), 0);
  return { ink: cells.map((value) => Math.min(1, value / full)), width: GRID, height: GRID };
}

/** The cell a point falls into and the part of the point that lies in the next one. */
function share(point, scale) {
  const cell = Math.floor(point * scale);
  return [cell, Math.max(0, (point + 1) - (cell + 1) / scale)];
}

/**
 * What the network gets from a picture and what the page shows of it.
 * An opaque 16×16 file takes the shortest way, so that a saved example gives exactly the numbers of the gallery.
 */
export function readPicture(rgba, width, height) {
  if (width === GRID && height === GRID && isOpaque(rgba)) {
    return { pixels: normalizePixels(toGray(rgba, GRID * GRID), GRID, GRID), ink: null };
  }
  const ink = extractInk(rgba, width, height);
  const small = shrink(ink, width, height);
  return { pixels: normalizePixels(small.ink, small.width, small.height), ink };
}
