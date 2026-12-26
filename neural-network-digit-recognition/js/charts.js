import { element } from './dom.js';

const MAX_DIGITS = 10;
const SVG = 'http://www.w3.org/2000/svg';
const shape = (tag, attributes) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
};

/** Round steps for the axis: 0.25, 0.5, 1 and so on, so that the top line is above every point. */
export function niceTop(maximum, lines) {
  if (!(maximum > 0)) return 1;
  const raw = maximum / lines;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((factor) => factor * power >= raw * (1 - 1e-9)) * power;
  return step * lines;
}

/** Digits after the point that tell the lines of an axis apart: 3 for the step 0.001 and 2 for 0.25. */
export function digitsOf(step) {
  for (let digits = 0; digits < MAX_DIGITS; digits += 1) {
    const scaled = step * 10 ** digits;
    if (Math.abs(scaled - Math.round(scaled)) < 1e-6 * scaled) return digits;
  }
  return MAX_DIGITS;
}

/** Two names at the ends of their lines never touch each other or the upper edge. */
export function separate(places, gap) {
  if (places.length !== 2 || Math.abs(places[0] - places[1]) >= gap) return places;
  const middle = Math.max((places[0] + places[1]) / 2, gap * 1.1);
  return places[0] <= places[1] ? [middle - gap / 2, middle + gap / 2] : [middle + gap / 2, middle - gap / 2];
}

/**
 * A line chart on the squared paper of the page: a cell across is an epoch while they fit, a cell up is one
 * line of the axis. The two charts of the log share the pointer, so the same epoch is read in both.
 */
export class EpochChart {
  constructor(host, { lines, top, format, describe, onHover }) {
    Object.assign(this, { host, lines, top, format, describe, onHover });
    this.svg = shape('svg', { class: 'chart', role: 'img' });
    this.tip = element('p', { class: 'chart-tip', hidden: true });
    host.append(this.svg, this.tip);
    this.svg.addEventListener('pointermove', (event) => {
      if (!this.epochs?.length) return;
      const x = (event.clientX - this.svg.getBoundingClientRect().left - this.left) / this.pitch;
      this.onHover(Math.min(this.epochs.length - 1, Math.max(0, Math.round(x))));
    });
    this.svg.addEventListener('pointerleave', () => this.onHover(null));
    new ResizeObserver(() => this.paint()).observe(host);
  }

  update({ epochs, series, label }) {
    this.epochs = epochs;
    this.series = series;
    this.label = label;
    this.paint();
  }

  paint() {
    // The pointer has not moved, but the epoch under it may be another one now.
    this.tip.hidden = true;
    const { svg, host, lines, epochs, series } = this;
    const width = host.clientWidth;
    if (!width || !epochs) return;
    const u = parseFloat(getComputedStyle(svg).fontSize);
    const height = (lines + 2) * u;
    const top = this.top ?? niceTop(Math.max(...series.flatMap(({ values }) => values), 0), lines);
    this.left = 3 * u;
    const room = series.some(({ name }) => name) ? 6 * u : u;
    this.pitch = epochs.length > 1 ? Math.min(u, (width - this.left - room) / (epochs.length - 1)) : u;
    const x = (index) => this.left + index * this.pitch;
    const y = (value) => (lines + 0.5 - value / top * lines) * u;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('height', height);
    svg.setAttribute('aria-label', this.label);
    svg.replaceChildren();
    const text = (words, attributes) => {
      const node = shape('text', attributes);
      node.textContent = words;
      svg.append(node);
    };
    const digits = digitsOf(2 * top / lines);
    for (let line = 0; line <= lines; line += 2) {
      const value = top * line / lines;
      text(this.format(value, digits), { x: this.left - 0.5 * u, y: y(value), class: 'tick', 'text-anchor': 'end', 'dominant-baseline': 'middle' });
    }
    svg.append(shape('path', { d: `M${this.left} ${y(top)}V${y(0)}H${Math.max(x(11), x(epochs.length - 1))}`, class: 'axis' }));
    const every = Math.max(1, Math.ceil(3.2 * u / this.pitch / 5) * 5);
    epochs.forEach((epoch, index) => {
      if (index === 0 || (index + 1) % every === 0) text(String(epoch), { x: x(index), y: y(0) + 1.1 * u, class: 'tick', 'text-anchor': 'middle' });
    });
    const ends = separate(series.map(({ values }) => y(values.at(-1) ?? 0)), u);
    series.forEach(({ name, values, dashed }, number) => {
      if (!values.length) return;
      svg.append(shape('path', { d: values.map((value, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join(''), class: `curve${dashed ? ' dashed' : ''}` }));
      svg.append(shape('circle', { cx: x(values.length - 1), cy: y(values.at(-1)), r: 0.2 * u, class: 'end' }));
      if (name) text(name, { x: x(values.length - 1) + 0.6 * u, y: ends[number], class: 'name', 'dominant-baseline': 'middle' });
    });
    this.cursor = shape('path', { class: 'cursor', visibility: 'hidden' });
    svg.append(this.cursor);
    this.scale = { x, y, u };
  }

  /** Shows one epoch, or none. */
  point(index) {
    if (!this.cursor) return;
    const on = index !== null && index < this.epochs.length;
    this.cursor.setAttribute('visibility', on ? 'visible' : 'hidden');
    this.tip.hidden = !on;
    if (!on) return;
    const { x, y, u } = this.scale;
    this.cursor.setAttribute('d', `M${x(index)} ${y(this.top ?? 0) - (this.top ? 0 : this.lines * u)}V${y(0)}`);
    this.tip.textContent = this.describe(index);
    const place = x(index) + 0.6 * u;
    this.tip.style.left = `${Math.min(place, this.host.clientWidth - this.tip.offsetWidth)}px`;
  }
}
