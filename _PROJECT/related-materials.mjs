// Блок «Что дальше» для сборщиков на Node. Вставляет его related_materials.py, здесь только вызов.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./related_materials.py', import.meta.url));

export function withRelated(html, page) {
  const run = spawnSync('python', ['-X', 'utf8', script, '--apply', page], { input: html, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26 });
  if (run.error) throw new Error(`${page}: не запустился python – ${run.error.message}`);
  if (run.status !== 0) throw new Error(`${page}: ${run.stderr.trim()}`);
  return run.stdout;
}
