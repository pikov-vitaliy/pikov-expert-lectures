import { DigitNetwork, MAX_LOGIT_MAGNITUDE } from '/shared/neural-network.js';
import { CnnNetwork } from '/shared/cnn-network.js';
import { LabError } from './lab-error.js';

// The keys and the format of 1.0 and 1.1 are kept: a network trained there opens here.
export const MODEL_KEY = 'ai-engineers-digit-lab-model-v1';
export const CNN_MODEL_KEY = 'ai-engineers-digit-lab-cnn-v1';
export const MODEL_SIZES = [256, 16, 12, 10];
export const HISTORY_LIMIT = 100;

function readJson(serialized) {
  try {
    return JSON.parse(serialized);
  } catch (cause) {
    throw new LabError('modelNotJson', { cause });
  }
}

export function parseModel(serialized) {
  const value = readJson(serialized);
  if (value?.kind === 'cnn16') throw new LabError('modelIsConvolutional');
  let restored;
  try {
    restored = DigitNetwork.fromJSON(value);
  } catch (cause) {
    if (/version/i.test(cause.message)) throw new LabError('modelVersion', { cause });
    if (/shape|length/i.test(cause.message)) throw new LabError('modelShape', { cause });
    if (/base64/i.test(cause.message)) throw new LabError('modelData', { cause });
    if (/steps/i.test(cause.message)) throw new LabError('modelSteps', { cause });
    throw new LabError('modelNumbers', { cause });
  }
  if (restored.sizes.length !== MODEL_SIZES.length || restored.sizes.some((size, index) => size !== MODEL_SIZES[index])) {
    throw new LabError('modelShape');
  }
  return restored;
}

export function parseCnnModel(serialized) {
  const value = readJson(serialized);
  if (Array.isArray(value?.sizes)) throw new LabError('modelIsConnected');
  try {
    return CnnNetwork.fromJSON(value);
  } catch (cause) {
    if (/type or version/i.test(cause.message)) throw new LabError('modelVersion', { cause });
    if (/steps/i.test(cause.message)) throw new LabError('modelSteps', { cause });
    if (/numerical range/i.test(cause.message)) throw new LabError('modelRange', { cause });
    throw new LabError('modelShape', { cause });
  }
}

function assertSafeLayers(layers) {
  // All canonical pixels and hidden sigmoid activations lie in [0, 1].
  // Bound every neuron over this whole interval, not only the sample set.
  for (const { weights, biases } of layers) {
    const inputCount = weights.length / biases.length;
    for (let neuron = 0; neuron < biases.length; neuron += 1) {
      let minimum = biases[neuron];
      let maximum = minimum;
      for (let source = 0; source < inputCount; source += 1) {
        const weight = weights[neuron * inputCount + source];
        minimum += Math.min(0, weight);
        maximum += Math.max(0, weight);
      }
      if (!Number.isFinite(minimum) || !Number.isFinite(maximum) ||
          minimum < -MAX_LOGIT_MAGNITUDE || maximum > MAX_LOGIT_MAGNITUDE) {
        throw new RangeError('Model exceeds the supported input range');
      }
    }
  }
}

/** Metrics of a model that is safe for any drawing. A model with dangerous numbers is refused. */
export function validateModel(network, trainingSamples, validationSamples) {
  try {
    if (network instanceof DigitNetwork) assertSafeLayers(network.layers);
    const training = network.evaluate(trainingSamples);
    const validation = network.evaluate(validationSamples);
    if (![training.loss, training.accuracy, validation.loss, validation.accuracy].every(Number.isFinite)) {
      throw new RangeError('Model metrics are not finite');
    }
    return { training, validation };
  } catch (cause) {
    throw new LabError('modelRange', { cause });
  }
}

/** The plan of one step. A step to weights that some drawing could not be read with is refused, so a network stays usable. */
export function prepareStep(network, pixels, label, rate, selection = null) {
  try {
    const plan = network.prepareTrainingStep(pixels, label, rate, selection);
    if (network instanceof DigitNetwork) assertSafeLayers(plan.weightsAfter.map((weights, index) => ({ weights, biases: plan.biasesAfter[index] })));
    return plan;
  } catch (cause) {
    // The second network checks its new weights itself.
    if (/range|invalid parameters/i.test(cause.message)) throw new LabError('stepRange', { cause });
    throw cause;
  }
}

/** Rows a saved history may really contain. 1.x kept the accuracies of the second network under other names. */
export function cleanHistory(rows, steps) {
  if (!Array.isArray(rows) || !Number.isSafeInteger(steps) || steps < 0) return [];
  const clean = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const entry = {
      epoch: row.epoch, steps: row.steps, loss: row.loss,
      trainAccuracy: row.trainAccuracy ?? row.train, validationAccuracy: row.validationAccuracy ?? row.validation,
    };
    const last = clean.at(-1) ?? { epoch: 0, steps: 0 };
    // Every epoch makes at least one step, so the steps grow at least as fast as the epochs.
    const valid = Number.isSafeInteger(entry.epoch) && entry.epoch > last.epoch &&
      Number.isSafeInteger(entry.steps) && entry.steps - last.steps >= entry.epoch - last.epoch && entry.steps <= steps &&
      Number.isFinite(entry.loss) && entry.loss >= 0 &&
      [entry.trainAccuracy, entry.validationAccuracy].every((accuracy) =>
        Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= 1);
    if (valid) clean.push(entry);
  }
  return clean.slice(-HISTORY_LIMIT);
}
