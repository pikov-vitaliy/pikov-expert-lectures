import { EpochChart } from './charts.js';
import { byId, element, write } from './dom.js';
import { fixed } from './format.js';

/** What the training left behind: the curves, the examples still read wrongly and the table of the epochs. */
export class LearningLog {
  constructor({ text, onExample }) {
    this.text = text;
    this.onExample = onExample;
    const { t, percent } = text;
    const onHover = (index) => { for (const chart of [this.loss, this.accuracy]) chart.point(index); };
    const entry = (index) => this.history[index];
    this.loss = new EpochChart(byId('loss-chart'), {
      lines: 8, top: null, format: fixed, onHover,
      describe: (index) => t('log.lossAt', { epoch: entry(index).epoch, loss: fixed(entry(index).loss, 4) }),
    });
    this.accuracy = new EpochChart(byId('accuracy-chart'), {
      lines: 8, top: 1, format: (value) => percent(value, 0), onHover,
      describe: (index) => t('log.accuracyAt', { epoch: entry(index).epoch, known: percent(entry(index).trainAccuracy), held: percent(entry(index).validationAccuracy) }),
    });
  }

  /** `misses` come from the same check as the numbers next to the training button, or null before the first check. */
  update({ session, misses, samples }) {
    this.showMisses(session, misses, samples);
    if (this.history === session.history) return;
    this.history = session.history;
    const { t } = this.text;
    const { history } = this;
    const epochs = history.map(({ epoch }) => epoch);
    byId('log-empty').hidden = history.length > 0;
    byId('log-charts').hidden = history.length === 0;
    byId('history-details').hidden = history.length === 0;
    this.loss.update({ epochs, label: t('log.lossTitle'), series: [{ values: history.map(({ loss }) => loss) }] });
    this.accuracy.update({ epochs, label: t('log.accuracyTitle'), series: [
      { name: t('log.known'), values: history.map(({ trainAccuracy }) => trainAccuracy) },
      { name: t('log.held'), values: history.map(({ validationAccuracy }) => validationAccuracy), dashed: true },
    ] });
    this.fillTable();
  }

  fillTable() {
    const { percent } = this.text;
    byId('history-body').replaceChildren(...this.history.map(({ epoch, steps, loss, trainAccuracy, validationAccuracy }) =>
      element('tr', {}, ...[epoch, steps, fixed(loss, 6), percent(trainAccuracy), percent(validationAccuracy)]
        .map((value) => element('td', {}, String(value))))));
  }

  showMisses(session, misses, samples) {
    // Before its first epoch the network only guesses: nothing to list.
    byId('misses-block').hidden = !misses || session.network.steps < session.training.length;
    const now = misses && JSON.stringify(misses.map(({ id, prediction }) => [id, prediction]));
    if (!misses || now === this.listed) return;
    this.listed = now;
    const { t } = this.text;
    const total = session.validation.length;
    write(byId('misses-title'), misses.length ? t('log.misses', { n: misses.length, total }) : t('log.noMisses', { total }));
    byId('misses').replaceChildren(...misses.map(({ id, label, prediction }) => {
      const sample = samples.find((item) => item.id === id);
      const image = element('img', { src: `/${sample.file}`, width: 16, height: 16, alt: '' });
      const button = element('button', { type: 'button', class: 'miss', 'aria-label': t('log.miss', { digit: label, answer: prediction }) },
        image, element('span', { 'aria-hidden': 'true' }, t('log.missShort', { digit: label, answer: prediction })));
      button.addEventListener('click', () => this.onExample(sample));
      return element('li', {}, button);
    }));
  }
}
