import { GLYPHS } from '/shared/glyphs.js';

const SVG = 'http://www.w3.org/2000/svg';

/** A digit of 5×7 cells: the shapes the examples of the set are made of. */
export function createPixelDigit(svg) {
  svg.setAttribute('viewBox', '0 0 5 7');
  const cells = Array.from({ length: 35 }, (_, index) => {
    const cell = document.createElementNS(SVG, 'rect');
    cell.setAttribute('x', index % 5 + 0.03);
    cell.setAttribute('y', Math.floor(index / 5) + 0.03);
    cell.setAttribute('width', 0.94);
    cell.setAttribute('height', 0.94);
    svg.append(cell);
    return cell;
  });
  /** `strength` from 0 to 1: a doubtful answer is written in pale ink. */
  return (digit, strength = 1) => {
    svg.style.setProperty('--strength', String(0.22 + 0.78 * strength));
    cells.forEach((cell, index) => {
      cell.classList.toggle('on', digit !== null && GLYPHS[digit][Math.floor(index / 5)][index % 5] === '1');
    });
  };
}
