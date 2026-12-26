import { DISPLAY_DIGITS } from '/shared/classes.js';
import { cellOf, explainScore, fitSelection, flatCell, flatIndex, mapOf, mostActive, STAGES, tensorOf, windowOf } from './cnn-math.js';
import { press } from './dom.js';
import { fixed } from './format.js';
import { strongest } from './network-math.js';
import { largest, paintAnswerRow, paintMap, paintShare, StageCanvas, styleLine } from './stage-canvas.js';

const CELL_MS = 620;
const EMPTY_CELL_MS = 45;
/** The last gap holds twenty lines that run into one point, so it is wider than the others. */
const LAST_GAP = 1.6;
/** Narrower than this, in cells of the sheet, there is no room for the full names of the stages and for the sizes under them. */
const ROOM_FOR_NAMES = 27;
const ROOM_FOR_SIZES = 20;

/** Where the maps of every stage stand. On a wide sheet small maps are drawn larger, so that they can be read. */
export function placeCnn({ width, height, unit: u, rows = null }) {
  const W = width / u;
  const wide = W >= ROOM_FOR_NAMES;
  const pitch = (height / u - 0.4) / 8;
  const size = wide ? { input: 5.6, conv1: 2.4, pool1: 2, conv2: 2, pool2: 1.6 } : { input: W < 22 ? 3.2 : 4, conv1: 2.2, pool1: 1.3, conv2: 1.3, pool2: 0.9 };
  const inner = wide ? 0.35 : 0.2;
  const answers = rows ? 0 : wide ? 5.2 : 1.2;
  const taken = size.input + size.conv1 + size.pool1 + 2 * size.conv2 + 2 * size.pool2 + 2 * inner + 0.5 + answers;
  const span = Math.min(W, taken + (5 + LAST_GAP) * 4);
  const gap = (span - taken) / (5 + LAST_GAP);
  let x = (W - span) / 2;
  const stages = {};
  const column = (stage, columns, count, shape) => {
    const side = size[stage];
    stages[stage] = {
      x: x * u, w: (columns * side + (columns - 1) * inner) * u, shape,
      maps: Array.from({ length: count }, (_, index) => ({
        x: (x + Math.floor(index / 8) * (side + inner)) * u,
        y: (0.2 + (count === 1 ? (8 * pitch - side) / 2 : index % 8 * pitch + (pitch - side) / 2)) * u,
        side: side * u, cell: side * u / shape,
      })),
    };
    x += columns * side + (columns - 1) * inner + gap;
  };
  column('input', 1, 1, 16);
  column('conv1', 1, 8, 16);
  column('pool1', 1, 8, 8);
  column('conv2', 2, 16, 8);
  column('pool2', 2, 16, 4);
  stages.flat = { x: x * u, w: 0.5 * u, y: 0.2 * u, h: 8 * pitch * u, step: 8 * pitch * u / 256 };
  x = rows ? W : x + 0.5 + LAST_GAP * gap;
  stages.output = {
    x: x * u, w: answers * u, own: !rows,
    rows: DISPLAY_DIGITS.map((digit, row) => ({ digit, y: rows ? rows[row] : (0.2 + (row + 0.5) * 8 * pitch / 10) * u })),
  };
  return stages;
}

/**
 * Puts the labels as near to their columns as they can stand in one line: in the same order, `gap` apart, inside the width.
 * Returns their left edges.
 */
export function spreadLabels(labels, width, gap) {
  // Counted from the place it would have if all labels stood close together, a label may not be to the left of the one before it.
  // Those that would be share their middle place.
  const groups = [];
  let before = 0;
  for (const { center, size } of labels) {
    let group = { sum: center - size / 2 - before, count: 1 };
    while (groups.length && groups.at(-1).sum / groups.at(-1).count > group.sum / group.count) {
      const last = groups.pop();
      group = { sum: last.sum + group.sum, count: last.count + group.count };
    }
    groups.push(group);
    before += size + gap;
  }
  const spare = Math.max(0, width - before + gap);
  const shifts = groups.flatMap(({ sum, count }) => Array(count).fill(Math.min(spare, Math.max(0, sum / count))));
  before = 0;
  return labels.map(({ size }, index) => {
    const left = shifts[index] + before;
    before += size + gap;
    return left;
  });
}

/** The picture of the convolutional network: all maps at once, and a window that walks over the chosen one. */
export class CnnView {
  constructor({ canvas, stagesHost, text, getRows, onSelect, onState }) {
    this.canvas = canvas;
    this.stagesHost = stagesHost;
    this.text = text;
    this.getRows = getRows;
    this.onSelect = onSelect;
    this.result = null;
    /** Before the first answer there is no cell worth looking at. */
    this.chosen = false;
    this.selection = { stage: 'conv1', map: 0, y: 7, x: 7, channel: 0, digit: 5, source: 0 };
    this.elapsed = 0;
    this.lastClock = 0;
    this.stage = new StageCanvas(canvas, {
      onState, onLayout: () => this.placeNames(this.layOut()),
      plate: (context) => this.paintPlate(context), moving: (context, moves) => this.paintWindow(context, moves),
    });
    this.buttons = STAGES.map((stage) => {
      const button = stagesHost.querySelector(`[data-stage="${stage}"]`);
      button.addEventListener('click', () => this.openStage(stage));
      return { stage, button };
    });
    canvas.addEventListener('pointermove', (event) => { canvas.style.cursor = this.hit(this.stage.point(event)) ? 'pointer' : 'default'; });
    canvas.addEventListener('click', (event) => {
      const hit = this.hit(this.stage.point(event));
      if (hit) this.choose(hit, { byHand: true });
    });
  }

  update({ result }) {
    this.result = result;
    if (result) {
      this.selection = fitSelection(this.chosen ? this.selection : this.openingOf('conv1'), result.trace);
      this.chosen = true;
    }
    for (const { stage, button } of this.buttons) {
      press(button, stage === this.selection.stage);
      button.disabled = !result;
    }
    this.stage.redraw();
  }

  openStage(stage) {
    if (!this.result) return;
    this.elapsed = 0;
    this.choose(this.openingOf(stage));
  }

  /** A stage opens on its most active cell: an empty corner explains nothing. */
  openingOf(stage) {
    const { trace } = this.result;
    const tensor = tensorOf(trace, stage);
    const { map, y, x } = tensor ? mostActive(tensor) : this.selection;
    const next = { ...this.selection, stage, map, y, x };
    if (stage === 'conv2') next.channel = this.busiestChannel(next);
    if (stage === 'output') Object.assign(next, { digit: this.result.prediction, source: this.mainSource(this.result.prediction) });
    return next;
  }

  busiestChannel({ y, x }) {
    const input = this.result.trace.pool1.output;
    const sums = Array.from({ length: 8 }, (_, channel) => {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (y + dy >= 0 && y + dy < 8 && x + dx >= 0 && x + dx < 8) sum += cellOf(input, y + dy, x + dx, channel);
        }
      }
      return sum;
    });
    return sums.indexOf(Math.max(...sums));
  }

  /** The number that adds the most to the score of a digit. */
  mainSource(digit) {
    return strongest(explainScore(this.result.trace, digit).links, 1)[0]?.source ?? 0;
  }

  choose(change, { byHand = false } = {}) {
    if (!this.result) return;
    const source = change.stage === 'output' && change.source === undefined ? { source: this.mainSource(change.digit) } : {};
    this.selection = fitSelection({ ...this.selection, ...change, ...source }, this.result.trace);
    if (byHand) this.stage.setPaused(true);
    this.update({ result: this.result });
    this.onSelect(this.selection);
  }

  layOut() {
    const { width, height, unit } = this.stage;
    this.place = placeCnn({ width, height, unit, rows: this.getRows() });
    return this.place;
  }

  paintPlate(context) {
    const { unit, colors } = this.stage;
    const place = this.layOut();
    if (this.result) this.paintScoreLines(context, place);
    for (const stage of ['input', 'conv1', 'pool1', 'conv2', 'pool2']) {
      const tensor = this.result && tensorOf(this.result.trace, stage);
      const scale = tensor ? largest(tensor.data) : 1;
      place[stage].maps.forEach((map, index) => {
        context.fillStyle = colors.paper;
        context.fillRect(map.x, map.y, map.side, map.side);
        if (tensor) paintMap(context, mapOf(tensor, index), { x: map.x, y: map.y, columns: place[stage].shape, cellWidth: map.cell, scale, colors, ink: true });
        const active = stage === this.selection.stage && index === this.selection.map;
        context.strokeStyle = active || stage === 'input' ? colors.ink : colors.line;
        context.lineWidth = active ? 0.12 * unit : 1;
        context.strokeRect(map.x, map.y, map.side, map.side);
      });
    }
    this.paintFlat(context, place);
    if (place.output.own) this.paintAnswers(context, place);
  }

  /** The names of the stages stand over their columns; the last one ends where the picture ends. */
  placeNames(place) {
    const { width, unit } = this.stage;
    const gap = 0.1 * unit;
    const look = this.stagesHost.classList;
    look.toggle('brief-names', width / unit < ROOM_FOR_NAMES);
    look.toggle('no-sizes', width / unit < ROOM_FOR_SIZES);
    // The text can be large beside the picture, as it is with Zoom: then the names give up their long forms and their sizes.
    const tooLong = () => this.buttons.reduce((sum, { button }) => sum + button.offsetWidth + gap, -gap) > width;
    if (tooLong()) look.add('brief-names');
    if (tooLong()) look.add('no-sizes');
    const labels = this.buttons.map(({ stage, button }) => {
      const size = button.offsetWidth;
      const { x, w } = place[stage];
      return { size, center: stage === 'output' ? width - size / 2 : x + w / 2 };
    });
    look.add('placed');
    spreadLabels(labels, width, gap).forEach((left, index) => { this.buttons[index].button.style.left = `${Math.round(left)}px`; });
  }

  paintFlat(context, { flat }) {
    const { colors } = this.stage;
    context.fillStyle = colors.paper;
    context.fillRect(flat.x, flat.y, flat.w, flat.h);
    if (this.result) {
      const values = this.result.trace.flat;
      paintMap(context, values, { x: flat.x, y: flat.y, columns: 1, cellWidth: flat.w, cellHeight: flat.step, scale: largest(values), colors, ink: true });
    }
    context.strokeStyle = this.selection.stage === 'flat' ? colors.ink : colors.line;
    context.lineWidth = 1;
    context.strokeRect(flat.x, flat.y, flat.w, flat.h);
  }

  /** The twenty largest addends of the chosen digit, from the row of 256 numbers to the answer. */
  paintScoreLines(context, { flat, output }) {
    const { colors, unit } = this.stage;
    const digit = this.selection.stage === 'output' ? this.selection.digit : this.result.prediction;
    const links = strongest(explainScore(this.result.trace, digit).links, 20);
    const y1 = output.rows.find((row) => row.digit === digit).y;
    const [x0, x1] = [flat.x + flat.w, output.x];
    const bend = (x1 - x0) * 0.45;
    for (const { source, addend } of links) {
      const y0 = flat.y + (source + 0.5) * flat.step;
      styleLine(context, { addend, share: Math.abs(addend) / Math.abs(links[0].addend), unit, colors });
      context.beginPath();
      context.moveTo(x0, y0);
      context.bezierCurveTo(x0 + bend, y0, x1 - bend, y1, x1, y1);
      context.stroke();
    }
    context.setLineDash([]);
    context.globalAlpha = 1;
    if (!output.own) {
      context.fillStyle = colors.ink;
      context.fillRect(x1 - 0.15 * unit, y1 - 0.4 * unit, 0.15 * unit, 0.8 * unit);
    }
  }

  paintAnswers(context, { output }) {
    const { colors, unit: u } = this.stage;
    for (const { digit, y } of output.rows) {
      const share = this.result?.probabilities[digit] ?? 0;
      if (output.w > 3 * u) paintAnswerRow(this.stage, context, { digit, share, words: this.result ? this.text.percent(share, 0) : '', x: output.x, y, w: output.w });
      else {
        context.fillStyle = colors.ink;
        context.textBaseline = 'middle';
        context.textAlign = 'left';
        context.font = this.stage.font(0.8, { mono: true, weight: 700 });
        context.fillText(String(digit), output.x + 0.2 * u, y);
        paintShare(context, { share, x: output.x + 0.15 * u, y: y + 0.5 * u, w: output.w - 0.3 * u, h: 0.14 * u, colors });
      }
      if (this.selection.stage === 'output' && digit === this.selection.digit) {
        context.strokeStyle = colors.ink;
        context.lineWidth = 1;
        context.strokeRect(output.x + 0.5, y - 0.75 * u, Math.max(output.w, u) - 1, 1.5 * u);
      }
    }
  }

  /** The window on the maps before the chosen one, the cell it fills and two lines between them. */
  paintWindow(context, moves) {
    if (moves) this.walk();
    else this.lastClock = this.stage.clock;
    if (!this.result || !this.place) return;
    const { colors, unit } = this.stage;
    const { selection, place } = this;
    const { stage, map, y, x } = selection;
    context.strokeStyle = colors.ink;
    context.lineWidth = 0.1 * unit;
    let target;
    if (stage === 'output') {
      const { flat } = place;
      context.strokeRect(flat.x - 3, flat.y + selection.source * flat.step - 1.5, flat.w + 6, flat.step + 3);
      return;
    }
    if (stage === 'flat') {
      const { flat } = place;
      target = { x: flat.x - 2, y: flat.y + flatIndex(selection) * flat.step - 1.5, w: flat.w + 4, h: flat.step + 3 };
    } else {
      const box = place[stage].maps[map];
      target = { x: box.x + x * box.cell, y: box.y + y * box.cell, w: box.cell, h: box.cell };
    }
    context.strokeRect(target.x, target.y, target.w, target.h);
    const window = windowOf(selection);
    if (!window) return;
    for (const index of window.maps) {
      const box = place[window.from].maps[index];
      const frame = { x: box.x + window.x * box.cell, y: box.y + window.y * box.cell, side: window.size * box.cell };
      const lone = window.maps.length === 1 || index === selection.channel;
      context.globalAlpha = lone ? 1 : 0.35;
      context.lineWidth = (lone ? 0.1 : 0.05) * unit;
      context.strokeRect(frame.x, frame.y, frame.side, frame.side);
      context.lineWidth = 0.05 * unit;
      context.globalAlpha = lone ? 0.7 : 0.2;
      context.beginPath();
      context.moveTo(frame.x + frame.side, frame.y);
      context.lineTo(target.x, target.y);
      context.moveTo(frame.x + frame.side, frame.y + frame.side);
      context.lineTo(target.x, target.y + target.h);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  /** The window goes on to the next cell. It hurries through empty cells and stops where something is found. */
  walk() {
    const passed = this.stage.clock - this.lastClock;
    this.lastClock = this.stage.clock;
    if (!this.result) return;
    this.elapsed += Math.max(0, passed);
    let moved = false;
    for (let steps = 0; steps < 64 && this.elapsed >= this.timeHere(); steps += 1) {
      this.elapsed -= this.timeHere();
      this.selection = this.nextCell();
      moved = true;
    }
    if (moved) this.onSelect(this.selection);
  }

  timeHere() {
    const { stage, map, y, x, digit, source } = this.selection;
    const { trace } = this.result;
    const value = stage === 'output' ? trace.flat[source] * trace.parameters.dense.weights[digit * 256 + source] : cellOf(tensorOf(trace, stage), y, x, map);
    return value ? CELL_MS : EMPTY_CELL_MS;
  }

  nextCell() {
    const { selection } = this;
    if (selection.stage === 'output') return { ...selection, source: (selection.source + 1) % 256 };
    const [height, width] = tensorOf(this.result.trace, selection.stage).shape;
    const next = (selection.y * width + selection.x + 1) % (height * width);
    return { ...selection, y: Math.floor(next / width), x: next % width };
  }

  hit({ x, y }) {
    if (!this.place || !this.result) return null;
    for (const stage of ['input', 'conv1', 'pool1', 'conv2', 'pool2']) {
      const map = this.place[stage].maps.findIndex((box) => x >= box.x && x < box.x + box.side && y >= box.y && y < box.y + box.side);
      if (map >= 0) {
        const box = this.place[stage].maps[map];
        return { stage, map, x: Math.floor((x - box.x) / box.cell), y: Math.floor((y - box.y) / box.cell) };
      }
    }
    const { flat, output } = this.place;
    if (x >= flat.x - 4 && x < flat.x + flat.w + 4 && y >= flat.y && y < flat.y + flat.h) {
      return { stage: 'flat', ...flatCell(Math.floor((y - flat.y) / flat.step)) };
    }
    if (output.own && x >= output.x) {
      const row = output.rows.find((item) => Math.abs(item.y - y) < 0.75 * this.stage.unit);
      return row ? { stage: 'output', digit: row.digit } : null;
    }
    return null;
  }

  /** One line about the picture for the caption under it. */
  caption() {
    if (!this.result) return '';
    const { t } = this.text;
    const { stage, map, y, x, digit, source } = this.selection;
    const where = { map: map + 1, row: y + 1, column: x + 1, digit, source: source + 1 };
    const tensor = tensorOf(this.result.trace, stage);
    return t(`cnn.at.${stage}`, { ...where, value: fixed(tensor ? cellOf(tensor, y, x, map) : this.result.probabilities[digit], 4) });
  }
}
