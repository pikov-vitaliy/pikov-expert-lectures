import { DigitNetwork } from '/shared/neural-network.js';
import { CnnNetwork, CNN_LEARNING_RATE } from '/shared/cnn-network.js';
import { hasDrawableInput } from './lab-state.js';
import { LabError } from './lab-error.js';
import {
  cleanHistory, CNN_MODEL_KEY, HISTORY_LIMIT, MODEL_KEY, parseCnnModel, parseModel, prepareStep, validateModel,
} from './model-store.js';
import { lookUp, writeItem } from './storage.js';
import { createTrainingRandom, EPOCH_COUNT, shuffled, TRAINING_RATE } from './training.js';

export const MODELS = Object.freeze({
  mlp: {
    storageKey: MODEL_KEY, oldKeys: ['ai-engineers-digit-lab-history-v1'], create: () => new DigitNetwork(), parse: parseModel,
    stepRate: 0.35, cycleRate: TRAINING_RATE, sizeLimit: 5 * 1024 * 1024,
    fileName: (steps) => `digit-lab-model-${steps}.json`,
    // {...model, history} is how 1.x stored the first network
    pack: (network, history) => ({ ...network.toJSON(), history }),
    unpack: (value) => ({ model: value, history: value?.history }),
  },
  cnn: {
    storageKey: CNN_MODEL_KEY, oldKeys: [], create: () => new CnnNetwork(), parse: parseCnnModel,
    stepRate: CNN_LEARNING_RATE, cycleRate: CNN_LEARNING_RATE, sizeLimit: 2 * 1024 * 1024,
    fileName: (steps) => `digit-lab-cnn-${steps}.json`,
    pack: (network, history) => ({ model: network.toJSON(), history }),
    unpack: (value) => ({ model: value?.model ?? value, history: value?.history }),
  },
});

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * One network of the lab with everything that belongs to it: the weights and their version,
 * the current answer, the mode, the history and the saved copy. It knows nothing about the page.
 *
 * What it guarantees:
 * - an answer counts only for the very input and the very weights it was computed from;
 * - one confirmed answer trains the network by exactly one step;
 * - a held-out example never trains the network;
 * - in "recognition" mode no training step runs. Import and reset still work: they replace the network;
 * - a network another tab has saved is not overwritten until the reader says so.
 */
export class ModelSession {
  constructor(kind, { storage = null } = {}) {
    this.kind = kind;
    this.model = MODELS[kind];
    this.storage = storage;
    this.mode = 'training';
    this.version = 0;
    this.prediction = null;
    this.history = [];
    this.training = [];
    this.validation = [];
    this.token = null;
    this.imports = 0;
    this.network = this.model.create();
    /** The copy in the browser as this page last saw it, and the version of the weights it was made from. */
    this.stored = null;
    this.savedVersion = 0;
    /** Why the browser does not keep this network: 'notSaved', 'notRemoved', 'conflict' or null. */
    this.trouble = null;
    this.loadError = null;
    try {
      if (storage) Object.assign(this, this.load());
    } catch (error) {
      // A damaged copy stays where it is until the reader trains or resets the network.
      this.loadError = error;
    }
  }

  get busy() { return this.token !== null; }
  get trained() { return this.network.steps > 0; }
  /** True when the page can be closed without losing anything the network has learned. */
  get saved() { return this.savedVersion === this.version; }

  /** The network the browser keeps, null when there is none. A copy that cannot be read is an error and not an empty place. */
  load() {
    const { known, value } = lookUp(this.storage, this.model.storageKey);
    if (!known) {
      this.stored = undefined;
      throw new LabError('savedModelUnreadable');
    }
    this.stored = value;
    if (value === null) return null;
    try {
      const { model, history } = this.model.unpack(JSON.parse(value));
      const network = this.model.parse(JSON.stringify(model));
      validateModel(network, [], []);
      return { network, history: cleanHistory(history, network.steps) };
    } catch (cause) {
      throw new LabError('savedModelDamaged', { cause });
    }
  }

  setSamples(samples) {
    const pick = (split) => samples.filter((sample) => sample.split === split)
      .map((sample) => ({ id: sample.id, pixels: sample.input, label: sample.label }));
    this.training = pick('train');
    this.validation = pick('validation');
  }

  /** Loss and accuracy on both parts of the set and the examples behind them, all of the same weights. */
  metrics() {
    return { ...validateModel(this.network, this.training, this.validation), misses: this.misses() };
  }

  /** Held-out examples the network reads wrongly, with what it takes them for. */
  misses() {
    const misses = [];
    for (const { id, pixels, label } of this.validation) {
      const { prediction, confidence } = this.network.forward(pixels);
      if (prediction !== label) misses.push({ id, label, prediction, confidence });
    }
    return misses;
  }

  isCurrent(inputVersion) {
    return this.prediction !== null && this.prediction.inputVersion === inputVersion &&
      this.prediction.version === this.version;
  }

  invalidate() {
    this.prediction = null;
  }

  /** What the network would say about these pixels. Gives no right to train and is not remembered. */
  peek(pixels) {
    return hasDrawableInput(pixels) ? this.network.forward(Float32Array.from(pixels)) : null;
  }

  recognize(pixels, inputVersion) {
    if (this.busy) throw new LabError('busy');
    if (!hasDrawableInput(pixels)) {
      this.invalidate();
      throw new LabError('emptyInput');
    }
    return this.publish(pixels, inputVersion, false);
  }

  publish(pixels, inputVersion, handled) {
    const snapshot = Float32Array.from(pixels);
    this.prediction = { result: this.network.forward(snapshot), pixels: snapshot, inputVersion, version: this.version, handled };
    return this.prediction;
  }

  /** The step for the current answer. Nothing changes until applyStep() gets it back. */
  planStep(label, { inputVersion, split = null, selection = null }) {
    this.assertTrainable(split);
    if (!this.isCurrent(inputVersion)) throw new LabError('noAnswer');
    if (this.prediction.handled) throw new LabError('answerUsed');
    const plan = prepareStep(this.network, this.prediction.pixels, label, this.model.stepRate, selection);
    return { label, plan, change: this.network.weightChange(plan), prediction: this.prediction };
  }

  applyStep(request, { inputVersion, split = null }) {
    this.assertTrainable(split);
    if (this.isCurrent(inputVersion) && this.prediction.handled) throw new LabError('answerUsed');
    if (request.prediction !== this.prediction || !this.isCurrent(inputVersion)) throw new LabError('stepOutdated');
    const { plan, label, change } = request;
    const { pixels } = this.prediction;
    this.network.applyTrainingStep(plan);
    this.version += 1;
    const after = this.publish(pixels, inputVersion, true).result;
    return {
      label, change, loss: plan.loss, saved: this.save(),
      before: plan.forward.probabilities[label], after: after.probabilities[label],
    };
  }

  assertTrainable(split) {
    if (this.busy) throw new LabError('busy');
    if (this.mode !== 'training') throw new LabError('frozen');
    if (split === 'validation') throw new LabError('heldOut');
  }

  setMode(mode) {
    if (this.mode === mode) return;
    this.stop();
    this.mode = mode;
    this.invalidate();
  }

  /**
   * One cycle of 12 epochs over the training examples. Returns 'done' or 'stopped'.
   * onEpoch gets the finished epoch; pause() lets the page draw between the epochs.
   * An epoch enters the history only when all its steps and its metrics are complete.
   */
  async train({ epochs = EPOCH_COUNT, onEpoch = () => {}, pause = nextTask, breathe = nextTask } = {}) {
    this.assertTrainable(null);
    if (!this.training.length) throw new LabError('noExamples');
    const token = { stopped: false };
    this.token = token;
    this.invalidate();
    const { network } = this;
    const random = createTrainingRandom();
    const first = this.history.at(-1)?.epoch ?? 0;
    try {
      for (let cycle = 1; cycle <= epochs; cycle += 1) {
        const order = shuffled(this.training, random);
        for (let index = 0; index < order.length; index += 1) {
          network.applyTrainingStep(prepareStep(network, order[index].pixels, order[index].label, this.model.cycleRate));
          this.version += 1;
          if (index % 8 === 7) {
            await breathe();
            if (token.stopped) return 'stopped';
          }
        }
        const metrics = this.metrics();
        this.history = [...this.history, {
          epoch: first + cycle, steps: network.steps, loss: metrics.training.loss,
          trainAccuracy: metrics.training.accuracy, validationAccuracy: metrics.validation.accuracy,
        }].slice(-HISTORY_LIMIT);
        this.save();
        onEpoch({ cycle, epochs, metrics });
        if (cycle === epochs) break;
        await pause();
        if (token.stopped) return 'stopped';
      }
      return 'done';
    } catch (error) {
      // The steps made before the failure are on the page, so the browser has to keep them as well.
      if (this.token === token) this.save();
      throw error;
    } finally {
      if (this.token === token) this.token = null;
    }
  }

  /** Stops the cycle. What the network has learned so far stays and is saved. */
  stop() {
    if (!this.token) return false;
    this.token.stopped = true;
    this.token = null;
    this.version += 1;
    this.invalidate();
    this.save();
    return true;
  }

  /** Keeps the network in the browser. With force it takes the place of the one another tab has saved. */
  save({ force = false } = {}) {
    return this.store(JSON.stringify(this.model.pack(this.network, this.history)), force);
  }

  /**
   * The storage has no lock between tabs. Two that stay open sort it out: the one whose record was replaced hears of it and asks.
   * One that is being closed at the very moment of this write cannot ask any more, and its record is gone.
   */
  store(value, force = false) {
    const { storage, model: { storageKey } } = this;
    const { known, value: found } = lookUp(storage, storageKey);
    const foreign = found !== null && found !== this.stored && found !== value;
    if (foreign && !force) {
      this.savedVersion = null;
      this.trouble = 'conflict';
    } else if (known ? writeItem(storage, storageKey, value) : value === null && !storage) {
      Object.assign(this, { stored: value, savedVersion: this.version, trouble: null });
    } else {
      this.trouble = value === null ? 'notRemoved' : 'notSaved';
    }
    return this.saved;
  }

  /** Another tab has changed the storage. A network that has learned nothing here has nothing to lose there. */
  lookAgain() {
    const { known, value } = lookUp(this.storage, this.model.storageKey);
    if (!this.trained || (known && value === this.stored)) return;
    // Whatever has changed there, our copy may be gone. If the browser does not let us look, the next save finds out.
    this.savedVersion = null;
    if (known) this.trouble = value === null ? null : 'conflict';
  }

  /**
   * The reader prefers the network another tab has saved. Returns false when it is gone by now:
   * then this one is saved instead. A copy that cannot be used changes nothing.
   */
  adopt() {
    if (this.busy) throw new LabError('busy');
    const { stored } = this;
    try {
      const copy = this.load();
      if (copy) {
        this.replace(copy);
        Object.assign(this, { savedVersion: this.version, trouble: null });
      } else {
        this.save();
      }
      return copy !== null;
    } catch (error) {
      this.stored = stored;
      throw error;
    }
  }

  /** Another network takes the place of this one: from a file, from the browser or a new one. */
  replace({ network, history }) {
    this.network = network;
    this.history = history;
    this.version += 1;
    this.loadError = null;
    this.invalidate();
  }

  exportFile() {
    if (this.busy) throw new LabError('busy');
    return { name: this.model.fileName(this.network.steps), text: JSON.stringify(this.network.toJSON(), null, 2) };
  }

  /** Reading a file takes time. The ticket tells whether the network is still the one the file was chosen for. */
  beginImport() {
    this.imports += 1;
    return { number: this.imports, version: this.version };
  }

  /**
   * Replaces the network with one from a file. A refused file changes nothing.
   * Returns false when a later step, reset or import has made this file out of date.
   */
  importText(text, ticket) {
    if (this.busy || ticket.number !== this.imports || ticket.version !== this.version) return false;
    const network = this.model.parse(text);
    validateModel(network, this.training, this.validation);
    this.replace({ network, history: [] });
    this.save();
    return true;
  }

  reset() {
    this.stop();
    this.replace({ network: this.model.create(), history: [] });
    for (const key of this.model.oldKeys) writeItem(this.storage, key, null);
    return this.store(null);
  }
}
