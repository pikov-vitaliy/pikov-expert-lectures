import { normalizePixels } from '/shared/image.js';
import { readPicture, toGray } from '/shared/upload.js';
import { hasDrawableInput } from './lab-state.js';
import { LabError } from './lab-error.js';
import { rasterize } from './rasterize.js';

const SHEET = 256;
const PEN = 22;
const CELL = SHEET / 16;
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const UNDO_LIMIT = 60;
const FILE_LIMIT_MB = 10;

/**
 * The sheet the digit comes from: strokes of the pen, an example of the set or a picture from a file.
 * The sheet and the input of the network are two different things. The input 16×16 is computed from
 * the sheet and is never drawn back into it, so a drawing can be continued at any moment.
 */
export class InputController {
  constructor({ canvas, onChange, onError }) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    this.onChange = onChange;
    this.onError = onError;
    this.sheets = 0;
    this.sheet = this.blank();
    this.past = [];
    this.version = 0;
    this.cached = null;
    this.stroke = null;
    /** The cell the keys have moved the pen to. It is shown only to those who use the keys. */
    this.pen = { x: 7, y: 7, shown: false };
    this.loading = 0;
    /** The last chosen picture is still being read. */
    this.reading = false;
    const hidden = document.createElement('canvas');
    hidden.width = SHEET;
    hidden.height = SHEET;
    this.hidden = hidden.getContext('2d', { willReadFrequently: true });
    this.bindPen();
    this.bindKeys();
    new ResizeObserver(() => this.paint()).observe(canvas);
  }

  blank() { return { kind: 'strokes', strokes: [], number: ++this.sheets }; }

  /** The example on the sheet, while nobody has drawn over it. */
  get sample() { return this.sheet.kind === 'sample' ? this.sheet.sample : null; }
  get isEmpty() { return this.sheet.kind === 'strokes' && this.sheet.strokes.length === 0; }
  get canUndo() { return this.past.length > 0; }

  /** What the network gets: 256 numbers from 0 to 1. */
  get pixels() {
    this.cached ??= this.readSheet();
    return this.cached;
  }

  readSheet() {
    if (this.sheet.kind === 'sample') return Float32Array.from(this.sheet.sample.input);
    if (this.sheet.kind === 'picture') return Float32Array.from(this.sheet.pixels);
    const { hidden } = this;
    hidden.fillStyle = '#000000';
    hidden.fillRect(0, 0, SHEET, SHEET);
    drawStrokes(hidden, this.sheet.strokes, 1, '#ffffff');
    return normalizePixels(toGray(hidden.getImageData(0, 0, SHEET, SHEET).data, SHEET * SHEET), SHEET, SHEET);
  }

  /** The picture and where it came from change together: nobody ever sees a new picture with an old label. */
  place(sheet, { keep = true } = {}) {
    if (keep && !(this.isEmpty && !this.past.length)) this.past = [...this.past, this.sheet].slice(-UNDO_LIMIT);
    this.sheet = { number: ++this.sheets, ...sheet };
    this.touch();
  }

  touch() {
    this.version += 1;
    this.cached = null;
    this.paint();
    this.onChange();
  }

  showSample(sample, options) { this.place({ kind: 'sample', sample }, options); }

  clear() {
    if (!this.isEmpty) this.place(this.blank());
  }

  undo() {
    if (!this.past.length) return;
    this.stroke = null;
    this.sheet = this.past.at(-1);
    this.past = this.past.slice(0, -1);
    this.touch();
  }

  bindPen() {
    const { canvas } = this;
    const point = (event) => {
      const bounds = canvas.getBoundingClientRect();
      const on = (value) => Math.round(Math.min(SHEET, Math.max(0, value)) * 10) / 10;
      return [on((event.clientX - bounds.left) * SHEET / bounds.width), on((event.clientY - bounds.top) * SHEET / bounds.height)];
    };
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.stroke) return;
      event.preventDefault();
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
      this.pen.shown = false;
      this.startStroke(point(event), event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (this.stroke?.pointer !== event.pointerId) return;
      const events = event.getCoalescedEvents?.() ?? [];
      this.extendStroke((events.length ? events : [event]).map(point));
    });
    for (const name of ['pointerup', 'pointercancel']) {
      canvas.addEventListener(name, (event) => {
        if (this.stroke?.pointer === event.pointerId) this.stroke = null;
      });
    }
  }

  /** Arrows move the pen by a cell, with Shift they draw a line, Space and Enter put a dot. */
  bindKeys() {
    const { canvas, pen } = this;
    const point = () => [(pen.x + 0.5) * CELL, (pen.y + 0.5) * CELL];
    const showPen = (shown) => {
      if (pen.shown === shown) return;
      pen.shown = shown;
      this.paint();
    };
    canvas.addEventListener('keydown', (event) => {
      const arrow = ARROWS[event.key];
      const dot = event.key === ' ' || event.key === 'Enter';
      // A line that is being drawn with the mouse goes on; Ctrl+Z and the like belong to the page.
      if (!(arrow || dot) || event.ctrlKey || event.altKey || event.metaKey || (this.stroke && this.stroke.pointer !== 'keys')) return;
      event.preventDefault();
      pen.shown = true;
      const from = point();
      if (arrow) [pen.x, pen.y] = [pen.x + arrow[0], pen.y + arrow[1]].map((cell) => Math.min(15, Math.max(0, cell)));
      if (arrow && event.shiftKey) {
        if (!this.stroke) this.startStroke(from, 'keys');
        this.extendStroke([point()]);
        return;
      }
      this.stroke = null;
      if (dot && !event.repeat) {
        this.startStroke(from, 'keys');
        this.stroke = null;
      } else this.paint();
    });
    canvas.addEventListener('keyup', (event) => { if (event.key === 'Shift' && this.stroke?.pointer === 'keys') this.stroke = null; });
    canvas.addEventListener('focus', () => showPen(canvas.matches(':focus-visible')));
    canvas.addEventListener('blur', () => {
      if (this.stroke?.pointer === 'keys') this.stroke = null;
      showPen(false);
    });
  }

  /** A line over an example or a photo starts a new sheet: those are not strokes and cannot be continued. */
  startStroke(point, pointer) {
    this.stroke = { pointer, points: [point] };
    const { kind, strokes, number } = this.sheet;
    const more = kind === 'strokes' && strokes.length;
    this.place({ kind: 'strokes', strokes: [...(more ? strokes : []), this.stroke.points], ...(more && { number }) });
  }

  extendStroke(points) {
    this.stroke.points.push(...points);
    this.touch();
  }

  /** Reads a picture from a file. A picture that arrives after the sheet has changed is dropped. */
  async load(file) {
    const ticket = ++this.loading;
    this.reading = true;
    const { version } = this;
    let bitmap;
    try {
      if (!file.type.startsWith('image/')) throw new LabError('fileType');
      if (file.size > FILE_LIMIT_MB * 1024 * 1024) throw new LabError('fileTooLarge', { limit: FILE_LIMIT_MB });
      try {
        bitmap = await createImageBitmap(file);
      } catch (cause) {
        throw new LabError('fileUnreadable', { cause });
      }
      if (ticket !== this.loading || version !== this.version) return false;
      const { rgba, width, height } = rasterize(bitmap);
      const { pixels, ink } = readPicture(rgba, width, height);
      if (!hasDrawableInput(pixels)) throw new LabError('noDigitFound');
      this.place({ kind: 'picture', name: file.name, pixels, ink, width, height });
      return true;
    } catch (error) {
      if (ticket === this.loading) this.onError(error);
      return false;
    } finally {
      bitmap?.close();
      if (ticket === this.loading) this.reading = false;
    }
  }

  paint() {
    const { canvas, context, sheet } = this;
    const size = Math.round(canvas.clientWidth * Math.min(3, devicePixelRatio || 1));
    if (!size) return;
    if (canvas.width !== size) {
      canvas.width = size;
      canvas.height = size;
    }
    context.clearRect(0, 0, size, size);
    const { color: ink, backgroundColor: paper } = getComputedStyle(canvas);
    if (sheet.kind === 'strokes') drawStrokes(context, sheet.strokes, size / SHEET, ink);
    else if (sheet.kind === 'picture' && sheet.ink) drawInk(context, sheet, size, ink);
    else drawCells(context, this.pixels, size / 16, ink);
    if (this.pen.shown) drawPen(context, this.pen, size / 16, ink, paper);
  }

  /** What a visitor would be sorry to lose when the page is opened again in the other language. */
  getState() {
    const { kind, strokes, sample, name, pixels } = this.sheet;
    if (kind === 'sample') return { kind, id: sample.id };
    return kind === 'picture' ? { kind, name, pixels: Array.from(pixels) } : { kind, strokes };
  }

  setState(state, samples) {
    const point = (value) => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
    if (state?.kind === 'sample') {
      const sample = samples.find(({ id }) => id === state.id);
      if (!sample) return false;
      this.showSample(sample, { keep: false });
    } else if (state?.kind === 'picture' && Array.isArray(state.pixels) && hasDrawableInput(state.pixels)) {
      this.place({ kind: 'picture', name: String(state.name), pixels: Float32Array.from(state.pixels), ink: null }, { keep: false });
    } else if (state?.kind === 'strokes' && Array.isArray(state.strokes) &&
        state.strokes.every((stroke) => Array.isArray(stroke) && stroke.length && stroke.every(point))) {
      this.place({ kind: 'strokes', strokes: state.strokes }, { keep: false });
    } else return false;
    return true;
  }
}

function drawStrokes(context, strokes, scale, color) {
  context.strokeStyle = color;
  context.lineWidth = PEN * scale;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const points of strokes) {
    context.beginPath();
    context.moveTo(points[0][0] * scale, points[0][1] * scale);
    context.lineTo((points[0][0] + 0.01) * scale, (points[0][1] + 0.01) * scale);
    for (const [x, y] of points.slice(1)) context.lineTo(x * scale, y * scale);
    context.stroke();
  }
}

/** The frame around the cell of the pen, ink on paper, so that it is seen on a line as well as on an empty sheet. */
function drawPen(context, { x, y }, cell, ink, paper) {
  for (const [color, width] of [[paper, 0.34], [ink, 0.14]]) {
    context.strokeStyle = color;
    context.lineWidth = width * cell;
    context.lineJoin = 'miter';
    context.strokeRect((x + 0.1) * cell, (y + 0.1) * cell, 0.8 * cell, 0.8 * cell);
  }
}

function drawCells(context, pixels, cell, color) {
  context.fillStyle = color;
  pixels.forEach((value, index) => {
    context.globalAlpha = value;
    const x = Math.round(index % 16 * cell);
    const y = Math.round(Math.floor(index / 16) * cell);
    context.fillRect(x, y, Math.round((index % 16 + 1) * cell) - x, Math.round((Math.floor(index / 16) + 1) * cell) - y);
  });
  context.globalAlpha = 1;
}

/** What was taken for ink in the photo, in its own proportions. */
function drawInk(context, { ink, width, height }, size, color) {
  const mask = document.createElement('canvas');
  mask.width = width;
  mask.height = height;
  const maskContext = mask.getContext('2d');
  const image = maskContext.createImageData(width, height);
  ink.forEach((value, index) => { image.data[index * 4 + 3] = Math.round(value * 255); });
  maskContext.putImageData(image, 0, 0);
  maskContext.globalCompositeOperation = 'source-in';
  maskContext.fillStyle = color;
  maskContext.fillRect(0, 0, width, height);
  const scale = size / Math.max(width, height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(mask, (size - width * scale) / 2, (size - height * scale) / 2, width * scale, height * scale);
}
