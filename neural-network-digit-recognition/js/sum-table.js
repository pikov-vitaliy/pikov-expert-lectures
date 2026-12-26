import { element } from './dom.js';
import { fixed, precise, signed } from './format.js';

/**
 * A sum written in a column, as on paper. A row is an addend (signal × weight), a part of the sum that is
 * already known, a total under a line or a result. A row with `onPick` is a button.
 */
export class SumTable {
  constructor(host, { text, columns }) {
    const { t } = text;
    this.body = element('tbody');
    host.append(element('table', { class: 'sum', 'aria-labelledby': 'number-title' },
      columns && element('thead', {}, element('tr', {}, ...columns.map((key) => element('th', { scope: 'col' }, t(key))))),
      this.body));
    this.wide = Boolean(columns);
    this.shape = null;
    this.lines = [];
  }

  /** The numbers change many times a second while the picture moves, so the same rows only get new texts. */
  show(rows) {
    const shape = rows.map(({ kind, signal, onPick }) => `${kind} ${signal === undefined} ${Boolean(onPick)}`).join();
    if (shape !== this.shape) {
      const focused = this.lines.findIndex(({ row }) => row.contains(document.activeElement));
      this.shape = shape;
      this.lines = rows.map((row) => this.line(row));
      this.body.replaceChildren(...this.lines.map(({ row }) => row));
      this.fill(rows);
      if (focused >= 0) this.lines[focused]?.button?.focus({ preventScroll: true });
    } else this.fill(rows);
  }

  line({ signal, onPick }) {
    const button = onPick ? element('button', { type: 'button', class: 'sum-pick' }) : null;
    const name = element('th', { scope: 'row', colspan: this.wide && signal === undefined ? 3 : null }, button);
    const cells = signal === undefined ? [] : [element('td'), element('td')];
    const value = element('td', { class: 'value' });
    const line = { row: element('tr', {}, name, ...cells, value), name, button, cells, value };
    button?.addEventListener('click', () => line.onPick());
    return line;
  }

  fill(rows) {
    rows.forEach(({ name, signal, weight, value, kind = 'part', plain = false, onPick, picked }, index) => {
      const line = this.lines[index];
      line.onPick = onPick;
      (line.button ?? line.name).textContent = name;
      line.button?.setAttribute('aria-pressed', String(Boolean(picked)));
      const sign = kind === 'result' || !value ? '' : value > 0 ? ' adds' : ' subtracts';
      line.row.setAttribute('class', `${kind}${sign}`);
      if (signal !== undefined) {
        line.cells[0].textContent = fixed(signal, 4);
        line.cells[1].textContent = signed(weight, 4);
      }
      line.value.textContent = plain ? precise(value, 4) : signed(value, 4);
    });
  }
}
