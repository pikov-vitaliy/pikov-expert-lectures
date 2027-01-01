// Какие проверки обязан выполнить CI и как убедиться, что он их выполнит.
// Модуль общий для test-release-workflow-order.mjs и test-root-locale-routes.mjs: каждый из них сторожит вызов другого.

/* В шагах с обязательными проверками стоят только прямые вызовы с готовыми словами. Такая строка или выполняется, или останавливает CI.
   Ветвь if, вывод имени файла, многострочный текст в кавычках, перенос обратным апострофом и «|| $true» под этот образец не подходят. */
const SETTINGS = ["$ErrorActionPreference = 'Stop'", '$PSNativeCommandUseErrorActionPreference = $true'];
const DIRECT_CALL = /^(?:node|npm|python|powershell)(?: (?:'[\w:]+'|[\w.\\:-]+))+$/u;
const PLAYWRIGHT = '& .\\_PROJECT\\.browser-node\\node_modules\\.bin\\playwright.cmd install chromium';
// Решение учебного задания проверяется в своей папке, поэтому стоит отдельным блоком в конце шага.
const LESSON_BLOCK = [
  'Push-Location .\\29-07-2026\\code',
  'try {',
  '$env:REGISTRY_MODULE = \'step3_student_solution\'',
  'python -m unittest test_student test_examples -v',
  '}',
  'finally {',
  // причина: строка взята из workflow как есть. Она только убирает переменную после проверки, а код проверки не меняет.
  'Remove-Item Env:REGISTRY_MODULE -ErrorAction SilentlyContinue',
  'Pop-Location',
  '}',
];
// Обязательна каждая проверка этих шагов. Новую дописывают и в workflow, и сюда.
export const CONTENT_COMMANDS = [
  'node --test .\\_PROJECT\\test-international-content-currentness.mjs',
  'node .\\_PROJECT\\test-platform-content-currentness.mjs',
  'node --test .\\_PROJECT\\test-catalogue-link.mjs',
  'python -X utf8 .\\_PROJECT\\related_materials.py --check',
  'python -X utf8 .\\gost56939-webinars\\_build\\build.py --check',
  'node --test .\\_PROJECT\\test-related-materials.mjs',
  'node --test .\\_PROJECT\\test-evergreen-course-dates.mjs',
  'node --test .\\_PROJECT\\test-main-rbpo-publication.mjs',
  'node --test .\\_PROJECT\\test-dast-publication.mjs',
  'node --test .\\dast\\_build\\test-practice-commands.mjs',
  'node --test .\\_PROJECT\\test-kapo-gost.mjs',
  'node --test .\\_PROJECT\\test-reverse-video.mjs',
  'node --test .\\_PROJECT\\test-fstec-sdlc.mjs',
  'node --test .\\_PROJECT\\test-kapo-lesson.mjs',
  'python -X utf8 .\\56939-lections\\EP01\\_build\\pages.py --check',
  'python -X utf8 .\\fuzz-kit\\_build\\build.py --check',
  'python -X utf8 .\\56939-lections\\_build\\series.py --check',
  'python .\\_PROJECT\\test-release-links.py',
  'python -X utf8 .\\_PROJECT\\test-document-links.py',
  'node --test .\\_PROJECT\\test-release-workflow-order.mjs',
  'node --test .\\_PROJECT\\test-release-provenance.mjs',
  'node --test .\\_PROJECT\\test-deploy-manifest-boundary.mjs',
  'node --test .\\_PROJECT\\test-root-learning-paths.mjs',
  'node --test .\\_PROJECT\\test-root-bilingual.mjs',
  'node --test .\\_PROJECT\\test-home-search.mjs',
  'node --test .\\_PROJECT\\test-home-build.mjs',
  'node --test .\\_PROJECT\\test-catalogue-coverage.mjs',
  'node --test .\\_PROJECT\\test-root-professional-profile.mjs',
  'node --test .\\_PROJECT\\test-root-locale-routes.mjs',
  'python -X utf8 .\\_PROJECT\\home\\build.py --check',
  'node .\\_PROJECT\\build-root-locales.mjs --check',
  'node .\\_PROJECT\\build-new-site.mjs --check',
  'node --test .\\_PROJECT\\test-new-site-catalogue.mjs',
  'node --test .\\_PROJECT\\test-new-site.mjs',
  'node .\\threats\\_build\\build.mjs --check',
  'node --test .\\_PROJECT\\test-threats-catalogue.mjs',
  'node --test .\\_PROJECT\\test-threats-release-boundary.mjs',
  'node --test .\\_PROJECT\\test-public-affiliation-hygiene.mjs',
  'powershell -NoProfile -ExecutionPolicy Bypass -File .\\_PROJECT\\test-public-release-independence.ps1 -PolicySelfTest',
  'node --test .\\_PROJECT\\test-tz-landing.mjs',
  'node .\\tz\\tools\\build-tz-landing.mjs --check',
  'node --test .\\_PROJECT\\test-spdx-page-metadata.mjs',
  'node .\\_PROJECT\\update-spdx-page-metadata.mjs --root .\\spdx --check',
  'node --test .\\_PROJECT\\test-generated-artifact-determinism.mjs',
  'node .\\_PROJECT\\test-pentest-materials.mjs',
  'python .\\appsec-lections\\_build\\security_regression_tests.py -v',
  'python .\\pentest\\lab\\dvwa-safety-test.py -v',
  'python .\\pentest\\lab\\juice-shop-safety-test.py -v',
];
export const BROWSER_COMMANDS = [
  'node --test .\\_PROJECT\\test-course-map.mjs',
  'node --test .\\dast\\_build\\test-render-pdfs.mjs',
  'node --test .\\_PROJECT\\test-5485-tables.mjs',
  'node --test .\\_PROJECT\\test-27-07-accessible-handout.mjs',
  'node --test .\\_PROJECT\\test-main-rbpo-layout.mjs',
  'node --test .\\_PROJECT\\test-is-course.mjs',
  'node --test .\\_PROJECT\\test-builders-arguments.mjs',
  'node --test .\\_PROJECT\\test-27001-content.mjs',
  'node .\\_PROJECT\\test-layout-accessibility-regressions.mjs',
  'node .\\_PROJECT\\qa-root-index.mjs',
  'node .\\_PROJECT\\qa-root-locale-routes.mjs',
  'node .\\_PROJECT\\qa-catalogue-completeness.mjs',
  'node .\\_PROJECT\\qa-related-materials.mjs',
  'node .\\_PROJECT\\qa-former-employer.mjs',
  'node --test .\\_PROJECT\\qa-tz-navigation.mjs',
  'node .\\_PROJECT\\qa-pentest-ui.mjs',
  'node .\\_PROJECT\\qa-appsec-layout.mjs',
  'node .\\_PROJECT\\qa-threats-catalogue.mjs',
  'python -X utf8 .\\kapo\\_build\\test_ui.py',
  'python -X utf8 .\\kapo\\_build\\test_home.py',
  'python -X utf8 .\\kapo\\lesson\\_build\\test_lesson.py',
  'python -X utf8 .\\kapo\\lesson\\_build\\test_prompter_all.py own brief search time keys asks field',
];

/* Сборка выпуска – не список вызовов, а сценарий с ветвями, поэтому он сверяется дословно и целиком: return, отключённая ветвь
   или лишняя строка меняют его, даже если все нужные команды на месте. Меняется шаг – меняется и этот список. */
const RELEASE_BUILD = [
  ...SETTINGS,
  '$sourceCommit = (git rev-parse --verify HEAD).Trim().ToLowerInvariant()',
  "if ($sourceCommit -notmatch '^[0-9a-f]{40}$') {",
  'throw "Could not resolve the exact workflow source commit: $sourceCommit"',
  '}',
  "$isAcceptedMain = $env:GITHUB_EVENT_NAME -eq 'push' -and $env:GITHUB_REF -eq 'refs/heads/main'",
  'if ($isAcceptedMain) {',
  'powershell -NoProfile -ExecutionPolicy Bypass -File .\\_PROJECT\\build-release.ps1 -FailOnIssues -AcceptedSourceCommit $sourceCommit',
  '}',
  'else {',
  'powershell -NoProfile -ExecutionPolicy Bypass -File .\\_PROJECT\\build-release.ps1 -FailOnIssues',
  '}',
  '"RELEASE_SOURCE_COMMIT=$sourceCommit" | Out-File -FilePath $env:GITHUB_ENV -Encoding utf8 -Append',
  '"RELEASE_ACCEPTED_MAIN=$($isAcceptedMain.ToString().ToLowerInvariant())" | Out-File -FilePath $env:GITHUB_ENV -Encoding utf8 -Append',
];

// Проверки уже собранного выпуска.
export const RELEASE_COMMANDS = ['node .\\_PROJECT\\browser-qa.mjs', 'node .\\_PROJECT\\qa-dast.mjs'];

/* Свойства, с которыми задание и шаг точно выполнятся и остановят CI на ошибке. Любое другое считается отключением.
   Перечислить разрешённое проще, чем все записи запрещённого: if: false, "if": false, if : false и ? if для YAML одно и то же. */
const allowed = keys => new RegExp(`^(?:${keys}):(?:\\s|$)`, 'u');
const JOB_KEYS = allowed('name|runs-on|steps|env|permissions|timeout-minutes');
const STEP_KEYS = allowed('name|id|uses|with|run|shell|env|working-directory|timeout-minutes');

const CONTENT_STEP = 'Run content regression tests';

/** Свойства одного уровня YAML: строка с ключом и всё, что вложено в него ниже. Комментарии и пустые строки свойствами не считаются.
    Текст с другим отступом до первого свойства получает имя, которого нет среди разрешённых: что в нём записано, разбор не знает. */
function properties(lines, indent) {
  const found = [], here = new RegExp(`^ {${indent}}[^\\s#]`, 'u');
  for (const line of lines) {
    if (here.test(line)) found.push({ head: line.slice(indent).trimEnd(), lines: [] });
    else if (found.length) found.at(-1).lines.push(line);
    else if (/^\s*[^\s#]/u.test(line)) found.push({ head: `другой отступ: ${line.trim()} (нужно пробелов: ${indent}, как сейчас)`, lines: [] });
  }
  return found;
}
const named = (list, key) => list.find(({ head }) => head.startsWith(`${key}:`));
const withoutComment = text => text.replace(/(^|\s)#.*$/u, '').trim();
const valueOf = item => withoutComment(item?.head.replace(/^[\w-]+:/u, '') ?? '').replace(/^(["'])(.*)\1$/u, '$2');

/** Элемент списка steps. Команды берутся только из «run: |» или из одной строки: в других записях YAML склеивает строки в одну. */
function readStep({ head, lines }) {
  const own = properties([`       ${head.slice(1)}`, ...lines], 8); // вместо чёрточки – пробел: первое свойство встаёт на один уровень с остальными
  const run = named(own, 'run'), value = valueOf(run);
  const block = /^\|[-+]?$/u.test(value) ? run.lines.filter(line => line.trim()) : null;
  // Блок «|» кончается на первой строке левее его начала. Дальше YAML ждёт только комментарии, а команду не прочитает.
  const left = block?.findIndex(line => line.search(/[^ ]/u) < block[0].search(/[^ ]/u)) ?? -1, torn = left < 0 ? undefined : block.slice(left).find(line => !/^\s*#/u.test(line));
  const commands = (block ?? [value]).map(withoutComment).filter(Boolean);
  return { name: valueOf(named(own, 'name')) || 'без имени', shell: valueOf(named(own, 'shell')), own, commands, torn };
}

/** Задание, в котором стоят обязательные проверки: его свойства и шаги по порядку. */
function checksJob(text) {
  const jobs = properties(named(properties(text.split(/\r?\n/u), 0), 'jobs')?.lines ?? [], 2).map(({ lines }) => {
    const own = properties(lines, 4), items = properties(named(own, 'steps')?.lines ?? [], 6);
    return { own, listed: items.length > 0 && items.every(({ head }) => head.startsWith('- ')), steps: items.map(readStep) };
  });
  return jobs.find(({ steps }) => steps.some(({ name }) => name === CONTENT_STEP)) ?? jobs[0] ?? { own: [], steps: [] };
}
export const workflowSteps = text => checksJob(text).steps;

/** Какие обязательные команды CI не выполнит или выполнит не в своём месте. Пустой список – всё на месте. */
export function requiredChecksProblems(text) {
  const { own, listed, steps } = checksJob(text), problems = [];
  // YAML допускает и другие отступы, но разбор читает только нынешние: чужую запись он отклоняет, а не угадывает.
  if (!named(own, 'steps')) return ['у задания другие отступы, его свойства не проверить: нужно 4 пробела, как сейчас'];
  if (!listed) return ['у шагов другие отступы, их не проверить: нужно 6 пробелов перед «- name» и 8 перед остальными свойствами, как сейчас'];
  const at = name => steps.findIndex(step => step.name === name);
  const places = [CONTENT_STEP, 'Install pinned browser test dependency', 'Run focused browser regression tests', 'Build release archives', 'Run release browser QA'].map(at);
  const [content, install, browser, release, unpacked] = places;
  if (places.some((place, n) => place < 0 || place <= places[n - 1])) problems.push(`порядок шагов: ${places}`);
  if (text.includes('<#')) problems.push('в командах есть блочный комментарий <# #>, разбор строк его не видит');
  for (const { head } of own) if (!JOB_KEYS.test(head)) problems.push(`всё задание может быть пропущено или не остановит CI: «${head}»`);
  for (const { name, own: keys } of steps) for (const { head } of keys) if (!STEP_KEYS.test(head)) problems.push(`шаг «${name}» может быть пропущен или не остановит CI: «${head}»`);
  for (const { name, torn } of steps) if (torn) problems.push(`${name}: YAML не прочитает «${torn.trim()}»: строка левее начала блока run`);
  const need = (index, command) => {
    const line = steps[index]?.commands.indexOf(command) ?? -1;
    if (line < 0) problems.push(`${steps[index]?.name}: не выполняется «${command}»`);
    // Команда после exit или return записана, но до неё не дойдёт.
    else if (steps[index].commands.slice(0, line).some(x => /^(?:exit|return)\b/u.test(x))) problems.push(`${steps[index].name}: до «${command}» не дойдёт`);
  };
  need(install, PLAYWRIGHT);
  // Без этой строки PowerShell пропускает ненулевой код выхода команды и идёт дальше.
  for (const index of places) need(index, SETTINGS[1]);
  for (const [index, listed] of [[content, CONTENT_COMMANDS], [browser, BROWSER_COMMANDS], [unpacked, RELEASE_COMMANDS]]) for (const command of listed) need(index, command);
  for (const { name, shell, commands } of places.flatMap(index => steps[index] ?? [])) {
    // Обе настройки действуют, только если стоят первыми, а ниже их никто не меняет. В другой оболочке их нет вовсе.
    if (SETTINGS.some((line, n) => commands[n] !== line) || commands.slice(SETTINGS.length).some(line => /ErrorActionPreference\s*=/u.test(line)) || shell !== 'pwsh') problems.push(`${name}: шаг не остановится на первой ошибке`);
  }
  const built = steps[release]?.commands ?? [], other = [...RELEASE_BUILD, undefined].findIndex((line, n) => built[n] !== line);
  if (other >= 0) problems.push(`Build release archives: сценарий сборки не тот, что записан в ci-checks.mjs; строка ${other + 1}: «${built[other] ?? 'нет'}», а нужна «${RELEASE_BUILD[other] ?? 'никакая'}»`);
  for (const [index, block, listed] of [[content, LESSON_BLOCK, CONTENT_COMMANDS], [install, []], [browser, [], BROWSER_COMMANDS], [unpacked, [], RELEASE_COMMANDS]]) {
    if (!steps[index]) continue;
    const { name, commands } = steps[index], end = commands.length - block.length;
    if (commands.slice(end).join('\n') !== block.join('\n')) problems.push(`${name}: блок в конце шага не тот: «${block.join('; ')}»`);
    for (const line of commands.slice(SETTINGS.length, end)) {
      if (!DIRECT_CALL.test(line) && line !== PLAYWRIGHT) problems.push(`${name}: не прямой вызов «${line}»`);
      else if (listed && !listed.includes(line) && !line.startsWith('python -m pip install ')) problems.push(`${name}: «${line}» нет в перечне обязательных (ci-checks.mjs), и пропажу этой команды никто не заметит`);
    }
  }
  return problems;
}
