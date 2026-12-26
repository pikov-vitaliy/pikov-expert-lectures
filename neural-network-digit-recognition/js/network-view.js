import { DISPLAY_DIGITS } from '/shared/classes.js';
import { explainNeuron, tracePath } from './network-math.js';
import { fixed } from './format.js';
import { largest, paintAnswerRow, paintMap, paintShare, StageCanvas, styleLine } from './stage-canvas.js';

const SIZES = [256, 16, 12, 10];
const PERIOD = 3600;
/** When the signal crosses each layer of links, as shares of the period. The rest is a pause. */
const WAVES = { 1: [0, 0.26], 2: [0.29, 0.53], 3: [0.56, 0.8] };

/**
 * Where everything stands. The signal goes from left to right, and on a narrow screen from top to bottom.
 * `rows` are the heights of the ten answers when they stand right next to the picture: then the lines
 * run straight into them. Otherwise the picture has its own ten answers.
 */
export function placeNetwork({ width, height, unit: u, rows = null }) {
  const W = width / u;
  const H = height / u;
  return !rows && W < 22 ? placeDown(W, H, u) : placeAcross(W, H, u, rows);
}

function node(u, { x, y, w, h, columns, cells, bar }) {
  const rows = cells / columns;
  return {
    x: x * u, y: y * u, w: w * u, h: h * u, columns, cellWidth: w * u / columns, cellHeight: h * u / rows,
    bar: { x: bar.x * u, y: bar.y * u, w: bar.w * u, h: bar.h * u },
  };
}

function placeAcross(W, H, u, rows) {
  const span = rows ? W : Math.min(W, 42);
  const left = (W - span) / 2;
  const input = span >= 28 ? 6.4 : span >= 22 ? 4.8 : 4;
  const answers = rows ? 0 : 5;
  const free = span - input - 5.9 - 1 - answers;
  const body = H - 1;
  const x1 = left + input + free * 0.28;
  const x2 = x1 + 5.9 + free * 0.32;
  const x3 = rows ? W : x2 + 1 + free * 0.4;
  const pitch = body / 8;
  const layer1 = Array.from({ length: 16 }, (_, index) => {
    const x = x1 + Math.floor(index / 8) * 3.2;
    const y = 1 + index % 8 * pitch + (pitch - 2.4) / 2;
    return node(u, { x, y, w: 2.4, h: 2.4, columns: 16, cells: 256, bar: { x: x + 2.5, y, w: 0.2, h: 2.4 } });
  });
  const layer2 = Array.from({ length: 12 }, (_, index) => {
    const y = 1 + index * body / 12 + (body / 12 - 1.44) / 2;
    return node(u, { x: x2, y, w: 0.7, h: 1.44, columns: 2, cells: 16, bar: { x: x2 + 0.8, y, w: 0.2, h: 1.44 } });
  });
  const layer3 = Array.from({ length: 10 }, (_, digit) => {
    const row = DISPLAY_DIGITS.indexOf(digit);
    const y = rows ? rows[row] / u : 1 + (row + 0.5) * body / 10;
    return { x: x3 * u, y: (y - 0.75) * u, w: answers * u, h: 1.5 * u };
  });
  const middle = (item) => item.y + item.h / 2;
  for (const item of layer1) Object.assign(item, { in: [item.x, middle(item)], out: [item.bar.x + item.bar.w, middle(item)] });
  for (const item of layer2) Object.assign(item, { in: [item.x, middle(item)], out: [item.bar.x + item.bar.w, middle(item)] });
  for (const item of layer3) Object.assign(item, { in: [item.x, middle(item)] });
  return {
    flow: 'x', ownAnswers: !rows, nodes: [null, layer1, layer2, layer3],
    input: { x: left * u, y: (1 + (body - input) / 2) * u, size: input * u, cell: input * u / 16 },
    captions: [
      { x: (left + input / 2) * u, y: (1 + (body - input) / 2 - 0.4) * u, align: 'center' },
      { x: (x1 + 2.95) * u, y: 0.7 * u, align: 'center' },
      { x: (x2 + 0.5) * u, y: 0.7 * u, align: 'center' },
      { x: (x3 + 2.5) * u, y: 0.7 * u, align: 'center' },
    ],
  };
}

function placeDown(W, H, u) {
  const input = 5;
  const gap = (H - 1 - input - 5 - 1.1 - 1.7) / 3;
  const y1 = 1 + input + gap;
  const y2 = y1 + 5 + gap;
  const y3 = y2 + 1.1 + gap;
  const layer1 = Array.from({ length: 16 }, (_, index) => {
    const x = index % 8 * W / 8 + (W / 8 - 2) / 2;
    const y = y1 + Math.floor(index / 8) * 2.6;
    return node(u, { x, y, w: 2, h: 2, columns: 16, cells: 256, bar: { x, y: y + 2.1, w: 2, h: 0.2 } });
  });
  const layer2 = Array.from({ length: 12 }, (_, index) => {
    const x = index * W / 12 + (W / 12 - 1.2) / 2;
    return node(u, { x, y: y2, w: 1.2, h: 0.7, columns: 8, cells: 16, bar: { x, y: y2 + 0.8, w: 1.2, h: 0.2 } });
  });
  const layer3 = Array.from({ length: 10 }, (_, digit) => {
    const x = (DISPLAY_DIGITS.indexOf(digit) + 0.5) * W / 10;
    return { x: (x - 0.75) * u, y: y3 * u, w: 1.5 * u, h: 1.7 * u };
  });
  const middle = (item) => item.x + item.w / 2;
  for (const item of layer1) Object.assign(item, { in: [middle(item), item.y], out: [middle(item), item.bar.y + item.bar.h] });
  for (const item of layer2) Object.assign(item, { in: [middle(item), item.y], out: [middle(item), item.bar.y + item.bar.h] });
  for (const item of layer3) Object.assign(item, { in: [middle(item), item.y] });
  return {
    flow: 'y', ownAnswers: true, nodes: [null, layer1, layer2, layer3],
    input: { x: (W - input) / 2 * u, y: u, size: input * u, cell: input * u / 16 },
    captions: [
      { x: W / 2 * u, y: 0.65 * u, align: 'center' },
      { x: 0, y: (y1 - 0.45) * u, align: 'left' }, { x: 0, y: (y2 - 0.45) * u, align: 'left' }, { x: 0, y: (y3 - 0.45) * u, align: 'left' },
    ],
  };
}

/** A curve that leaves and enters along the flow of the signal. */
function curve(flow, [x0, y0], [x1, y1]) {
  const bend = flow === 'x' ? (x1 - x0) * 0.45 : (y1 - y0) * 0.45;
  return flow === 'x' ? [x0, y0, x0 + bend, y0, x1 - bend, y1, x1, y1] : [x0, y0, x0, y0 + bend, x1, y1 - bend, x1, y1];
}

function pointOn(line, t) {
  const s = 1 - t;
  const [a, b, c, d] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
  return [a * line[0] + b * line[2] + c * line[4] + d * line[6], a * line[1] + b * line[3] + c * line[5] + d * line[7]];
}

/** The picture of the fully connected network: what every neuron adds up and what stands behind one of them. */
export class NetworkView {
  constructor({ canvas, loupe, text, getRows, onSelect, onState }) {
    this.text = text;
    this.canvas = canvas;
    this.loupe = loupe;
    this.getRows = getRows;
    this.onSelect = onSelect;
    this.network = null;
    this.result = null;
    this.selection = { layer: 3, index: 5 };
    this.show = 'path';
    this.values = 'addend';
    this.web = null;
    this.stage = new StageCanvas(canvas, {
      onState, plate: (context) => this.paintPlate(context), moving: (context, moves) => moves && this.paintPulses(context),
    });
    canvas.addEventListener('pointermove', (event) => this.hover(event));
    canvas.addEventListener('pointerleave', () => this.hideLoupe());
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') this.hideLoupe(); });
    canvas.addEventListener('click', (event) => {
      const hit = this.hit(this.stage.point(event));
      if (hit?.layer) this.onSelect(hit);
    });
  }

  update({ network, version, result, selection }) {
    if (version !== this.version || network !== this.network) this.web = null;
    Object.assign(this, { network, version, result, selection });
    this.hideLoupe();
    this.stage.redraw();
  }

  setShow(show) { this.show = show; this.stage.redraw(); }
  setValues(values) { this.values = values; this.stage.redraw(); }

  /** Numbers for the map of a neuron: addends of the current picture or bare weights. */
  mapOf(layer, index) {
    const { links } = explainNeuron(this.network, this.result, { layer, index });
    return links.map((link) => (this.values === 'weight' ? link.weight : link.addend));
  }

  paintPlate(context) {
    if (!this.network) return;
    const { width, height, unit, colors } = this.stage;
    const place = placeNetwork({ width, height, unit, rows: this.getRows() });
    this.place = place;
    if (this.show === 'all') context.drawImage(this.paintWeb(place), 0, 0, width, height);
    this.edges = this.result ? tracePath(this.network, this.result, this.selection) : [];
    for (const edge of this.edges) {
      edge.line = curve(place.flow, this.outOf(edge.layer - 1, edge.source), place.nodes[edge.layer][edge.target].in);
      this.paintEdge(context, edge);
    }
    this.paintInput(context, place);
    const onPath = new Set(this.edges.flatMap(({ layer, source, target }) => [`${layer}:${target}`, `${layer - 1}:${source}`]));
    for (const layer of [1, 2]) this.paintLayer(context, place.nodes[layer], layer, onPath);
    if (place.ownAnswers) this.paintAnswers(context, place);
    else if (this.result && this.selection.layer === 3) {
      const [x, y] = place.nodes[3][this.selection.index].in;
      context.fillStyle = colors.ink;
      context.fillRect(x - 0.15 * unit, y - 0.4 * unit, 0.15 * unit, 0.8 * unit);
    }
    this.paintCaptions(context, place);
  }

  /** Where a line leaves a neuron or a pixel. */
  outOf(layer, index) {
    if (layer) return this.place.nodes[layer][index].out;
    const { x, y, cell } = this.place.input;
    return [x + (index % 16 + 0.5) * cell, y + (Math.floor(index / 16) + 0.5) * cell];
  }

  paintEdge(context, { line, addend, share }) {
    styleLine(context, { addend, share, unit: this.stage.unit, colors: this.stage.colors });
    context.beginPath();
    context.moveTo(line[0], line[1]);
    context.bezierCurveTo(...line.slice(2));
    context.stroke();
    context.setLineDash([]);
    context.globalAlpha = 1;
  }

  /** All 4,408 links. They depend on the weights only, so they are painted once for each version of them. */
  paintWeb(place) {
    const { width, height, ratio, colors } = this.stage;
    const key = [width, height, ratio, colors.plus, this.version].join();
    if (this.web?.key === key) return this.web.canvas;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const context = canvas.getContext('2d');
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.lineWidth = 0.6;
    for (const layer of [1, 2, 3]) {
      const { weights } = this.network.layers[layer - 1];
      const scale = largest(weights) || 1;
      weights.forEach((weight, position) => {
        const [x0, y0] = this.outOf(layer - 1, position % SIZES[layer - 1]);
        const [x1, y1] = place.nodes[layer][Math.floor(position / SIZES[layer - 1])].in;
        context.globalAlpha = 0.02 + (layer === 1 ? 0.12 : 0.4) * Math.abs(weight) / scale;
        context.strokeStyle = weight > 0 ? colors.plus : colors.minus;
        context.beginPath();
        context.moveTo(x0, y0);
        context.lineTo(x1, y1);
        context.stroke();
      });
    }
    this.web = { key, canvas };
    return canvas;
  }

  paintInput(context, { input }) {
    const { colors } = this.stage;
    context.fillStyle = colors.paper;
    context.fillRect(input.x, input.y, input.size, input.size);
    if (this.result) {
      paintMap(context, this.result.activations[0], { x: input.x, y: input.y, columns: 16, cellWidth: input.cell, scale: 1, colors, ink: true });
    }
    context.strokeStyle = colors.ink;
    context.lineWidth = 1;
    context.strokeRect(input.x, input.y, input.size, input.size);
  }

  paintLayer(context, nodes, layer, onPath) {
    const { colors, unit } = this.stage;
    const maps = this.result ? nodes.map((_, index) => this.mapOf(layer, index)) : [];
    const scale = Math.max(...maps.map(largest), 0);
    nodes.forEach((item, index) => {
      const { x, y, w, h, bar } = item;
      const selected = this.selection.layer === layer && this.selection.index === index;
      context.fillStyle = colors.paper;
      context.fillRect(Math.min(x, bar.x) - 2, y - 2, Math.max(x + w, bar.x + bar.w) - x + 4, Math.max(y + h, bar.y + bar.h) - y + 4);
      if (this.result) {
        paintMap(context, maps[index], { ...item, scale, colors });
        const level = this.result.activations[layer][index];
        context.fillStyle = colors.ink;
        if (bar.h > bar.w) context.fillRect(bar.x, bar.y + bar.h * (1 - level), bar.w, bar.h * level);
        else context.fillRect(bar.x, bar.y, bar.w * level, bar.h);
      }
      context.strokeStyle = selected || onPath.has(`${layer}:${index}`) ? colors.ink : colors.line;
      context.lineWidth = 1;
      context.strokeRect(bar.x, bar.y, bar.w, bar.h);
      context.lineWidth = selected ? 0.12 * unit : 1;
      context.strokeRect(x, y, w, h);
    });
  }

  paintAnswers(context, { nodes, flow }) {
    const { colors, unit: u } = this.stage;
    nodes[3].forEach(({ x, y, w, h }, digit) => {
      const share = this.result?.probabilities[digit] ?? 0;
      const selected = this.selection.layer === 3 && this.selection.index === digit;
      if (flow === 'x') paintAnswerRow(this.stage, context, { digit, share, words: this.result ? this.text.percent(share, 0) : '', x, y: y + h / 2, w });
      else {
        context.fillStyle = colors.ink;
        context.textBaseline = 'middle';
        context.font = this.stage.font(0.8, { mono: true, weight: 700 });
        context.textAlign = 'center';
        context.fillText(String(digit), x + w / 2, y + 0.65 * u);
        paintShare(context, { share, x: x + 0.15 * u, y: y + h - 0.35 * u, w: w - 0.3 * u, h: 0.2 * u, colors });
      }
      if (selected) {
        context.strokeStyle = colors.ink;
        context.lineWidth = 0.1 * u;
        context.strokeRect(x, y, w, h);
      }
    });
  }

  paintCaptions(context, { captions, ownAnswers, flow }) {
    const { colors } = this.stage;
    const { t } = this.text;
    const long = flow === 'y' || this.stage.width > 26 * this.stage.unit;
    context.font = this.stage.font(0.62);
    context.textBaseline = 'alphabetic';
    captions.slice(0, ownAnswers ? 4 : 3).forEach(({ x, y, align }, index) => {
      const words = t(`graph.column${index}${long ? '' : 'Short'}`);
      const width = context.measureText(words).width;
      const start = align === 'center' ? Math.min(Math.max(0, x - width / 2), this.stage.width - width) : x;
      context.textAlign = 'left';
      context.fillStyle = colors.paper;
      context.fillRect(start - 3, y - 0.65 * this.stage.unit, width + 6, 0.9 * this.stage.unit);
      context.fillStyle = colors['ink-soft'];
      context.fillText(words, start, y);
    });
  }

  /** The signal runs from the pixels to the answer, layer by layer. It shows the order of the sums and changes nothing. */
  paintPulses(context) {
    if (!this.edges?.length) return;
    const { colors, unit, clock } = this.stage;
    const phase = clock % PERIOD / PERIOD;
    for (const { layer, source, target, line, addend, share } of this.edges) {
      const [from, to] = WAVES[layer];
      const length = to - from;
      const lag = (source * 7 + target * 13) % 10 / 10 * length * 0.35;
      const progress = (phase - from - lag) / (length * 0.65);
      if (progress <= 0 || progress >= 1) continue;
      const [x, y] = pointOn(line, progress);
      context.fillStyle = addend > 0 ? colors.plus : colors.minus;
      context.beginPath();
      context.arc(x, y, (0.09 + 0.1 * share) * unit, 0, Math.PI * 2);
      context.fill();
    }
  }

  hit({ x, y }) {
    if (!this.place || !this.result) return null;
    for (const layer of this.place.ownAnswers ? [1, 2, 3] : [1, 2]) {
      const index = this.place.nodes[layer].findIndex((item) => {
        const right = Math.max(item.x + item.w, item.bar ? item.bar.x + item.bar.w : 0);
        const bottom = Math.max(item.y + item.h, item.bar ? item.bar.y + item.bar.h : 0);
        return x >= item.x - 3 && x <= right + 3 && y >= item.y - 1 && y <= bottom + 1;
      });
      if (index >= 0) return { layer, index };
    }
    const { input } = this.place;
    const column = Math.floor((x - input.x) / input.cell);
    const row = Math.floor((y - input.y) / input.cell);
    return column >= 0 && column < 16 && row >= 0 && row < 16 ? { layer: 0, index: row * 16 + column } : null;
  }

  name({ layer, index }) {
    const { t } = this.text;
    if (layer === 0) return t('neuron.pixel', { row: Math.floor(index / 16) + 1, column: index % 16 + 1 });
    return layer === 3 ? t('neuron.answer', { digit: index }) : t('neuron.hidden', { layer, number: index + 1 });
  }

  hideLoupe() { this.loupe.hidden = true; }

  /** A magnifying glass over the picture: the map of one neuron and its two numbers. */
  hover(event) {
    const point = this.stage.point(event);
    const hit = event.pointerType === 'touch' ? null : this.hit(point);
    this.canvas.style.cursor = hit?.layer ? 'pointer' : 'default';
    if (!hit) return this.hideLoupe();
    const { t } = this.text;
    const [title, numbers, hint] = this.loupe.querySelectorAll('p');
    const map = this.loupe.querySelector('canvas');
    title.textContent = this.name(hit);
    map.hidden = hit.layer === 0 || hit.layer === 3;
    hint.hidden = hit.layer === 0;
    if (hit.layer === 0) numbers.textContent = t('loupe.pixel', { value: fixed(this.result.activations[0][hit.index]) });
    else {
      const { z, activation } = explainNeuron(this.network, this.result, hit);
      numbers.textContent = `z = ${fixed(z)}   a = ${fixed(activation)}`;
      if (!map.hidden) this.paintLoupe(map, hit);
    }
    this.loupe.hidden = false;
    const { offsetWidth, offsetHeight } = this.loupe;
    const { width, height, unit } = this.stage;
    const x = point.x + unit + offsetWidth > width ? point.x - unit - offsetWidth : point.x + unit;
    this.loupe.style.left = `${Math.max(0, x)}px`;
    this.loupe.style.top = `${Math.min(Math.max(0, point.y - offsetHeight / 2), height - offsetHeight)}px`;
    return undefined;
  }

  paintLoupe(canvas, { layer, index }) {
    const { ratio, unit, colors } = this.stage;
    const { columns } = this.place.nodes[layer][index];
    const values = this.mapOf(layer, index);
    const rows = values.length / columns;
    const cell = 7 * unit / Math.max(rows, columns);
    canvas.width = Math.round(cell * columns * ratio);
    canvas.height = Math.round(cell * rows * ratio);
    canvas.style.width = `${cell * columns}px`;
    canvas.style.height = `${cell * rows}px`;
    const context = canvas.getContext('2d');
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    paintMap(context, values, { x: 0, y: 0, columns, cellWidth: cell, scale: largest(values), colors, strokes: true });
  }
}
