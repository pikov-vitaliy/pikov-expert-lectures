import { DISPLAY_DIGITS } from '/shared/classes.js';

export const STAGES = ['input', 'conv1', 'pool1', 'conv2', 'pool2', 'flat', 'output'];

/** The numbers a stage shows: height × width × maps. The answer has no maps. */
export function tensorOf(trace, stage) {
  return {
    input: trace.input, conv1: trace.conv1.a, pool1: trace.pool1.output,
    conv2: trace.conv2.a, pool2: trace.pool2.output, flat: trace.pool2.output,
  }[stage] ?? null;
}

export const cellOf = ({ data, shape: [, width, maps] }, y, x, map) => data[(y * width + x) * maps + map];

/** One map of a stage as a plain list, row by row. */
export function mapOf(tensor, map) {
  const [height, width, maps] = tensor.shape;
  return Array.from({ length: height * width }, (_, index) => tensor.data[index * maps + map]);
}

/** The cell with the largest number in the map or in the whole stage. The first one wins; an empty map gives its corner. */
export function mostActive(tensor, onlyMap = null) {
  const [, width, maps] = tensor.shape;
  let best = { map: onlyMap ?? 0, y: 0, x: 0, value: 0 };
  tensor.data.forEach((value, index) => {
    const map = index % maps;
    if (value > best.value && (onlyMap === null || map === onlyMap)) {
      const cell = Math.floor(index / maps);
      best = { map, y: Math.floor(cell / width), x: cell % width, value };
    }
  });
  return best;
}

/** What the stage reads to get one of its numbers: a window on the maps of the stage before it. */
export function windowOf({ stage, map, y, x }) {
  if (stage === 'conv1') return { from: 'input', maps: [0], y: y - 1, x: x - 1, size: 3 };
  if (stage === 'conv2') return { from: 'pool1', maps: Array.from({ length: 8 }, (_, index) => index), y: y - 1, x: x - 1, size: 3 };
  if (stage === 'pool1') return { from: 'conv1', maps: [map], y: 2 * y, x: 2 * x, size: 2 };
  if (stage === 'pool2') return { from: 'conv2', maps: [map], y: 2 * y, x: 2 * x, size: 2 };
  if (stage === 'flat') return { from: 'pool2', maps: [map], y, x, size: 1 };
  return null;
}

/** Place of a cell of the last maps in the row of 256 numbers. */
export const flatIndex = ({ map, y, x }) => (y * 4 + x) * 16 + map;
export const flatCell = (index) => ({ y: Math.floor(index / 64), x: Math.floor(index / 16) % 4, map: index % 16 });

/** Everything that adds up to the score of a digit. */
export function explainScore(trace, digit) {
  const { weights, biases } = trace.parameters.dense;
  const links = Array.from(trace.flat, (signal, source) => {
    const weight = weights[digit * 256 + source];
    return { source, signal, weight, addend: weight * signal };
  });
  return { links, bias: biases[digit], z: trace.logits[digit], share: trace.probabilities[digit] };
}

/** Keeps a selection inside the stage it points to. */
export function fitSelection(selection, trace) {
  const tensor = tensorOf(trace, selection.stage);
  const limit = (value, count) => Math.min(count - 1, Math.max(0, Math.trunc(value) || 0));
  if (!tensor) return { ...selection, digit: DISPLAY_DIGITS.includes(selection.digit) ? selection.digit : 0, source: limit(selection.source, 256) };
  const [height, width, maps] = tensor.shape;
  return { ...selection, map: limit(selection.map, maps), y: limit(selection.y, height), x: limit(selection.x, width), channel: limit(selection.channel, 8) };
}
