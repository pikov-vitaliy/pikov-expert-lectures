import { byId, write } from './dom.js';

const NOTICE_MS = 9000;
const SETTLE_MS = 700;

/** The dark line at the bottom of the page: what went wrong, in the words of the page. */
export class Notice {
  constructor() {
    this.host = byId('notice');
    // The reader comes here from some place of the page and must be able to go back to it.
    this.host.addEventListener('focusin', ({ relatedTarget }) => {
      if (relatedTarget && !this.host.contains(relatedTarget)) this.from = relatedTarget;
    });
    byId('notice-close').addEventListener('click', () => this.hide());
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') this.hide(); });
  }

  show(message) {
    write(byId('notice-text'), message);
    this.host.hidden = false;
    this.wait();
  }

  /** The line leaves on its own, but not while somebody reads it: the pointer or the focus is on it. */
  wait() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => (this.host.matches(':hover, :focus-within') ? this.wait() : this.hide()), NOTICE_MS);
  }

  hide() {
    clearTimeout(this.timer);
    if (this.host.contains(document.activeElement)) this.from?.focus();
    this.host.hidden = true;
  }
}

/**
 * The line for a screen reader. It is said when things have calmed down, not on every movement of the pen:
 * first what has just happened, then the answer as it is now.
 */
export class Announcer {
  constructor() {
    this.event = '';
    this.answer = '';
  }

  tell(event) { this.event = event; }

  update(answer) {
    clearTimeout(this.timer);
    if (!this.event && answer === this.answer) return;
    this.timer = setTimeout(() => {
      byId('announcer').textContent = [this.event, answer].filter(Boolean).join(' ');
      this.event = '';
      this.answer = answer;
    }, SETTLE_MS);
  }
}
