import { DISPLAY_DIGITS } from '/shared/classes.js';
import { bindGridKeys, byId, element, press } from './dom.js';
import { createPixelDigit } from './pixel-digit.js';

/** Examples: ten digits at hand, each press brings the next variant, and the whole set in a window. */
export class Gallery {
  constructor({ text, onPick }) {
    this.text = text;
    this.onPick = onPick;
    this.samples = [];
    this.quick = DISPLAY_DIGITS.map((digit) => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'pixel-digit');
      svg.setAttribute('aria-hidden', 'true');
      createPixelDigit(svg)(digit);
      const button = element('button', { type: 'button', class: 'quick-digit', id: `example-${digit}`, disabled: true, 'aria-label': text.t('examples.digit', { digit }) }, svg);
      button.addEventListener('click', () => this.next(digit));
      byId('quick-digits').append(button);
      return { digit, button };
    });
    this.dialog = byId('gallery-dialog');
    byId('gallery-open').addEventListener('click', () => {
      this.dialog.showModal();
      this.resetTabStop();
    });
    byId('gallery-filter').addEventListener('change', () => this.filter());
  }

  fill(samples) {
    const { t } = this.text;
    this.samples = samples;
    byId('gallery-grid').replaceChildren(...samples.map((sample) => {
      const held = sample.split === 'validation';
      const button = element('button', {
        type: 'button', class: `example${held ? ' held' : ''}`, 'data-id': sample.id, 'data-split': sample.split, 'aria-pressed': 'false',
        'aria-label': t(held ? 'examples.held' : 'examples.known', { digit: sample.label, number: sample.variant + 1 }),
      }, element('img', { src: `/${sample.file}`, width: 16, height: 16, alt: '', loading: 'lazy' }));
      button.addEventListener('click', () => {
        this.dialog.close();
        this.onPick(sample);
      });
      return element('li', {}, button);
    }));
    this.resetTabStop = bindGridKeys(byId('gallery-grid'));
    for (const { button } of this.quick) button.disabled = false;
    byId('gallery-open').disabled = false;
  }

  filter() {
    const split = byId('gallery-filter').value;
    byId('gallery-grid').dataset.show = split;
    for (const button of byId('gallery-grid').querySelectorAll('button')) {
      button.parentElement.hidden = split !== 'all' && button.dataset.split !== split;
    }
    this.resetTabStop();
  }

  next(digit) {
    const variants = this.samples.filter(({ label }) => label === digit);
    const index = variants.findIndex(({ id }) => id === this.current?.id);
    this.onPick(variants[(index + 1) % variants.length]);
  }

  mark(sample) {
    this.current = sample;
    for (const { digit, button } of this.quick) press(button, sample?.label === digit);
    for (const button of byId('gallery-grid').querySelectorAll('button')) press(button, button.dataset.id === sample?.id);
  }
}
