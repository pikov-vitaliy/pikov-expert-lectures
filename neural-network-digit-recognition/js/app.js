import { AnswerPanel } from './answer-panel.js';
import { CnnInspector } from './cnn-inspector.js';
import { CnnView } from './cnn-view.js';
import { loadDataset } from './dataset.js';
import { bindSwitch, byId, element, enable, press, reveal, write } from './dom.js';
import { Gallery } from './gallery.js';
import { LANGUAGE_KEY, loadTranslator } from './i18n.js';
import { InputController } from './input-controller.js';
import { hasDrawableInput } from './lab-state.js';
import { LabError } from './lab-error.js';
import { LearningLog } from './learning-log.js';
import { Announcer, Notice } from './messages.js';
import { MODELS, ModelSession } from './model-session.js';
import { NetworkView } from './network-view.js';
import { NeuronInspector } from './neuron-inspector.js';
import { openStorage, readItem, writeItem } from './storage.js';
import { TeachPanel } from './teach-panel.js';
import { TeacherView } from './teacher-view.js';
import { bindTheme } from './theme.js';
import { TrainingPanel } from './training-panel.js';

const PROJECTOR_KEY = 'ai-engineers-projector';
const VIEW_KEY = 'digit-lab-view';
const EPOCH_PAUSE_MS = 140;
const FIRST_DIGIT = 5;

const text = await loadTranslator();
const { t, percent, errorText } = text;
const local = openStorage('localStorage');
const tab = openStorage('sessionStorage');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const notice = new Notice();
const announcer = new Announcer();

const sessions = Object.fromEntries(Object.keys(MODELS).map((name) => [name, new ModelSession(name, { storage: local })]));
/** What the page adds to each network: the last step, the line about the training, the running cycle and the numbers of the last check. */
const extras = Object.fromEntries(Object.keys(MODELS).map((name) => [name, { step: null, note: null, progress: null, metrics: null, version: -1 }]));

let kind = 'mlp';
let live = true;
let samples = [];
/** The neuron the reader has chosen. Until then the picture follows the answer. */
let picked = null;
/** The answer between two epochs: the network of that very moment and what it says about the sheet. */
let glance = null;
let frame = null;

const session = () => sessions[kind];
const ready = () => samples.length > 0;

/** Runs an action of the reader. What it cannot do is said in the words of the page. */
function attempt(action) {
  try {
    return action();
  } catch (error) {
    notice.show(errorText(error));
    return null;
  }
}

/** A line about what has just happened to a network: under the training button and for a screen reader. */
function report(name, note) {
  extras[name].note = note;
  announcer.tell(note);
}

const input = new InputController({
  canvas: byId('pad'),
  onChange: () => {
    extras.mlp.step = null;
    extras.cnn.step = null;
    schedule();
  },
  onError: (error) => notice.show(errorText(error)),
});

const gallery = new Gallery({ text, onPick: (sample) => input.showSample(sample) });
const answer = new AnswerPanel({ text, onPick: pickAnswer, onTrain: () => {
  train();
  reveal(byId('train-all'), { block: 'nearest' });
} });
const teach = new TeachPanel({ text, onStep: takeStep, onWalk: walkThrough, onWeight: () => reveal(byId('cnn-change')) });
const training = new TrainingPanel({ text, onTrain: train, onStop: () => stopTraining(), onMode: setMode });
const log = new LearningLog({ text, onExample: (sample) => {
  input.showSample(sample);
  reveal(byId('pad'), { focus: false });
} });
const networkView = new NetworkView({
  canvas: byId('network-canvas'), loupe: byId('loupe'), text,
  getRows: () => answer.rowsBeside(byId('network-canvas')), onSelect: pickNeuron, onState: syncMotion,
});
const cnnView = new CnnView({
  canvas: byId('cnn-canvas'), stagesHost: byId('cnn-stages'), text,
  getRows: () => answer.rowsBeside(byId('cnn-canvas')), onSelect: showCnnNumber, onState: syncMotion,
});
const neuron = new NeuronInspector({ text, onSelect: pickNeuron, onValues: (values) => networkView.setValues(values), openTable });
const cnnNumber = new CnnInspector({ text, onSelect: (change) => cnnView.choose(change, { byHand: true }), openTable });
const teacher = new TeacherView({ text, getSpeed: () => Number(byId('speed').value), onApply: (request) => attempt(() => finishStep(request)) });
const stages = { mlp: networkView.stage, cnn: cnnView.stage };

/** The network and its answer as the page shows them now: exact for these pixels and these weights, or nothing. */
function shown() {
  const current = session();
  if (current.isCurrent(input.version)) return { network: current.network, result: current.prediction.result };
  if (glance?.session === current && glance.inputVersion === input.version && current.busy) return glance;
  return { network: current.network, result: null };
}

function schedule() {
  frame ??= requestAnimationFrame(() => {
    frame = null;
    refresh();
  });
}

function refresh() {
  const current = session();
  if (!current.busy && !current.isCurrent(input.version)) {
    if (live && hasDrawableInput(input.pixels)) attempt(() => current.recognize(input.pixels, input.version));
    else current.invalidate();
  }
  render();
}

function render() {
  const current = session();
  const extra = extras[kind];
  const { sample, isEmpty } = input;
  const { network, result } = shown();
  if (ready() && !current.busy && extra.version !== current.version) Object.assign(extra, { metrics: current.metrics(), version: current.version });

  renderSheet();
  answer.update({
    session: current, other: sessions[kind === 'mlp' ? 'cnn' : 'mlp'], result, sample, isEmpty, pixels: input.pixels,
    canTrain: ready() && !current.busy && current.mode === 'training',
  });
  if (kind === 'mlp') {
    const selection = picked ?? { layer: 3, index: result?.prediction ?? FIRST_DIGIT };
    networkView.update({ network, version: current.version, result, selection });
    neuron.update({ network, result, selection, canFollow: picked !== null });
    answer.mark(result && selection.layer === 3 ? selection.index : null);
  } else {
    cnnView.update({ result });
    showCnnNumber();
  }
  byId('number-open').hidden = !result;
  teach.update({
    session: current, sample, result, ready: ready(), sheetNumber: input.sheet.number, inputVersion: input.version,
    handled: Boolean(current.prediction?.handled), lastStep: extra.step,
  });
  training.update({ session: current, metrics: extra.metrics, ready: ready(), progress: extra.progress, note: extra.note });
  log.update({ session: current, samples, misses: extra.metrics?.misses ?? null });
  renderSaved();

  const moves = Boolean(result) && !current.busy;
  for (const [name, stage] of Object.entries(stages)) {
    if (stage.wanted !== (moves && name === kind)) stage[moves && name === kind ? 'play' : 'rest']();
  }
  syncMotion();
  if (!current.busy) announcer.update(result ? t('announce.answer', { digit: result.prediction, share: percent(result.confidence) }) : byId('answer-line').textContent);
}

function renderSheet() {
  const { sheet, sample, isEmpty } = input;
  const note = byId('sheet-note');
  gallery.mark(sample);
  write(note, sample ? t(sample.split === 'validation' ? 'sheet.held' : 'sheet.known', { digit: sample.label })
    : sheet.kind === 'picture' ? t('sheet.picture', { name: sheet.name }) : isEmpty ? t('sheet.empty') : t('sheet.drawing'));
  // A long file name is cut on the page.
  note.title = note.textContent;
  enable(byId('undo'), input.canUndo, byId('pad'));
  enable(byId('clear'), !isEmpty, byId('pad'));
  byId('recognize').hidden = live;
  byId('recognize').disabled = session().busy || isEmpty;
}

/** The buttons of the model and the reason why the browser does not keep it. */
function renderSaved() {
  const { busy, trouble } = session();
  for (const id of ['export-model', 'import-model', 'reset-model']) byId(id).disabled = busy;
  byId('save-note').hidden = trouble === null;
  byId('save-choice').hidden = trouble !== 'conflict';
  for (const id of ['save-mine', 'save-other']) byId(id).disabled = busy;
  if (trouble) write(byId('save-reason'), t(`save.${trouble}`));
}

function syncMotion() {
  const stage = stages[kind];
  const button = byId('motion');
  button.disabled = !stage.wanted || !stage.canMove;
  write(button, t(stage.paused ? 'motion.play' : 'motion.pause'));
  byId('speed').disabled = !stage.canMove;
  byId('motion-note').hidden = stage.canMove;
  write(byId('motion-note'), t('motion.reduced'));
}

function pickNeuron(selection) {
  const { result } = shown();
  picked = selection.layer === 3 && selection.index === result?.prediction ? null : selection;
  schedule();
}

function pickAnswer(digit) {
  if (kind === 'mlp') pickNeuron({ layer: 3, index: digit });
  else cnnView.choose({ stage: 'output', digit });
}

/** The window of the convolution moves on its own, so its numbers are written apart from the rest of the page. */
function showCnnNumber() {
  // The picture may move once more after the reader has gone over to the other network.
  if (kind !== 'cnn') return;
  const { network, result } = shown();
  const { selection } = cnnView;
  cnnNumber.update({ network, result, selection, change: extras.cnn.step?.change ?? null });
  write(byId('cnn-caption'), cnnView.caption());
  answer.mark(result && selection.stage === 'output' ? selection.digit : null);
}

/** One step towards this digit. `drawn` is the sheet the reader saw when the button was pressed. */
function planFor(label, drawn) {
  const current = session();
  if (drawn !== input.version) throw new LabError('stepOutdated');
  if (current.isCurrent(drawn) && current.prediction.handled) current.recognize(input.pixels, drawn);
  const selection = kind === 'mlp' ? neuron.mainLink() : cnnNumber.weight;
  return current.planStep(label, { inputVersion: drawn, split: input.sample?.split ?? null, selection });
}

function finishStep(request) {
  const done = session().applyStep(request, { inputVersion: input.version, split: input.sample?.split ?? null });
  Object.assign(extras[kind], { step: done, note: null });
  teach.rest();
  announcer.tell(teach.describe(done));
  schedule();
}

function takeStep(label, drawn) {
  attempt(() => finishStep(planFor(label, drawn)));
}

function walkThrough(label, drawn) {
  attempt(() => teacher.open(planFor(label, drawn)));
}

/** A copy of the network as it is now: the next steps of the training will not change what the page shows. */
function look(current) {
  const network = current.model.parse(JSON.stringify(current.network.toJSON()));
  return { session: current, network, inputVersion: input.version, result: network.forward(input.pixels) };
}

async function train() {
  const name = kind;
  const current = sessions[name];
  // A second press before the button has become "Stop".
  if (current.busy) return;
  const extra = extras[name];
  const progress = { cycle: 0 };
  // With "Answer as I draw" off only the sheet that already has an answer is followed.
  const asked = current.isCurrent(input.version) ? input.version : null;
  const follows = () => session() === current && (live || input.version === asked) && hasDrawableInput(input.pixels);
  Object.assign(extra, { step: null, note: null, progress });
  glance = follows() ? look(current) : null;
  let outcome;
  try {
    const running = current.train({
      onEpoch: ({ cycle, metrics }) => {
        progress.cycle = cycle;
        Object.assign(extra, { metrics, version: current.version });
        if (follows()) glance = look(current);
        schedule();
      },
      pause: () => new Promise((resolve) => setTimeout(resolve, document.hidden || calm.matches ? 0 : EPOCH_PAUSE_MS)),
    });
    schedule();
    outcome = await running;
  } catch (error) {
    notice.show(errorText(error));
  }
  // The reader has stopped this cycle and started another one: the page belongs to that one now.
  if (extra.progress !== progress) return;
  extra.progress = null;
  if (glance?.session === current) glance = null;
  if (outcome === 'done') report(name, t('train.done', { n: current.network.steps }));
  if (follows() && !current.busy) attempt(() => current.recognize(input.pixels, input.version));
  schedule();
}

function stopTraining(name = kind) {
  const item = sessions[name];
  if (item.stop()) report(name, t('train.stopped', { n: item.network.steps }));
  schedule();
}

function setMode(mode) {
  stopTraining();
  session().setMode(mode);
  Object.assign(extras[kind], { step: null, note: null });
  schedule();
}

function setKind(next) {
  if (next !== kind) stopTraining();
  kind = next;
  for (const name of Object.keys(MODELS)) {
    const on = name === kind;
    byId(`tab-${name}`).setAttribute('aria-current', String(on));
    for (const part of document.querySelectorAll(`[data-kind="${name}"]`)) part.hidden = !on;
  }
  schedule();
}

function setLive(value) {
  live = value;
  byId('live').checked = value;
  schedule();
}

function openTable({ title, lead, columns, rows }) {
  write(byId('table-title'), title);
  write(byId('table-lead'), lead);
  byId('table-head').replaceChildren(element('tr', {}, ...columns.map((name) => element('th', { scope: 'col' }, name))));
  byId('table-body').replaceChildren(...rows.map((row) => element('tr', {}, ...row.map((value) => element('td', {}, String(value))))));
  byId('table-dialog').showModal();
  byId('table-scroll').scrollTop = 0;
}

function exportModel(name) {
  attempt(() => {
    const { name: file, text: content } = sessions[name].exportFile();
    const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    const link = element('a', { href: url, download: file });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}

async function importModel(file) {
  if (!file) return;
  const name = kind;
  const current = sessions[name];
  const ticket = current.beginImport();
  try {
    const { sizeLimit } = current.model;
    if (file.size > sizeLimit) throw new LabError('modelTooLarge', { limit: sizeLimit / 1024 / 1024 });
    if (!current.importText(await file.text(), ticket)) return;
    extras[name].step = null;
    report(name, t('train.imported', { n: current.network.steps }));
    schedule();
  } catch (error) {
    // The reader has chosen another file by now, and this one is of no interest any more.
    if (ticket.number === current.imports) notice.show(errorText(error));
  }
}

function resetModel() {
  session().reset();
  extras[kind].step = null;
  report(kind, t('train.reset'));
  byId('reset-dialog').close();
  schedule();
}

/** Both pages are the same lab, so the sheet and the switches go along with the reader. False when the browser did not keep them. */
function rememberView() {
  return writeItem(tab, VIEW_KEY, JSON.stringify({
    kind, live, modes: Object.fromEntries(Object.entries(sessions).map(([name, { mode }]) => [name, mode])), sheet: input.getState(),
  }));
}

function recallView() {
  try {
    return JSON.parse(readItem(tab, VIEW_KEY) ?? 'null');
  } catch {
    // Not our record: the page starts from the beginning.
    return null;
  }
}

function bindLanguage() {
  const link = byId('language');
  const go = () => {
    // When the browser remembers nothing, the choice travels in the address.
    if (!writeItem(local, LANGUAGE_KEY, link.lang)) link.search = `?lang=${link.lang}`;
    rememberView();
    location.assign(link.href);
  };
  /** Lists what the browser does not keep. Returns false when everything can be left. */
  const wouldLose = () => {
    let count = 0;
    for (const [name, item] of Object.entries(sessions)) {
      stopTraining(name);
      if (item.trained && !item.saved) item.save();
      const lost = item.trained && !item.saved;
      byId(`leave-${name}`).hidden = !lost;
      write(byId(`leave-${name}-name`), t(`leave.${name}`, { n: item.network.steps }));
      count += lost;
    }
    byId('leave-hint').hidden = count === 0;
    const drawing = !rememberView() && !input.isEmpty && !input.sample;
    byId('leave-sheet').hidden = !drawing;
    return count > 0 || drawing;
  };
  link.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (wouldLose()) byId('leave-dialog').showModal();
    else go();
  });
  byId('leave-go').addEventListener('click', go);
  for (const button of document.querySelectorAll('[data-export]')) button.addEventListener('click', () => exportModel(button.dataset.export));
}

function bindProjector() {
  const button = byId('large');
  const apply = (on) => {
    document.documentElement.classList.toggle('large', on);
    press(button, on);
  };
  apply(document.documentElement.classList.contains('large'));
  button.addEventListener('click', () => {
    const on = button.getAttribute('aria-pressed') !== 'true';
    writeItem(local, PROJECTOR_KEY, on ? '1' : null);
    apply(on);
  });
}

function bindSheet() {
  byId('undo').addEventListener('click', () => input.undo());
  byId('clear').addEventListener('click', () => input.clear());
  byId('live').addEventListener('change', (event) => setLive(event.target.checked));
  byId('recognize').addEventListener('click', () => {
    attempt(() => session().recognize(input.pixels, input.version));
    render();
  });
  const files = byId('file');
  files.addEventListener('change', () => {
    if (files.files[0]) openPicture(files.files[0]);
    files.value = '';
  });
  const sheet = byId('sheet');
  for (const name of ['dragenter', 'dragover']) {
    sheet.addEventListener(name, (event) => {
      event.preventDefault();
      sheet.classList.add('drop');
    });
  }
  sheet.addEventListener('dragleave', (event) => { if (!sheet.contains(event.relatedTarget)) sheet.classList.remove('drop'); });
  sheet.addEventListener('drop', (event) => {
    event.preventDefault();
    sheet.classList.remove('drop');
    if (event.dataTransfer.files[0]) openPicture(event.dataTransfer.files[0]);
  });
  const typing = () => document.querySelector('dialog[open]') || document.activeElement?.matches('input:not([type="radio"], [type="checkbox"]), select');
  document.addEventListener('paste', (event) => {
    const file = event.clipboardData?.files[0];
    if (file && !typing()) openPicture(file);
  });
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.code === 'KeyZ' && !typing()) {
      event.preventDefault();
      input.undo();
    }
  });
}

function bindView() {
  for (const name of Object.keys(MODELS)) byId(`tab-${name}`).addEventListener('click', () => setKind(name));
  const pressShow = bindSwitch({ path: byId('show-path'), all: byId('show-all') }, (show) => {
    pressShow(show);
    networkView.setShow(show);
  });
  byId('follow').addEventListener('click', () => {
    picked = null;
    schedule();
  });
  byId('number-open').addEventListener('click', () => reveal(byId('number'), { block: 'start' }));
  byId('motion').addEventListener('click', () => stages[kind].setPaused(!stages[kind].paused));
  byId('speed').addEventListener('change', (event) => { for (const stage of Object.values(stages)) stage.speed = Number(event.target.value); });
  addEventListener('resize', schedule);
}

function bindModel() {
  byId('export-model').addEventListener('click', () => exportModel(kind));
  byId('import-model').addEventListener('click', () => byId('model-file').click());
  byId('model-file').addEventListener('change', (event) => {
    importModel(event.target.files[0]);
    event.target.value = '';
  });
  byId('reset-model').addEventListener('click', () => byId('reset-dialog').showModal());
  byId('reset-go').addEventListener('click', resetModel);
  // Another tab of the lab keeps its networks in the same place.
  addEventListener('storage', ({ key, storageArea }) => {
    if (storageArea !== local) return;
    for (const item of Object.values(sessions)) if (key === null || key === item.model.storageKey) item.lookAgain();
    schedule();
  });
  const settle = (action) => () => {
    attempt(action);
    if (session().trouble !== 'conflict') byId('export-model').focus({ preventScroll: true });
    schedule();
  };
  byId('save-mine').addEventListener('click', settle(() => session().save({ force: true })));
  byId('save-other').addEventListener('click', settle(() => {
    if (!session().adopt()) return;
    extras[kind].step = null;
    report(kind, t('train.imported', { n: session().network.steps }));
  }));
}

function bindDialogs() {
  byId('plan-open').addEventListener('click', () => byId('plan-dialog').showModal());
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('click', (event) => {
      // The dialog itself is hit only outside its contents: that is the shaded page around it.
      if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
    });
  }
}

bindTheme(byId('theme'), {
  labels: { dark: t('theme.dark'), light: t('theme.light') },
  onChange: ({ atOnce }) => {
    for (const stage of Object.values(stages)) stage.refreshTheme(atOnce);
    input.paint();
    neuron.paintMap();
  },
});
bindProjector();
bindLanguage();
bindSheet();
bindView();
bindModel();
bindDialogs();

/** The example a page begins with. The reader may have drawn something or chosen a picture while the examples were on their way. */
function showFirst() {
  if (restored || !samples.length || input.reading || input.version !== untouched || input.setState(view?.sheet, samples)) return;
  input.showSample(samples.find(({ label, split }) => label === FIRST_DIGIT && split === 'train'), { keep: false });
}

/** A picture that cannot be read leaves the sheet as it was. If nothing has been there yet, the first example is still due. */
async function openPicture(file) {
  await input.load(file);
  showFirst();
}

let outdated = false;
addEventListener('pageshow', ({ persisted }) => { outdated ||= persisted; });
addEventListener('pagehide', () => {
  for (const item of Object.values(sessions)) item.stop();
  // A page from the memory of the browser reloads itself (start.js) and must not write its old sheet over a newer one.
  if (!outdated) rememberView();
});

const view = recallView();
for (const [name, item] of Object.entries(sessions)) {
  if (view?.modes?.[name] === 'recognition') item.setMode('recognition');
  if (item.loadError) notice.show(errorText(item.loadError));
}
if (!local) notice.show(t('error.storageClosed'));
setLive(view?.live !== false);
const restored = input.setState(view?.sheet, []);
const untouched = input.version;
setKind(Object.hasOwn(MODELS, view?.kind ?? '') ? view.kind : 'mlp');
try {
  samples = await loadDataset();
  for (const item of Object.values(sessions)) item.setSamples(samples);
  gallery.fill(samples);
  showFirst();
} catch (error) {
  // Without the examples there is nothing to train on, but a drawing can still be read.
  notice.show(errorText(error));
}
schedule();
byId('lab').classList.add('ready');
