import { DISPLAY_DIGITS } from '/shared/classes.js';
import { byId, element, press, reveal, show, write } from './dom.js';
import { createPixelDigit } from './pixel-digit.js';

/** The answer in large cells, the ten shares under it and what the other network makes of the same picture. */
export class AnswerPanel {
  constructor({ text, onPick, onTrain }) {
    this.text = text;
    this.drawDigit = createPixelDigit(byId('answer-digit'));
    this.rows = DISPLAY_DIGITS.map((digit) => {
      const bar = element('i');
      const share = element('span', { class: 'row-share' }, '–');
      const button = element('button', { type: 'button', class: 'row', id: `answer-${digit}`, 'data-digit': digit },
        element('span', { class: 'row-digit' }, String(digit)), element('span', { class: 'row-bar' }, bar), share);
      button.addEventListener('click', () => onPick(digit));
      byId('answer-rows').append(element('li', {}, button));
      return { digit, bar, share, button };
    });
    byId('answer-train').addEventListener('click', onTrain);
    // A phone does not show the sheet and the answer together, so the answer also stands at the edge of the screen.
    this.peek = byId('peek');
    this.peek.addEventListener('click', () => reveal(byId('answer')));
    this.inSight = true;
    new IntersectionObserver((entries) => {
      this.inSight = entries.at(-1).isIntersecting;
      this.showPeek();
    }).observe(byId('answer-line'));
  }

  /** Heights of the rows for the lines of the picture, when the rows stand right next to it. */
  rowsBeside(canvas) {
    const frame = canvas.getBoundingClientRect();
    const boxes = this.rows.map(({ button }) => button.getBoundingClientRect());
    const beside = Math.abs(boxes[0].left - frame.right) < 12 && boxes[0].top > frame.top && boxes.at(-1).bottom < frame.bottom + 12;
    const scale = canvas.clientHeight / (frame.height || 1);
    return beside ? boxes.map((box) => (box.top + box.height / 2 - frame.top) * scale) : null;
  }

  update({ session, other, result, sample, isEmpty, pixels, canTrain }) {
    const { t, percent } = this.text;
    this.drawDigit(result ? result.prediction : null, result?.confidence);
    byId('answer').classList.toggle('has-answer', Boolean(result));
    write(byId('answer-line'), result ? t('answer.looksLike', { digit: result.prediction }) : t(isEmpty ? 'answer.empty' : 'answer.waiting'));
    write(byId('answer-share'), result ? t('answer.share', { share: percent(result.confidence) }) : '');
    let note = '';
    if (result && !session.trained) note = t('answer.untrained');
    else if (result && sample) note = t(result.prediction === sample.label ? 'answer.right' : 'answer.wrong', { digit: sample.label });
    else if (result) note = t('answer.noGuarantee');
    write(byId('answer-note'), note);
    show(byId('answer-train'), Boolean(result) && !session.trained && canTrain, byId('train-all'));
    write(byId('second-opinion'), result ? this.secondOpinion(other, pixels) : '');
    for (const { digit, bar, share, button } of this.rows) {
      const value = result?.probabilities[digit] ?? 0;
      bar.style.width = `${value * 100}%`;
      write(share, result ? percent(value) : '–');
      button.classList.toggle('winner', result?.prediction === digit);
      button.disabled = !result;
      button.setAttribute('aria-label', t('answer.row', { digit, share: result ? percent(value, 2) : '–' }));
    }
    write(this.peek, result ? t('answer.peek', { digit: result.prediction, share: percent(result.confidence) }) : '');
    this.showPeek();
  }

  showPeek() {
    this.peek.hidden = this.inSight || this.peek.textContent === '';
  }

  /** Marks the row whose sum is open under the picture. */
  mark(digit) {
    for (const { digit: own, button } of this.rows) press(button, own === digit);
  }

  /** The other network reads the same picture. Untrained, it has nothing to say, whatever its percentage. */
  secondOpinion(other, pixels) {
    const { t, percent } = this.text;
    if (!other.trained) return t(`second.${other.kind}Untrained`);
    const { prediction, confidence } = other.peek(pixels);
    return t(`second.${other.kind}`, { digit: prediction, share: percent(confidence), n: other.network.steps });
  }
}
