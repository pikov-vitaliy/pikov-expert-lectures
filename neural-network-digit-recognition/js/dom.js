export const byId = (id) => document.getElementById(id);

export function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === false || value === null || value === undefined) continue;
    node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}

/** Marks a button as pressed. The attribute is touched only when it changes: a screen reader listens to it. */
export function press(button, on) {
  if (button.getAttribute('aria-pressed') !== String(on)) button.setAttribute('aria-pressed', String(on));
}

/** A button that is about to go off gives its focus to a neighbour: otherwise the focus would be lost. */
function passFocus(button, on, neighbour) {
  if (!on && button === document.activeElement) neighbour.focus({ preventScroll: true });
}

export function enable(button, on, neighbour) {
  passFocus(button, on, neighbour);
  button.disabled = !on;
}

export function show(button, on, neighbour) {
  passFocus(button, on, neighbour);
  button.hidden = !on;
}

/** Holding Enter down must not turn one press into a series of them. */
export function pressOnce(button) {
  button.addEventListener('keydown', (event) => { if (event.repeat && event.key === 'Enter') event.preventDefault(); });
}

/** Brings a part of the page before the eyes of the reader and moves the focus there. */
export function reveal(node, { block = 'center', focus = true } = {}) {
  node.scrollIntoView({ block, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  if (focus) node.focus({ preventScroll: true });
}

/** Writes a text only when it has changed: live regions and selections stay calm. */
export function write(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

/** Buttons of one switch: exactly one of them is pressed. */
export function bindSwitch(buttons, onPick) {
  for (const [value, button] of Object.entries(buttons)) {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') !== 'true') onPick(value);
    });
  }
  return (value) => { for (const [name, button] of Object.entries(buttons)) press(button, name === value); };
}

/** The arrow keys walk through a grid of buttons; the Tab key passes the grid as one stop. */
export function bindGridKeys(grid) {
  const visible = () => [...grid.querySelectorAll('button')].filter((button) => button.offsetParent);
  const stopAt = (active) => { for (const button of grid.querySelectorAll('button')) button.tabIndex = button === active ? 0 : -1; };
  grid.addEventListener('focusin', (event) => stopAt(event.target));
  grid.addEventListener('keydown', (event) => {
    const buttons = visible();
    const index = buttons.indexOf(document.activeElement);
    if (index < 0) return;
    const top = buttons[0].offsetTop;
    const columns = buttons.findIndex((button) => button.offsetTop > top);
    const moves = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns < 0 ? 0 : columns, ArrowUp: columns < 0 ? 0 : -columns, Home: -index, End: buttons.length - 1 - index };
    if (!(event.key in moves)) return;
    event.preventDefault();
    buttons[Math.min(buttons.length - 1, Math.max(0, index + moves[event.key]))].focus();
  });
  /** Puts the Tab stop back on the first visible button. */
  return () => stopAt(visible()[0]);
}
