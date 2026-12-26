const FONT = '"Golos Text", system-ui, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Consolas, monospace';

/** The colours of the theme as the style sheet names them. */
export function readColors() {
  const style = getComputedStyle(document.documentElement);
  return Object.fromEntries(['paper', 'line', 'ink', 'ink-soft', 'plus', 'minus'].map((name) => [name, style.getPropertyValue(`--${name}`).trim()]));
}

/**
 * A canvas that follows its size and the theme and owns the clock of everything that moves on it.
 * Motion stops when nobody can see it: the tab is hidden, the canvas is off the screen, the reader
 * pressed "Pause" or asked the system for less motion.
 */
export class StageCanvas {
  constructor(canvas, { plate, moving, onState = () => {}, onLayout = () => {} }) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.paintPlate = plate;
    this.paintMoving = moving;
    this.onState = onState;
    this.onLayout = onLayout;
    this.plate = document.createElement('canvas');
    this.width = 0;
    this.height = 0;
    this.unit = 20;
    this.clock = 0;
    this.speed = 1;
    this.paused = false;
    this.wanted = false;
    this.visible = true;
    this.stale = true;
    this.frame = null;
    this.last = null;
    this.still = matchMedia('(prefers-reduced-motion: reduce)');
    this.colors = readColors();
    new ResizeObserver(() => this.resize()).observe(canvas);
    // A little earlier than it is really seen, so that nobody scrolls to an empty sheet.
    new IntersectionObserver((entries) => {
      this.visible = entries.at(-1).isIntersecting;
      this.wake();
    }, { rootMargin: '25% 0px' }).observe(canvas);
    document.addEventListener('visibilitychange', () => this.wake());
    this.still.addEventListener('change', () => {
      this.redraw();
      this.onState();
    });
    document.fonts?.ready.then(() => {
      if (this.width) this.onLayout();
      this.redraw();
    });
  }

  get canMove() { return !this.still.matches; }
  get isMoving() { return this.wanted && !this.paused && this.canMove && this.visible && !document.hidden; }

  /** For print there is no next frame: the browser copies the page at once. */
  refreshTheme(atOnce = false) {
    this.colors = readColors();
    this.redraw();
    if (atOnce && this.width) this.paint();
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    const ratio = Math.min(2.5, devicePixelRatio || 1);
    this.width = width;
    this.height = height;
    // The style sheet gives the canvas a font as tall as one cell of the sheet.
    this.unit = parseFloat(getComputedStyle(this.canvas).fontSize);
    this.ratio = ratio;
    for (const canvas of [this.canvas, this.plate]) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    // What stands around the picture is put in its place even while the picture itself is off the screen.
    this.onLayout();
    this.redraw();
  }

  /** The still part has changed: paint it again before the next frame. */
  redraw() {
    this.stale = true;
    this.schedule();
  }

  schedule() {
    this.frame ??= requestAnimationFrame((time) => this.tick(time));
  }

  wake() {
    this.last = null;
    this.schedule();
  }

  tick(time) {
    this.frame = null;
    // What nobody can see waits: the canvas is painted when it comes into sight.
    if (!this.width || !this.visible) return;
    if (this.isMoving) {
      if (this.last !== null) this.clock += Math.min(100, time - this.last) * this.speed;
      this.last = time;
    } else this.last = null;
    this.paint();
    if (this.isMoving) this.schedule();
  }

  paint() {
    if (this.stale) {
      this.stale = false;
      const context = this.plate.getContext('2d');
      context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
      context.clearRect(0, 0, this.width, this.height);
      this.paintPlate(context);
    }
    const { context } = this;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    context.drawImage(this.plate, 0, 0);
    context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    this.paintMoving(context, this.isMoving);
  }

  play() {
    this.wanted = true;
    this.wake();
    this.onState();
  }

  rest() {
    this.wanted = false;
    this.redraw();
    this.onState();
  }

  setPaused(paused) {
    this.paused = paused;
    this.wake();
    this.onState();
  }

  /** Where the pointer is, in the units of the picture. The page may be zoomed. */
  point(event) {
    const bounds = this.canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * this.width / (bounds.width || 1),
      y: (event.clientY - bounds.top) * this.height / (bounds.height || 1),
    };
  }

  font(size, { mono = false, weight = 400 } = {}) {
    return `${weight} ${Math.max(12, size * this.unit)}px ${mono ? MONO : FONT}`;
  }
}

/**
 * A map of numbers as cells: the colour is the sign, the density is the size against `scale`.
 * `ink` paints all cells with ink: for signals that have no sign. `strokes` cross out the cells that subtract,
 * so that a large map can be read without colours.
 */
export function paintMap(context, values, { x, y, columns, cellWidth, cellHeight = cellWidth, scale, colors, ink = false, strokes = false }) {
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (!value) continue;
    const left = x + index % columns * cellWidth;
    const top = y + Math.floor(index / columns) * cellHeight;
    context.globalAlpha = Math.min(1, Math.abs(value) / (scale || 1)) ** 0.7;
    context.fillStyle = ink ? colors.ink : value > 0 ? colors.plus : colors.minus;
    context.fillRect(left, top, cellWidth, cellHeight);
    if (strokes && value < 0) {
      context.globalAlpha = 1;
      context.strokeStyle = colors.paper;
      context.lineWidth = Math.max(1, cellWidth * 0.12);
      context.beginPath();
      context.moveTo(left, top + cellHeight);
      context.lineTo(left + cellWidth, top);
      context.stroke();
    }
  }
  context.globalAlpha = 1;
}

/** How a line shows its term: the sign by the colour and the dashes, the size by the width. Even the thinnest one is easy to see. */
export function styleLine(context, { addend, share, unit, colors }) {
  context.strokeStyle = addend > 0 ? colors.plus : colors.minus;
  context.globalAlpha = 0.74 + 0.2 * share;
  context.lineWidth = Math.max(1, (0.045 + 0.1 * share) * unit);
  context.setLineDash(addend > 0 ? [] : [0.25 * unit, 0.2 * unit]);
}

/** A share under its digit. The pale line is the whole: without it a small share looks like a stray dot. */
export function paintShare(context, { share, x, y, w, h, colors }) {
  context.fillStyle = colors.line;
  context.fillRect(x, y, w, h);
  context.fillStyle = colors.ink;
  context.fillRect(x, y, w * share, h);
}

/** One answer in a row of the picture: the digit, its bar and its percentage at the right edge. */
export function paintAnswerRow(stage, context, { digit, share, words, x, y, w }) {
  const { colors, unit: u } = stage;
  context.textBaseline = 'middle';
  context.textAlign = 'left';
  context.fillStyle = colors.ink;
  context.font = stage.font(0.8, { mono: true, weight: 700 });
  context.fillText(String(digit), x + 0.3 * u, y);
  context.fillRect(x + 1.2 * u, y - 0.2 * u, (w - 3.4 * u) * share, 0.4 * u);
  context.textAlign = 'right';
  context.fillStyle = colors['ink-soft'];
  context.font = stage.font(0.6, { mono: true });
  context.fillText(words, x + w - 0.3 * u, y);
}

export const largest = (values) => {
  let maximum = 0;
  for (const value of values) maximum = Math.max(maximum, Math.abs(value));
  return maximum;
};
