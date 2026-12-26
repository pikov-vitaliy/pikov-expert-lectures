import { DISPLAY_DIGITS } from '/shared/classes.js';
import { precise } from './format.js';
import { byId, element, pressOnce, write } from './dom.js';

/** The time in which a second press is still the same press and not a wish for one more step. */
const SAME_PRESS_MS = 600;

/** The reader names the right digit, and the network makes exactly one step towards it. */
export class TeachPanel {
  constructor({ text, onStep, onWalk, onWeight }) {
    this.text = text;
    this.choice = null;
    this.state = null;
    this.restUntil = 0;
    this.radios = DISPLAY_DIGITS.map((digit) => {
      const input = element('input', { type: 'radio', name: 'teach-digit', value: digit, id: `teach-${digit}` });
      input.addEventListener('change', () => {
        this.choice = digit;
        this.sync();
      });
      byId('teach-digits').append(element('label', { class: 'choice' }, input, element('span', {}, String(digit))));
      return input;
    });
    const step = byId('teach-step');
    step.addEventListener('click', () => {
      if (performance.now() < this.restUntil) return;
      onStep(this.label, this.state.inputVersion);
    });
    pressOnce(step);
    byId('teach-walk').addEventListener('click', () => onWalk(this.label, this.state.inputVersion));
    byId('teach-weight').addEventListener('click', onWeight);
  }

  /** The digit the next step will teach: the label of the example or the choice of the reader. The network is not asked: it may be wrong. */
  get label() { return this.state.sample?.label ?? this.choice; }

  update(state) {
    const samePicture = state.sheetNumber === this.state?.sheetNumber;
    if (!samePicture) this.choice = null;
    // Nobody changes the picture or the network between the two halves of a double click.
    if (!samePicture || state.session !== this.state.session) this.restUntil = 0;
    this.state = state;
    this.sync();
  }

  sync() {
    const { t } = this.text;
    const { session, sample, handled, lastStep } = this.state;
    const { label } = this;
    const why = this.reason();
    for (const input of this.radios) {
      input.checked = Number(input.value) === label;
      input.disabled = Boolean(sample) || why !== null;
    }
    write(byId('teach-lead'), sample ? t('teach.example', { digit: sample.label }) : t('teach.question'));
    byId('teach-step').disabled = why !== null || label === null;
    write(byId('teach-step'), label === null ? t('teach.stepIdle') : t(handled ? 'teach.stepAgain' : 'teach.step', { digit: label }));
    byId('teach-walk').hidden = session.kind !== 'mlp';
    byId('teach-walk').disabled = why !== null || label === null;
    byId('teach-weight').hidden = session.kind !== 'cnn';
    byId('teach-weight').disabled = !lastStep;
    write(byId('teach-note'), why ?? (lastStep ? this.describe(lastStep) : t(label === null ? 'teach.choose' : 'teach.before')));
  }

  reason() {
    const { t } = this.text;
    const { session, sample, result, ready } = this.state;
    if (session.busy) return t('teach.busy');
    if (session.mode !== 'training') return t('teach.frozen');
    if (!ready) return t('error.noExamples');
    if (sample?.split === 'validation') return t('teach.heldOut');
    return result ? null : t('teach.nothing');
  }

  describe({ label, before, after, loss }) {
    const { t, percent } = this.text;
    return t('teach.done', { digit: label, before: percent(before, 2), after: percent(after, 2), loss: precise(loss, 4) });
  }

  /** After a step the button rests for a moment, so a double click is still one step. It stays switched on and keeps the focus. */
  rest() { this.restUntil = performance.now() + SAME_PRESS_MS; }
}
