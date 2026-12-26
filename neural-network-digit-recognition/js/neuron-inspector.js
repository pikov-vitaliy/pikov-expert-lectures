import { DISPLAY_DIGITS } from '/shared/classes.js';
import { fixed, precise } from './format.js';
import { bindSwitch, byId, element, show, write } from './dom.js';
import { explainNeuron, strongest, writeSum } from './network-math.js';
import { largest, paintMap, readColors } from './stage-canvas.js';
import { SumTable } from './sum-table.js';

/** One neuron as a sum on paper: its five largest addends, all the others, the bias and what comes out. */
export class NeuronInspector {
  constructor({ text, onSelect, onValues, openTable }) {
    this.text = text;
    this.openTable = openTable;
    this.values = 'addend';
    this.sum = new SumTable(byId('neuron-sum'), { text, columns: ['sum.from', 'sum.signal', 'sum.weight', 'sum.addend'] });
    this.fillPicker(byId('neuron-picker'), onSelect);
    this.pressValues = bindSwitch({ addend: byId('values-addend'), weight: byId('values-weight') }, (values) => {
      this.values = values;
      this.pressValues(values);
      onValues(values);
      this.paintMap();
    });
    byId('neuron-all').addEventListener('click', () => this.showAll());
    new ResizeObserver(() => this.paintMap()).observe(byId('neuron-map'));
  }

  fillPicker(picker, onSelect) {
    const { t } = this.text;
    const groups = [
      ['graph.column3', 3, DISPLAY_DIGITS.map((digit) => [digit, t('neuron.answer', { digit })])],
      ...[[2, 12], [1, 16]].map(([layer, count]) => [`graph.column${layer}`, layer,
        Array.from({ length: count }, (_, index) => [index, t('neuron.hidden', { layer, number: index + 1 })])]),
    ];
    for (const [label, layer, options] of groups) {
      picker.append(element('optgroup', { label: t(label) },
        ...options.map(([index, name]) => element('option', { value: `${layer}:${index}` }, name))));
    }
    picker.addEventListener('change', () => {
      const [layer, index] = picker.value.split(':').map(Number);
      onSelect({ layer, index });
    });
  }

  sourceName(layer, source) {
    const { t } = this.text;
    return layer === 1 ? t('source.pixel', { row: Math.floor(source / 16) + 1, column: source % 16 + 1 })
      : t('source.neuron', { layer: layer - 1, number: source + 1 });
  }

  nameOf({ layer, index }) {
    const { t } = this.text;
    return layer === 3 ? t('neuron.answer', { digit: index }) : t('neuron.hidden', { layer, number: index + 1 });
  }

  update({ network, result, selection, canFollow }) {
    const { t } = this.text;
    byId('neuron-picker').value = `${selection.layer}:${selection.index}`;
    byId('neuron-body').hidden = !result;
    byId('neuron-empty').hidden = Boolean(result);
    show(byId('follow'), Boolean(result) && canFollow, byId('neuron-picker'));
    this.neuron = result ? explainNeuron(network, result, selection) : null;
    write(byId('neuron-line'), result ? `${this.nameOf(selection)}: z = ${fixed(this.neuron.z, 4)}, ${selection.layer === 3 ? 'p' : 'a'} = ${precise(this.neuron.activation, 4)}` : '');
    if (!result) return;
    const { layer, links, bias, z, activation } = this.neuron;
    const { main, others, othersCount } = writeSum(links);
    this.sum.show([
      ...main.map(({ source, signal, weight, addend }) => ({ name: this.sourceName(layer, source), signal, weight, value: addend, kind: 'addend' })),
      { name: t('sum.others', { n: othersCount }), value: others },
      { name: t('sum.bias'), value: bias },
      { name: t('sum.total'), value: z, kind: 'total' },
      { name: t(layer === 3 ? 'sum.softmax' : 'sum.sigmoid'), value: activation, kind: 'result', plain: true },
    ]);
    write(byId('neuron-all'), t('sum.all', { n: links.length }));
    this.paintMap();
  }

  /** Pixels keep their places in the picture. Neurons have no places, so they come as a list of bars. */
  paintMap() {
    const shape = this.neuron && this.neuron.layer !== 1 ? 'bars' : 'cells';
    write(byId('neuron-map-note'), this.text.t(`map.${shape}.${this.values}`));
    const canvas = byId('neuron-map');
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!this.neuron || !width) return;
    const ratio = Math.min(2.5, devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const context = canvas.getContext('2d');
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const colors = readColors();
    const { layer, links } = this.neuron;
    const values = links.map((link) => (this.values === 'weight' ? link.weight : link.addend));
    const scale = largest(values);
    if (layer === 1) {
      paintMap(context, values, { x: 0, y: 0, columns: 16, cellWidth: width / 16, cellHeight: height / 16, scale, colors, strokes: true });
      return;
    }
    const row = height / values.length;
    const middle = width * 0.56;
    context.font = `${Math.max(12, row * 0.8)}px "JetBrains Mono", ui-monospace, monospace`;
    context.textBaseline = 'middle';
    values.forEach((value, index) => {
      const y = index * row;
      context.fillStyle = value > 0 ? colors.plus : colors.minus;
      const length = scale ? Math.abs(value) / scale * width * 0.42 : 0;
      context.fillRect(value > 0 ? middle : middle - length, y + row * 0.18, length, row * 0.64);
      context.fillStyle = colors['ink-soft'];
      context.textAlign = 'right';
      context.fillText(String(index + 1), width * 0.11, y + row / 2);
    });
    context.fillStyle = colors.ink;
    context.fillRect(middle - 0.5, 0, 1, height);
  }

  showAll() {
    const { t } = this.text;
    const { layer, links } = this.neuron;
    this.openTable({
      title: this.nameOf(this.neuron),
      lead: t('table.links'),
      columns: [t('table.source'), t('table.signal'), t('table.weight'), t('table.addend')],
      rows: links.map(({ source, signal, weight, addend }) => [this.sourceName(layer, source), fixed(signal, 6), precise(weight, 8), precise(addend, 8)]),
    });
  }

  /** The link the step-by-step lesson follows: the one that weighs most in this neuron now. */
  mainLink() {
    if (!this.neuron) return null;
    const { layer, index, links } = this.neuron;
    return { layer: layer - 1, target: index, source: strongest(links, 1)[0]?.source ?? 0 };
  }
}
