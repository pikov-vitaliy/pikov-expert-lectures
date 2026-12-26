import { fixed, precise, significant } from './format.js';
import { byId, write } from './dom.js';
import { readColors } from './stage-canvas.js';

const STAGES = ['input', 'sum', 'activation', 'loss', 'gradient', 'weight'];
const STAGE_MS = 3200;
/** Below this a number of the computer loses its digits one by one. */
const SMALLEST_FULL = 2 ** -1022;

/**
 * The loss is worked out from the sums. The probability of the picture is rounded and may be 0 there, so it is taken back
 * from the loss, unless so few of its digits are left that its logarithm would be another number. Seven digits of it give
 * the six decimal places of the loss.
 */
export function lossFormula(loss) {
  const share = Math.exp(-loss);
  return share < SMALLEST_FULL ? `L = ln(Σ exp(z)) − z = ${fixed(loss, 6)}` : `L = −ln(p) = −ln(${significant(share, 7)}) = ${fixed(loss, 6)}`;
}

/** One training step taken apart. The step is computed first and is applied only at the end, if the teacher wants it. */
export class TeacherView {
  constructor({ text, getSpeed, onApply }) {
    this.text = text;
    this.getSpeed = getSpeed;
    this.dialog = byId('teacher-dialog');
    this.stage = 0;
    this.playing = false;
    this.steps = [...byId('teacher-stages').querySelectorAll('button')];
    this.steps.forEach((button, index) => button.addEventListener('click', () => this.goTo(index)));
    byId('teacher-previous').addEventListener('click', () => this.goTo(this.stage - 1));
    byId('teacher-next').addEventListener('click', () => this.goTo(this.stage + 1));
    byId('teacher-play').addEventListener('click', () => (this.playing ? this.stop() : this.play()));
    byId('teacher-apply').addEventListener('click', () => {
      this.stop();
      const { request } = this;
      this.dialog.close();
      onApply(request);
    });
    this.dialog.addEventListener('keydown', (event) => {
      const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (move) this.goTo(this.stage + move);
    });
    this.dialog.addEventListener('close', () => {
      this.stop();
      this.request = null;
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.stop(); });
  }

  open(request) {
    this.request = request;
    this.stop();
    this.show(0);
    this.dialog.showModal();
  }

  /** What each stage computes, in the numbers of this very step. */
  formula() {
    const { plan, change } = this.request;
    const { layer, target, source } = change;
    const z = plan.sums[layer][target];
    const bias = plan.network.layers[layer].biases[target];
    const input = plan.forward.activations[layer][source];
    return {
      input: () => this.text.t('teacher.inputCount', { n: plan.input.filter((value) => value > 0).length }),
      sum: () => `z = Σ(w × a) + b = ${fixed(z - bias, 6)} + (${fixed(bias, 6)}) = ${fixed(z, 6)}`,
      activation: () => `a = ${layer === 2 ? 'softmax(z)' : '1 / (1 + exp(−z))'} = ${precise(plan.forward.activations[layer + 1][target], 6)}`,
      loss: () => lossFormula(plan.loss),
      gradient: () => `∂L/∂w = δ × a = ${precise(plan.deltas[layer][target], 6)} × ${fixed(input, 6)} = ${precise(change.gradient, 6)}`,
      weight: () => `w − η × ∂L/∂w = ${fixed(change.oldWeight, 6)} − ${fixed(change.learningRate)} × (${precise(change.gradient, 6)}) = ${fixed(change.newWeight, 6)}`,
    }[STAGES[this.stage]]();
  }

  goTo(stage) {
    if (stage < 0 || stage >= STAGES.length) return;
    if (this.playing) this.stop();
    this.show(stage);
  }

  show(stage) {
    this.stage = stage;
    const { t } = this.text;
    const { plan, change } = this.request;
    const { layer, target, source } = change;
    const name = STAGES[stage];
    const last = stage === STAGES.length - 1;
    this.steps.forEach((button, index) => {
      if (index === stage) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    const neuron = layer === 2 ? t('source.answer', { digit: target }) : t('source.neuron', { layer: layer + 1, number: target + 1 });
    const from = layer === 0 ? t('source.pixel', { row: Math.floor(source / 16) + 1, column: source % 16 + 1 }) : t('source.neuron', { layer, number: source + 1 });
    write(byId('teacher-lead'), t('teacher.lead', { digit: plan.label, neuron, source: from }));
    write(byId('teacher-stage-title'), t(`teacher.${name}`));
    write(byId('teacher-explanation'), t(`teacher.${name}Text`));
    write(byId('teacher-formula'), this.formula());
    byId('teacher-input').hidden = name !== 'input';
    if (name === 'input') this.paintInput();
    // A number appears when the lesson has reached it.
    write(byId('teacher-old'), fixed(change.oldWeight, 6));
    write(byId('teacher-gradient'), stage >= 4 ? precise(change.gradient, 6) : '–');
    write(byId('teacher-rate'), last ? fixed(change.learningRate) : '–');
    write(byId('teacher-delta'), last ? precise(change.deltaWeight, 6) : '–');
    write(byId('teacher-new'), last ? fixed(change.newWeight, 6) : '–');
    byId('teacher-previous').disabled = stage === 0;
    byId('teacher-next').disabled = last;
    byId('teacher-play').disabled = last;
    byId('teacher-apply').disabled = !last;
    // The buttons that have just been switched off must not take the focus away with them.
    if (document.activeElement === document.body || document.activeElement.disabled) (last ? byId('teacher-apply') : byId('teacher-next')).focus();
  }

  paintInput() {
    const canvas = byId('teacher-input');
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, 16, 16);
    context.fillStyle = readColors().ink;
    this.request.plan.input.forEach((value, index) => {
      context.globalAlpha = value;
      context.fillRect(index % 16, Math.floor(index / 16), 1, 1);
    });
    context.globalAlpha = 1;
  }

  play() {
    this.playing = true;
    write(byId('teacher-play'), this.text.t('teacher.pause'));
    this.schedule();
  }

  schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.show(this.stage + 1);
      if (this.stage < STAGES.length - 1) this.schedule();
      else this.stop();
    }, STAGE_MS / this.getSpeed());
  }

  stop() {
    clearTimeout(this.timer);
    this.playing = false;
    write(byId('teacher-play'), this.text.t('teacher.play'));
  }
}
