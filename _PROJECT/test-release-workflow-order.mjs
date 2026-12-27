import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const projectDir = dirname(fileURLToPath(import.meta.url));
const runbook = readFileSync(resolve(projectDir, 'OPERATIONS_RUNBOOK.md'), 'utf8');
const deploy = readFileSync(resolve(projectDir, 'deploy-hosting.ps1'), 'utf8');
const workflow = readFileSync(resolve(projectDir, '..', '.github', 'workflows', 'site-checks.yml'), 'utf8');
const gitignore = readFileSync(resolve(projectDir, '..', '.gitignore'), 'utf8');
const affiliationGuard = readFileSync(resolve(projectDir, 'test-public-affiliation-hygiene.mjs'), 'utf8');
const releaseIndependenceGuard = readFileSync(resolve(projectDir, 'test-public-release-independence.ps1'), 'utf8');
const browserPackage = JSON.parse(readFileSync(resolve(projectDir, '.browser-node', 'package.json'), 'utf8'));
const browserLock = JSON.parse(readFileSync(resolve(projectDir, '.browser-node', 'package-lock.json'), 'utf8'));

const RETIRED_VKR_JPG_HASHES = [
  '284482990cba7f331572ebea2f8a98dde900aa5432c32ab0a7428e83fd33b6d8',
  '053dcabf7cdf2b90c1a17bb8e784622bdfcd9b644a318f9136704d6032b06e14',
  '29903ed8a2fb5d4d2bc2f04cce7e7a0a518efd1aacbbbe8bdafedaf4d1169d63',
  'fd487f72c6b891514fc3a9c371d4b98d170049be57fac7d419befb157fdef68e',
  'ea0e1d060d2fe0e941800a581c6a9a579c7c268eef9dc975edd26690a4bf1ca7',
  '77239f856e1cfe3f8d1d961195655517abe156888ef718858bfb1efe0363252e',
];

test('runbook never stages the whole workspace', () => {
  assert.doesNotMatch(runbook, /^git add -A\s*$/mu);
  assert.match(runbook, /git add --/);
  assert.match(runbook, /pc\//);
});

test('accepted SHA is pushed and CI-verified before deployment', () => {
  const commit = runbook.indexOf('git commit');
  const push = runbook.indexOf('git push');
  const ci = runbook.indexOf('gh run watch');
  const deployStart = runbook.indexOf('deploy-hosting.ps1', ci);
  assert.ok(commit >= 0 && push > commit, 'push must follow commit');
  assert.ok(ci > push, 'CI watch must follow push');
  assert.ok(deployStart > ci, 'deploy must follow successful CI verification');
  assert.match(runbook, /точн(?:ого|ый) SHA/iu);
});

test('deployment accepts only the merged commit refreshed from origin/main', () => {
  const prChecks = runbook.indexOf('gh pr checks');
  const prMerge = runbook.indexOf('gh pr merge');
  const mergedState = runbook.indexOf("$mergedPr.state -ne 'MERGED'", prMerge);
  const switchMain = runbook.indexOf('git switch main', prMerge);
  const pullMain = runbook.indexOf('git pull --ff-only origin main', switchMain);
  const acceptedSha = runbook.indexOf('$acceptedSha = git rev-parse origin/main', pullMain);
  const exactHead = runbook.indexOf("git rev-parse HEAD) -ne $acceptedSha", acceptedSha);
  const exactCiList = runbook.indexOf('gh run list --commit $acceptedSha', acceptedSha);
  const exactCiWatch = runbook.indexOf('gh run watch', exactCiList);
  const exactCiSuccess = runbook.indexOf("$acceptedResult.conclusion -ne 'success'", exactCiWatch);
  const releaseSection = runbook.indexOf('## 6.');
  const deploymentBuild = runbook.indexOf('build-release.ps1', releaseSection);
  const deployment = runbook.indexOf('deploy-hosting.ps1', releaseSection);

  assert.ok(prChecks >= 0 && prMerge > prChecks, 'required PR checks must precede explicit merge');
  assert.ok(mergedState > prMerge && switchMain > mergedState, 'verify that the PR was merged into main');
  assert.ok(switchMain > prMerge, 'checkout main only after PR merge');
  assert.ok(pullMain > switchMain, 'refresh local main from origin/main');
  assert.ok(acceptedSha > pullMain, 'derive accepted SHA from refreshed origin/main');
  assert.ok(exactHead > acceptedSha, 'verify local HEAD equals accepted origin/main SHA');
  assert.ok(exactCiList > acceptedSha, 'select the CI run by exact accepted main SHA');
  assert.ok(exactCiWatch > exactCiList, 'wait for the exact accepted main SHA CI run');
  assert.ok(exactCiSuccess > exactCiWatch, 'require a successful conclusion for the exact main SHA');
  assert.ok(deploymentBuild > exactCiSuccess, 'build deployment artifacts only after accepted main SHA CI');
  assert.ok(deployment > deploymentBuild, 'deploy only after the post-acceptance build');
});

test('build, independence check and deploy use one explicit release date', () => {
  assert.match(runbook, /\$releaseDate\s*=\s*'<YYYY-MM-DD>'/);
  assert.match(runbook, /\$releaseIndex\s*=\s*"\.\\_PROJECT\\RELEASE_INDEX_\$releaseDate\.json"/);
  assert.doesNotMatch(
    runbook,
    /^powershell .*build-release\.ps1(?!.*-ReleaseDate \$releaseDate).*$/gmu,
  );
  assert.doesNotMatch(
    runbook,
    /^powershell .*test-public-release-independence\.ps1(?!.*-ReleaseIndex \$releaseIndex).*$/gmu,
  );
  for (const command of [
    'deploy-hosting.ps1',
    'hosting-check.ps1',
  ]) {
    assert.match(runbook, new RegExp(`${command.replaceAll('.', '\\.')} -ReleaseDate \\$releaseDate`));
  }
  assert.match(runbook, /\$env:RELEASE_DATE=\$releaseDate; node \.\\_PROJECT\\browser-qa-online\.mjs/);
});

test('local release and deployment both enforce public independence', () => {
  assert.match(runbook, /test-public-release-independence\.ps1/);
  assert.match(deploy, /test-public-release-independence\.ps1/);
  assert.match(deploy, /-ReleaseIndex \$releaseIndexPath/);
});

/** Шаги workflow по порядку: имя, свойства и команды, которые правда выполняются (без пустых строк и комментариев). */
function workflowSteps(text) {
  return text.split(/^ {6}- name: /mu).slice(1).map(part => {
    const [name, ...lines] = part.split(/\r?\n/u);
    const run = lines.findIndex(line => /^ {8}run:/u.test(line));
    const inline = run < 0 ? '' : lines[run].replace(/^ {8}run:\s*\|?-?\s*/u, '');
    const body = run < 0 ? [] : [inline, ...lines.slice(run + 1)];
    // Комментарий в конце строки – не команда; свойства шага берутся и после многострочного run.
    const commands = body.filter(line => !/^ {8}\S/u.test(line)).map(line => line.replace(/(^|\s)#.*$/u, '').trim()).filter(Boolean);
    return { name: name.trim(), keys: lines.filter(line => /^ {8}\S/u.test(line)).join('\n'), commands };
  });
}

/** Какие обязательные команды CI не выполнит или выполнит не в своём месте. Пустой список – всё на месте. */
function requiredChecksProblems(text) {
  const steps = workflowSteps(text), problems = [];
  const at = name => steps.findIndex(step => step.name === name);
  const [content, install, browser, release] = ['Run content regression tests', 'Install pinned browser test dependency', 'Run focused browser regression tests', 'Build release archives'].map(at);
  if (!(content >= 0 && content < install && install < browser && browser < release)) problems.push(`порядок шагов: ${[content, install, browser, release]}`);
  if (text.includes('<#')) problems.push('в командах есть блочный комментарий <# #>, разбор строк его не видит');
  if (/^ {4}(?:if|continue-on-error):/mu.test(text)) problems.push('всё задание может быть пропущено или не остановит CI');
  for (const step of steps) if (/^ {8}(?:if|continue-on-error):/mu.test(step.keys)) problems.push(`шаг «${step.name}» может быть пропущен или не остановит CI`);
  const need = (index, command) => {
    const line = steps[index]?.commands.findIndex(x => x === command) ?? -1;
    if (line < 0) problems.push(`${steps[index]?.name}: не выполняется «${command}»`);
    // Команда после exit или return записана, но до неё не дойдёт.
    else if (steps[index].commands.slice(0, line).some(x => /^(?:exit|return)\b/u.test(x))) problems.push(`${steps[index].name}: до «${command}» не дойдёт`);
  };
  need(install, PLAYWRIGHT);
  // Без этой строки PowerShell пропускает ненулевой код выхода команды и идёт дальше.
  for (const index of [content, install, browser, release]) need(index, SETTINGS[1]);
  for (const command of CONTENT_COMMANDS) need(content, command);
  for (const command of BROWSER_COMMANDS) need(browser, command);
  for (const { name, keys, commands } of [content, install, browser, release].flatMap(index => steps[index] ?? [])) {
    // Обе настройки действуют, только если стоят первыми, а ниже их никто не меняет. В другой оболочке их нет вовсе.
    if (SETTINGS.some((line, n) => commands[n] !== line) || commands.slice(SETTINGS.length).some(line => /ErrorActionPreference\s*=/u.test(line)) || !/^ {8}shell: pwsh\s*$/mu.test(keys)) problems.push(`${name}: шаг не остановится на первой ошибке`);
  }
  for (const [index, block, listed] of [[content, LESSON_BLOCK, CONTENT_COMMANDS], [install, []], [browser, [], BROWSER_COMMANDS]]) {
    if (!steps[index]) continue;
    const { name, commands } = steps[index], end = commands.length - block.length;
    if (commands.slice(end).join('\n') !== block.join('\n')) problems.push(`${name}: блок в конце шага не тот: «${block.join('; ')}»`);
    for (const line of commands.slice(SETTINGS.length, end)) {
      if (!DIRECT_CALL.test(line) && line !== PLAYWRIGHT) problems.push(`${name}: не прямой вызов «${line}»`);
      else if (listed && !listed.includes(line) && !line.startsWith('python -m pip install ')) problems.push(`${name}: «${line}» нет в перечне обязательных, и пропажу этой команды никто не заметит`);
    }
  }
  return problems;
}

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
const CONTENT_COMMANDS = [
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
  'node --test .\\_PROJECT\\test-56939-audio.mjs',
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
const BROWSER_COMMANDS = [
  'node --test .\\_PROJECT\\test-course-map.mjs',
  'node --test .\\dast\\_build\\test-render-pdfs.mjs',
  'node --test .\\_PROJECT\\test-5485-tables.mjs',
  'node --test .\\_PROJECT\\test-27-07-accessible-handout.mjs',
  'node --test .\\_PROJECT\\test-main-rbpo-layout.mjs',
  'node --test .\\_PROJECT\\test-is-course.mjs',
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
];

test('CI runs the static content and workflow regression tests', () => {
  assert.deepEqual(requiredChecksProblems(workflow), []);
  assert.ok(workflowSteps(workflow).length > 15, 'workflow steps were not parsed');
  const after = workflowSteps(workflow).find(step => step.name === 'Run release browser QA');
  assert.ok(after.commands.includes('node .\\_PROJECT\\browser-qa.mjs'));
});

test('A required CI command that is commented out, moved or skipped is noticed', t => {
  const text = workflow.replace(/\r\n/gu, '\n');
  const check = '          python -X utf8 .\\_PROJECT\\related_materials.py --check\n';
  const browserCheck = '          node .\\_PROJECT\\qa-related-materials.mjs\n';
  const nodeCheck = '          node --test .\\_PROJECT\\test-related-materials.mjs\n';
  const builderCheck = '          node --test .\\_PROJECT\\test-home-build.mjs\n';
  const coverageCheck = '          node --test .\\_PROJECT\\test-catalogue-coverage.mjs\n';
  const catalogueCheck = '          node .\\_PROJECT\\qa-catalogue-completeness.mjs\n';
  const content = '      - name: Run content regression tests\n';
  const releaseQa = '          node .\\_PROJECT\\browser-qa.mjs\n';
  for (const piece of [check, browserCheck, nodeCheck, builderCheck, coverageCheck, catalogueCheck, content, releaseQa]) assert.equal(text.split(piece).length, 2, piece);
  const stepText = name => { const from = text.indexOf(`      - name: ${name}\n`); return text.slice(from, text.indexOf('      - name: ', from + 10)); };
  const browserStep = stepText('Run focused browser regression tests'), releaseStep = stepText('Build release archives');
  for (const [broken, words] of [
    [text.replace(check, check.replace('python', '# python')), /не выполняется «python -X utf8 .*related_materials\.py --check»/],
    [text.replace(check, check.replace(' --check', '')), /не выполняется «python -X utf8 .*related_materials\.py --check»/],
    [text.replace(check, check.replace('\n', ' || $true\n')), /не выполняется «python/],
    // причина: обязательные проверки записаны полной командой своего шага, поэтому сообщение называет шаг и команду.
    [text.replace(nodeCheck, nodeCheck.replace('node', '#node')), /content regression tests: не выполняется «node --test .*test-related-materials\.mjs»/],
    [text.replace(nodeCheck, `          Write-Host "skipped" # ${nodeCheck.trim()}\n`), /content regression tests: не выполняется «node --test .*test-related-materials\.mjs»/],
    [text.replace(builderCheck, ''), /content regression tests: не выполняется «node --test .*test-home-build\.mjs»/],
    [text.replace(coverageCheck, ''), /content regression tests: не выполняется «node --test .*test-catalogue-coverage\.mjs»/],
    [text.replace(catalogueCheck, ''), /browser regression tests: не выполняется «node .*qa-catalogue-completeness\.mjs»/],
    [text.replace(catalogueCheck, '').replace(releaseQa, releaseQa + catalogueCheck), /browser regression tests: не выполняется «node .*qa-catalogue-completeness\.mjs»/],
    [text.replace(browserStep, `        if: false\n${browserStep}`), /может быть пропущен/],
    [text.replace(browserCheck, '').replace(releaseQa, releaseQa + browserCheck), /browser regression tests: не выполняется «node .*qa-related-materials\.mjs»/],
    [text.replace(browserStep, '').replace(releaseStep, releaseStep + browserStep), /порядок шагов/],
    [text.replace(content, `${content}        if: false\n`), /шаг «Run content regression tests» может быть пропущен/],
    // причина: это испорченный образец, проверка обязана его отклонить; в самом workflow такой строки нет.
    [text.replace(content, `${content}        continue-on-error: true\n`), /не остановит CI/],
    [text.replace(browserStep, browserStep.replace('$PSNativeCommandUseErrorActionPreference = $true', '')), /browser regression tests: не выполняется «\$PSNative/],
    [text.replace(check, `          exit 0\n${check}`), /не дойдёт/],
    [text.replace(check, `          <#\n${check}          #>\n`), /блочный комментарий/],
    [text.replace(check, `${check}          node --test .\\_PROJECT\\test-tomorrow.mjs\n`), /«node --test .*test-tomorrow\.mjs» нет в перечне обязательных/],
    [text.replace(browserCheck, `${browserCheck}          node .\\_PROJECT\\qa-tomorrow.mjs\n`), /browser regression tests: «node .*qa-tomorrow\.mjs» нет в перечне обязательных/],
    [text.replace('    runs-on:', '    if: false\n    runs-on:'), /всё задание может быть пропущено/],
    [text.replace(browserStep, browserStep.replace('shell: pwsh', 'shell: powershell')), /browser regression tests: шаг не остановится на первой ошибке/],
    [text.replace(browserStep, browserStep.replace('run: |', 'run: >')), /browser regression tests: шаг не остановится на первой ошибке/],
    [text.replace(releaseStep, releaseStep.replace(/( {10})(\$PSNative.*\n)/u, '$1if ($false) {\n$1$2$1}\n')), /Build release archives: шаг не остановится на первой ошибке/],
    [text.replace(browserCheck, `          $PSNativeCommandUseErrorActionPreference = $false\n${browserCheck}`), /browser regression tests: шаг не остановится на первой ошибке/],
    [text.replace('          try {\n            $env:REGISTRY_MODULE', '          if ($false) {\n            $env:REGISTRY_MODULE'), /блок в конце шага не тот/],
    [text.replace('            python -m unittest test_student test_examples -v\n', ''), /блок в конце шага не тот/],
  ]) {
    assert.notEqual(broken, text);
    assert.match(requiredChecksProblems(broken).join('; '), words);
  }
  // Каждая обязательная команда по очереди остаётся в своём шаге, но не выполняется или не может остановить CI.
  const disabled = {
    удалена: () => '',
    'ветвь if в одну строку': line => `if ($false) { ${line} }`,
    'ветвь if': line => `if ($false) {\n            ${line}\n          }`,
    'вывод имени файла': line => `Write-Host "${line.match(/[\w-]+\.(?:mjs|py|ps1)/u)[0]}"`,
    'вывод всей команды': line => `Write-Host '${line}'`,
    'текст внутри другой команды': line => `python -c "\n          ${line}\n          "`,
    'продолжение строки выше': line => `python --version \`\n          ${line}`,
    // причина: это образец того, что тест обязан заметить.
    'ошибка проглочена блоком': line => `try {\n            ${line}\n          } catch { }`,
    'ошибка проглочена в строке': line => `${line} || $true`,
    'функция, которую никто не вызывает': line => `function skipped {\n            ${line}\n          }`,
  };
  let planted = 0;
  for (const [name, commands] of [['Run content regression tests', CONTENT_COMMANDS], ['Run focused browser regression tests', BROWSER_COMMANDS]]) for (const command of commands) {
    const step = stepText(name), line = `          ${command}\n`;
    assert.equal(step.split(line).length, 2, command);
    for (const [how, change] of Object.entries(disabled)) {
      const found = requiredChecksProblems(text.replace(step, () => step.replace(line, () => (change(command) ? `          ${change(command)}\n` : ''))));
      assert.ok(found.length > 0 && found.every(problem => problem.startsWith(`${name}: `)), `${how}: «${command}»: ${found.join('; ') || 'не замечено'}`);
      planted++;
    }
  }
  assert.ok(planted > 500, `внесённых ошибок только ${planted}`);
  t.diagnostic(`обязательных команд ${CONTENT_COMMANDS.length + BROWSER_COMMANDS.length}, внесённых ошибок ${planted}`);
  assert.deepEqual(requiredChecksProblems(text.replace(check, `          # пояснение\n\n${check}`)), [], 'a comment next to the command changes nothing');
  assert.deepEqual(requiredChecksProblems(text.replaceAll('\n', '\r\n')), [], 'line endings do not matter');
});

test('CI exposes a manual exact-ref recovery trigger', () => {
  assert.match(
    workflow,
    /^\s{2}workflow_dispatch:\s*$/mu,
    'operators need a fail-closed way to run the same workflow when a push event is not delivered',
  );
});

test('CI checks the complete changed range for whitespace before any build', () => {
  const checkout = workflow.indexOf('- name: Checkout');
  const diffGate = workflow.indexOf('- name: Check changed range formatting', checkout);
  const firstBuild = workflow.indexOf('- name: Build canonical AppSec handouts');
  assert.ok(checkout >= 0 && diffGate > checkout, 'range-aware diff gate must follow checkout');
  assert.ok(firstBuild > diffGate, 'range-aware diff gate must run before any build');

  const gateBody = workflow.slice(diffGate, firstBuild);
  assert.match(workflow, /fetch-depth:\s*0/);
  assert.match(gateBody, /BASE_SHA/);
  assert.match(gateBody, /git merge-base/);
  assert.match(gateBody, /git diff --check [^\r\n]*\$baseSha\.\.HEAD/);
  assert.doesNotMatch(gateBody, /^\s*git diff --check\s*$/mu, 'bare diff --check misses earlier commits in a PR');
});

test('source and nested-release affiliation guards pin every retired branded VKR JPG', () => {
  for (const hash of RETIRED_VKR_JPG_HASHES) {
    assert.match(affiliationGuard, new RegExp(hash), `tracked-source guard is missing ${hash}`);
    assert.match(releaseIndependenceGuard, new RegExp(hash), `nested-release guard is missing ${hash}`);
  }
  assert.match(affiliationGuard, /createHash\(['"]sha256['"]\)/, 'tracked public binaries must be hashed');
  assert.match(affiliationGuard, /publicTracked/, 'the tracked guard must cover the complete public file set');
  assert.match(releaseIndependenceGuard, /Test-Archive[\s\S]*Depth \(\$Depth \+ 1\)/, 'release guard must recurse into nested archives');
});

test('CI rejects tracked-file drift immediately after the release build', () => {
  const build = workflow.indexOf('- name: Build release archives');
  const driftGate = workflow.indexOf('- name: Verify release build did not change tracked files', build);
  const independence = workflow.indexOf('- name: Verify public release independence', build);
  assert.ok(build >= 0, 'release build step is missing');
  assert.ok(driftGate > build, 'tracked-file drift gate must follow the release build');
  assert.ok(independence > driftGate, 'public independence must run only after the drift gate');

  const gateBody = workflow.slice(driftGate, independence);
  assert.match(gateBody, /git status --porcelain=v1 --untracked-files=no/);
  assert.match(gateBody, /if\s*\(\$LASTEXITCODE -ne 0\)/);
  assert.match(gateBody, /\$trackedDrift\.Count -ne 0/);
  assert.match(gateBody, /Tracked files changed during release build/);
});

test('CI creates an accepted release only for an exact push to main', () => {
  const buildStart = workflow.indexOf('- name: Build release archives');
  const buildEnd = workflow.indexOf('- name: Verify release build did not change tracked files', buildStart);
  assert.ok(buildStart >= 0 && buildEnd > buildStart, 'release build step is missing');
  const buildStep = workflow.slice(buildStart, buildEnd);
  assert.match(buildStep, /GITHUB_EVENT_NAME[^\r\n]*-eq\s+['"]push['"]/);
  assert.match(buildStep, /GITHUB_REF[^\r\n]*-eq\s+['"]refs\/heads\/main['"]/);
  assert.match(buildStep, /-AcceptedSourceCommit\s+\$sourceCommit/);
  assert.match(buildStep, /RELEASE_SOURCE_COMMIT/);
  assert.match(buildStep, /RELEASE_ACCEPTED_MAIN/);
  assert.match(buildStep, /else\s*\{[\s\S]*build-release\.ps1\s+-FailOnIssues/);
});

test('CI proves that a candidate release is rejected by the deploy gate', () => {
  const prepareStart = workflow.indexOf('- name: Prepare deploy script');
  assert.ok(prepareStart >= 0, 'deploy prepare step is missing');
  const prepareStep = workflow.slice(prepareStart);
  assert.match(prepareStep, /RELEASE_ACCEPTED_MAIN/);
  assert.match(prepareStep, /-ExpectedSourceCommit\s+\$env:RELEASE_SOURCE_COMMIT/);
  assert.match(prepareStep, /LASTEXITCODE/);
  assert.match(prepareStep, /candidate release was unexpectedly accepted/i);
  assert.match(
    prepareStep,
    /Candidate release rejection verified[\s\S]*\$global:LASTEXITCODE\s*=\s*0/,
    'the expected candidate rejection must not leak its native exit code to the GitHub pwsh wrapper',
  );
});

test('accepted-main runbook repeats the fail-closed tracked-file drift gate after build', () => {
  const releaseStart = runbook.indexOf('## 6.');
  const releaseEnd = runbook.indexOf('Для адресной публикации', releaseStart);
  const releaseBody = runbook.slice(releaseStart, releaseEnd);
  const build = releaseBody.indexOf('build-release.ps1');
  const status = releaseBody.indexOf('git status --porcelain=v1 --untracked-files=no', build);
  const independence = releaseBody.indexOf('test-public-release-independence.ps1', build);

  assert.ok(build >= 0, 'accepted-main release build is missing');
  assert.ok(status > build, 'tracked-file drift must be checked after the accepted-main build');
  assert.ok(independence > status, 'independence check must follow the tracked-file drift gate');
  const gateBody = releaseBody.slice(status, independence);
  assert.match(gateBody, /if\s*\(\$LASTEXITCODE -ne 0\)/);
  assert.match(gateBody, /\$trackedDrift\.Count -ne 0/);
  assert.match(gateBody, /Tracked files changed during release build/);
});

test('CI uses least privilege and an immutable checkout action', () => {
  assert.match(workflow, /^permissions:\s*\n\s+contents:\s*read\s*$/mu);
  assert.match(
    workflow,
    /uses:\s*actions\/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1(?:\s*#\s*v7)?/,
  );
  assert.doesNotMatch(workflow, /uses:\s*actions\/checkout@v\d+/);
  assert.match(
    workflow,
    /uses:\s*actions\/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1[^\r\n]*\r?\n\s+with:\s*\r?\n(?:\s+[^\r\n]+\r?\n)*?\s+persist-credentials:\s*false/,
  );
});

test('CI parses Juice Shop wrappers with Windows PowerShell 5.1', () => {
  const start = workflow.indexOf('- name: Parse Windows PowerShell lab wrappers');
  const end = workflow.indexOf('- name: Run smoke check', start);
  assert.ok(start >= 0 && end > start, 'Windows PowerShell wrapper parse step is missing');
  const step = workflow.slice(start, end);
  assert.match(step, /shell:\s*powershell/);
  for (const wrapper of [
    'preflight-juice-shop-lab.ps1',
    'start-juice-shop-lab.ps1',
    'stop-juice-shop-lab.ps1',
  ]) {
    assert.match(step, new RegExp(wrapper.replaceAll('.', '\\.')));
  }
  assert.match(step, /\[scriptblock\]::Create/);
});

test('CI browser dependency is exact and reproducible from a committed lockfile', () => {
  assert.equal(browserPackage.private, true);
  assert.equal(browserPackage.devDependencies?.playwright, '1.61.0');
  assert.equal(browserPackage.dependencies, undefined);
  assert.equal(browserPackage.scripts, undefined);

  assert.equal(browserLock.lockfileVersion, 3);
  assert.equal(browserLock.packages?.['']?.devDependencies?.playwright, '1.61.0');
  assert.equal(browserLock.packages?.['node_modules/playwright']?.version, '1.61.0');
  assert.equal(browserLock.packages?.['node_modules/playwright-core']?.version, '1.61.0');
  assert.match(browserLock.packages?.['node_modules/playwright']?.integrity ?? '', /^sha512-/);
  assert.match(browserLock.packages?.['node_modules/playwright-core']?.integrity ?? '', /^sha512-/);

  assert.match(gitignore, /^_PROJECT\/\.browser-node\/\*\s*$/mu);
  assert.match(gitignore, /^!_PROJECT\/\.browser-node\/package\.json\s*$/mu);
  assert.match(gitignore, /^!_PROJECT\/\.browser-node\/package-lock\.json\s*$/mu);
});

test('CI installs the locked dependency without lifecycle scripts before explicit browser installation', () => {
  const dependencyInstall = workflow.split(/\r?\n/u).find((line) => /\bnpm ci\b/u.test(line));
  assert.ok(dependencyInstall, 'workflow must use npm ci');
  assert.match(dependencyInstall, /--prefix\s+\.\\_PROJECT\\\.browser-node/);
  assert.match(dependencyInstall, /--ignore-scripts/);
  assert.match(dependencyInstall, /--no-audit/);
  assert.match(dependencyInstall, /--no-fund/);
  assert.doesNotMatch(workflow, /npm install\s+--prefix\s+\.\\_PROJECT\\\.browser-node/);

  const dependencyOffset = workflow.indexOf(dependencyInstall);
  const browserInstallOffset = workflow.search(/playwright(?:\.cmd)? install chromium/);
  assert.ok(browserInstallOffset > dependencyOffset, 'explicit Chromium install must follow npm ci');
});
