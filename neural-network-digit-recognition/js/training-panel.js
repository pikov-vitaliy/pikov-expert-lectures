import { EPOCH_COUNT } from './training.js';
import { fixed } from './format.js';
import { byId, element, pressOnce, write } from './dom.js';

/** The cycle of 12 epochs: a button that starts and stops it, a column for every epoch and three numbers. */
export class TrainingPanel {
  constructor({ text, onTrain, onStop, onMode }) {
    this.text = text;
    this.columns = Array.from({ length: EPOCH_COUNT }, () => {
      const held = element('i', { class: 'held' });
      const known = element('i', { class: 'known' });
      const column = element('li', {}, known, held);
      byId('epochs').append(column);
      return { column, held, known };
    });
    byId('frozen').addEventListener('change', (event) => onMode(event.target.checked ? 'recognition' : 'training'));
    byId('train-all').addEventListener('click', () => (this.busy ? onStop() : onTrain()));
    pressOnce(byId('train-all'));
  }

  update({ session, metrics, ready, progress, note }) {
    const { t, percent } = this.text;
    this.busy = session.busy;
    byId('frozen').checked = session.mode !== 'training';
    const button = byId('train-all');
    button.disabled = !ready || (!session.busy && session.mode !== 'training');
    button.classList.toggle('running', session.busy);
    write(button, t(session.busy ? 'train.stop' : 'train.start', { count: EPOCH_COUNT }));
    // While the cycle runs its columns fill up one by one, afterwards the last twelve epochs stay.
    const shown = progress ? session.history.slice(session.history.length - progress.cycle) : session.history.slice(-EPOCH_COUNT);
    this.columns.forEach(({ column, held, known }, index) => {
      const entry = shown[index];
      held.style.height = `${(entry?.validationAccuracy ?? 0) * 100}%`;
      known.style.height = `${(entry?.trainAccuracy ?? 0) * 100}%`;
      column.classList.toggle('filled', Boolean(entry));
      column.title = entry ? t('train.column', { epoch: entry.epoch, known: percent(entry.trainAccuracy), held: percent(entry.validationAccuracy) }) : '';
    });
    write(byId('train-state'), session.busy
      ? t('train.running', { epoch: Math.min(progress.cycle + 1, EPOCH_COUNT), count: EPOCH_COUNT })
      : note ?? this.idle(session));
    write(byId('loss-value'), metrics ? fixed(metrics.training.loss, 6) : '–');
    write(byId('train-accuracy'), metrics ? percent(metrics.training.accuracy) : '–');
    write(byId('validation-accuracy'), metrics ? percent(metrics.validation.accuracy) : '–');
  }

  idle(session) {
    const { t } = this.text;
    if (session.mode !== 'training') return t('train.frozen');
    return session.trained ? t('train.trained', { n: session.network.steps }) : t('train.untrained');
  }
}
