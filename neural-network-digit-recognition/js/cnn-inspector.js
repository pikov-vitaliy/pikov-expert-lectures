import { cellOf, explainScore, flatIndex, tensorOf } from './cnn-math.js';
import { byId, element, press, write } from './dom.js';
import { fixed, precise, signed } from './format.js';
import { writeSum } from './network-math.js';
import { SumTable } from './sum-table.js';

/** Which numbers choose the cell at each stage and how far each of them goes. `map` counts from one on the page. */
const FIELDS = {
  input: { y: 16, x: 16 },
  conv1: { map: 8, y: 16, x: 16 },
  pool1: { map: 8, y: 8, x: 8 },
  conv2: { map: 16, y: 8, x: 8, channel: 8 },
  pool2: { map: 16, y: 4, x: 4 },
  flat: { map: 16, y: 4, x: 4 },
  output: { digit: 10, source: 256 },
};
const firstNumber = (name) => (name === 'digit' ? 0 : 1);

/** One number of the convolutional network: what the window saw, what it was multiplied by and what came out. */
export class CnnInspector {
  constructor({ text, onSelect, openTable }) {
    this.text = text;
    this.openTable = openTable;
    this.place = { ky: 1, kx: 1 };
    const { t } = text;
    this.fields = Object.fromEntries(['map', 'y', 'x', 'channel', 'digit', 'source'].map((name) => {
      const input = element('input', { type: 'number', id: `cnn-${name}`, inputmode: 'numeric', min: firstNumber(name) });
      const label = element('label', {}, element('span', {}, t(`cnn.field.${name}`)), input);
      input.addEventListener('input', () => {
        const value = Number(input.value);
        if (input.value !== '' && Number.isInteger(value)) onSelect({ [name]: value - firstNumber(name) });
      });
      input.addEventListener('blur', () => this.refresh());
      byId('cnn-fields').append(label);
      return [name, { input, label }];
    }));
    const grid = (id, side, tag) => {
      const cells = Array.from({ length: side * side }, () => element(tag, tag === 'button' ? { type: 'button' } : {}));
      const host = element('div', { class: `cells cells-${side}`, id }, ...cells);
      return { host, cells };
    };
    this.window = grid('cnn-window', 3, 'span');
    this.filter = grid('cnn-filter', 3, 'button');
    this.products = grid('cnn-products', 3, 'span');
    this.pool = grid('cnn-pool', 2, 'span');
    const figure = (key, { host }) => element('figure', {}, element('figcaption', {}, t(key)), host);
    const sign = (mark) => element('span', { class: 'operator', 'aria-hidden': 'true' }, mark);
    this.convHost = element('div', { class: 'product' }, figure('cnn.window', this.window), sign('×'), figure('cnn.filter', this.filter), sign('='), figure('cnn.products', this.products));
    this.poolHost = element('div', { class: 'product' }, figure('cnn.window', this.pool));
    byId('cnn-calculation').append(this.convHost, this.poolHost);
    this.filter.cells.forEach((button, index) => button.addEventListener('click', () => {
      this.place = { ky: Math.floor(index / 3), kx: index % 3 };
      this.refresh();
    }));
    this.sum = new SumTable(byId('cnn-sum'), { text });
    this.score = new SumTable(byId('cnn-score'), { text, columns: ['sum.from', 'sum.signal', 'sum.weight', 'sum.addend'] });
    this.onSelect = onSelect;
    byId('cnn-all').addEventListener('click', () => this.showAll());
    byId('cnn-contributions').addEventListener('click', () => this.showContributions());
  }

  update({ network, result, selection, change }) {
    Object.assign(this, { network, result, selection, change });
    this.refresh();
  }

  /** The weight the next training step will follow: the pressed cell of the filter or the chosen input of the answer. */
  get weight() {
    if (!this.result) return null;
    const { stage, map, channel, digit, source } = this.selection;
    if (stage === 'output') return { kind: 'dense', classId: digit, source };
    if (stage !== 'conv1' && stage !== 'conv2') return null;
    return { kind: 'conv', layer: stage === 'conv1' ? 1 : 2, filter: map, inChannel: stage === 'conv1' ? 0 : channel, ...this.place };
  }

  refresh() {
    byId('cnn-body').hidden = !this.result;
    byId('cnn-empty').hidden = Boolean(this.result);
    if (!this.result) return;
    const { t } = this.text;
    const { stage } = this.selection;
    for (const [name, { input, label }] of Object.entries(this.fields)) {
      const count = FIELDS[stage][name];
      label.hidden = count === undefined;
      if (count === undefined) continue;
      input.max = count - 1 + firstNumber(name);
      const value = String(this.selection[name] + firstNumber(name));
      if (input.value !== value && !(document.activeElement === input && input.value === '')) input.value = value;
    }
    write(byId('cnn-lead'), t(`cnn.lead.${stage}`));
    const isConv = stage === 'conv1' || stage === 'conv2';
    write(byId('cnn-rounded'), t(isConv ? 'number.roundedGrids' : 'number.rounded'));
    const isPool = stage === 'pool1' || stage === 'pool2';
    this.convHost.hidden = !isConv;
    this.poolHost.hidden = !isPool;
    byId('cnn-sum').hidden = stage === 'output';
    byId('cnn-score').hidden = stage !== 'output';
    byId('cnn-all').hidden = !isConv && stage !== 'output';
    write(byId('cnn-all'), t(stage === 'conv2' ? 'cnn.all72' : stage === 'output' ? 'sum.all' : 'cnn.all9', { n: 256 }));
    if (isConv) this.showConv();
    else if (isPool) this.showPool();
    else if (stage === 'output') this.showScore();
    else this.showCell();
    this.showChange();
  }

  get cell() {
    const { stage, map, y, x } = this.selection;
    return cellOf(tensorOf(this.result.trace, stage), y, x, map);
  }

  /** `share` drives the tint of a cell: its size against the largest one of the grid. */
  fill({ cells }, values, { digits = 2, signs = true } = {}) {
    const scale = Math.max(...values.map(Math.abs)) || 1;
    cells.forEach((cell, index) => {
      const value = values[index];
      cell.textContent = signs ? signed(value, digits) : fixed(value, digits);
      cell.className = !signs || !value ? 'signal' : value > 0 ? 'adds' : 'subtracts';
      cell.style.setProperty('--share', String(Math.abs(value) / scale));
    });
  }

  showConv() {
    const { t } = this.text;
    const { stage, map, y, x, channel } = this.selection;
    const layer = stage === 'conv1' ? 1 : 2;
    const { terms, channelSums, bias, z, a } = this.network.inspectConv(layer, map, y, x, this.result.trace);
    this.terms = terms;
    const shown = terms.filter(({ inChannel }) => inChannel === (layer === 1 ? 0 : channel));
    this.fill(this.window, shown.map(({ input }) => input), { signs: false });
    shown.forEach(({ padded }, index) => this.window.cells[index].classList.toggle('outside', padded));
    this.fill(this.filter, shown.map(({ weight }) => weight));
    this.fill(this.products, shown.map(({ product }) => product));
    this.filter.cells.forEach((button, index) => {
      const chosen = index === this.place.ky * 3 + this.place.kx;
      press(button, chosen);
      button.setAttribute('aria-label', t('cnn.weight', { row: Math.floor(index / 3) + 1, column: index % 3 + 1, value: signed(shown[index].weight, 6) }));
    });
    const parts = layer === 1
      ? [{ name: t('cnn.sum9'), value: channelSums[0] }]
      : Array.from(channelSums, (value, index) => ({
        name: t('cnn.sumOf', { map: index + 1 }), value, picked: index === channel, onPick: () => this.onSelect({ channel: index }),
      }));
    byId('cnn-sum').classList.toggle('two-columns', layer === 2);
    this.sum.show([...parts,
      { name: t('sum.bias'), value: bias }, { name: t('sum.total'), value: z, kind: 'total' },
      { name: t('sum.relu'), value: a, kind: 'result', plain: true }]);
  }

  showPool() {
    const { t } = this.text;
    const { stage, map, y, x } = this.selection;
    const { cells, max } = this.network.inspectPool(stage === 'pool1' ? 1 : 2, map, y, x, this.result.trace);
    this.fill(this.pool, cells.map(({ value }) => value), { digits: 4, signs: false });
    cells.forEach(({ selected }, index) => this.pool.cells[index].classList.toggle('largest', selected));
    byId('cnn-sum').classList.remove('two-columns');
    this.sum.show([{ name: t('cnn.max'), value: max, kind: 'result', plain: true }]);
  }

  showCell() {
    const { t } = this.text;
    byId('cnn-sum').classList.remove('two-columns');
    const name = this.selection.stage === 'input' ? t('cnn.pixel') : t('cnn.place', { n: flatIndex(this.selection) + 1 });
    this.sum.show([{ name, value: this.cell, kind: 'result', plain: true }]);
  }

  showScore() {
    const { t } = this.text;
    const { digit, source } = this.selection;
    const { links, bias, z, share } = explainScore(this.result.trace, digit);
    this.links = links;
    const { main, others, othersCount } = writeSum(links, { keep: source });
    this.score.show([
      ...main.map((link) => ({
        name: t('source.flat', { n: link.source + 1 }), signal: link.signal, weight: link.weight, value: link.addend, kind: 'addend',
        picked: link.source === source, onPick: () => this.onSelect({ source: link.source }),
      })),
      { name: t('sum.others', { n: othersCount }), value: others },
      { name: t('sum.bias'), value: bias },
      { name: t('sum.total'), value: z, kind: 'total' },
      { name: t('sum.softmax'), value: share, kind: 'result', plain: true },
    ]);
  }

  weightName({ kind, layer, filter, inChannel, ky, kx, classId, source }) {
    const { t } = this.text;
    if (kind === 'dense') return t('change.dense', { digit: classId, n: source + 1 });
    return t(layer === 1 ? 'change.conv1' : 'change.conv2', { map: filter + 1, channel: inChannel + 1, row: ky + 1, column: kx + 1 });
  }

  /** What the last training step did to the weight that was chosen before it. */
  showChange() {
    const { t } = this.text;
    const { change } = this;
    byId('cnn-change').hidden = !change;
    if (!change) return;
    const { selection, oldWeight, newWeight, gradient, learningRate, contributions } = change;
    write(byId('cnn-change-name'), this.weightName(selection));
    write(byId('cnn-change-formula'), `${precise(oldWeight, 6)} − ${fixed(learningRate)} × (${precise(gradient, 6)}) = ${precise(newWeight, 6)}`);
    write(byId('cnn-change-note'), t(selection.kind === 'dense' ? 'change.once' : 'change.shared', { n: contributions.length }));
    byId('cnn-contributions').hidden = selection.kind === 'dense';
  }

  showContributions() {
    const { t } = this.text;
    const { selection, contributions } = this.change;
    this.openTable({
      title: this.weightName(selection), lead: t('table.contributions'),
      columns: [t('table.place'), t('table.signal'), t('table.delta'), t('table.contribution')],
      rows: contributions.map(({ y, x, input, delta, contribution }) => [t('table.at', { row: y + 1, column: x + 1 }), fixed(input, 6), precise(delta, 8), precise(contribution, 8)]),
    });
  }

  showAll() {
    const { t } = this.text;
    const { stage, map, digit } = this.selection;
    if (stage === 'output') {
      this.openTable({
        title: t('neuron.answer', { digit }), lead: t('table.links'),
        columns: [t('table.source'), t('table.signal'), t('table.weight'), t('table.addend')],
        rows: this.links.map(({ source, signal, weight, addend }) => [t('source.flat', { n: source + 1 }), fixed(signal, 6), precise(weight, 8), precise(addend, 8)]),
      });
      return;
    }
    this.openTable({
      title: t('table.convTitle', { layer: stage === 'conv1' ? 1 : 2, map: map + 1 }), lead: t('table.conv'),
      columns: [t('table.channel'), t('table.filterCell'), t('table.signal'), t('table.weight'), t('table.addend')],
      rows: this.terms.map(({ inChannel, ky, kx, input, weight, product, padded }) => [
        inChannel + 1, t('table.at', { row: ky + 1, column: kx + 1 }), padded ? t('table.outside') : fixed(input, 6), precise(weight, 8), precise(product, 8)]),
    });
  }
}
