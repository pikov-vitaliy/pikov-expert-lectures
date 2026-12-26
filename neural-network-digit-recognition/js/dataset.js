import { prepareGalleryPixels } from '/shared/image.js';
import { LabError } from './lab-error.js';

/** How many examples of every digit each part has. */
const PARTS = { train: 8, validation: 2 };
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** The examples of the lab. A set with a part missing is refused as a whole: the metrics would be wrong. */
export async function loadDataset() {
  let manifest;
  try {
    const response = await fetch('/samples/manifest.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    manifest = await response.json();
  } catch (cause) {
    throw new LabError('examplesUnavailable', { cause });
  }
  return readManifest(manifest);
}

/** The networks learn from one part and are checked on the other, so one drawing in both parts is damage too. */
export function readManifest(manifest) {
  if (manifest?.imageSize !== 16 || !Array.isArray(manifest.samples)) throw new LabError('examplesDamaged');
  const samples = manifest.samples.map(readSample);
  const complete = Object.entries(PARTS).every(([split, count]) => DIGITS.every((digit) =>
    samples.filter((sample) => sample.split === split && sample.label === digit).length === count));
  const unique = new Set(samples.map(({ id }) => id)).size === samples.length;
  // The drawing as a network sees it: files that differ in a faint speck only are the same example.
  const [known, held] = Object.keys(PARTS).map((split) => new Set(samples.filter((sample) => sample.split === split).map(({ input }) => input.join())));
  if (!complete || !unique || [...held].some((drawing) => known.has(drawing))) throw new LabError('examplesDamaged');
  return samples;
}

function readSample(sample) {
  const { id, label, split, variant, file, pixels } = sample ?? {};
  let bytes;
  try {
    bytes = Uint8Array.from(atob(pixels), (character) => character.charCodeAt(0));
  } catch (cause) {
    throw new LabError('examplesDamaged', { id, cause });
  }
  const texts = [id, file, pixels].every((value) => typeof value === 'string' && value !== '');
  if (!texts || bytes.length !== 256 || !DIGITS.includes(label) || !Number.isInteger(variant) || !Object.keys(PARTS).includes(split)) {
    throw new LabError('examplesDamaged', { id });
  }
  return { ...sample, bytes, input: prepareGalleryPixels(bytes) };
}
