import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { BROWSER_COMMANDS, CONTENT_COMMANDS, RELEASE_COMMANDS, requiredChecksProblems, workflowSteps } from './ci-checks.mjs';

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

test('CI runs the static content and workflow regression tests', () => {
  assert.deepEqual(requiredChecksProblems(workflow), []);
  assert.ok(workflowSteps(workflow).length > 15, 'workflow steps were not parsed');
});

test('A required CI command that is commented out, moved or skipped is noticed', t => {
  const text = workflow.replace(/\r\n/gu, '\n');
  // Пояснения рядом с «steps:» и именами шагов ничего не меняют, поэтому с ними обязано замечаться всё то же самое.
  const explained = text.replace(/^( {4}steps:|( {6}- name: .*))$/gmu, '$1 # why');
  assert.equal(explained.split(' # why\n').length, workflowSteps(text).length + 2);
  for (const written of [text, explained]) everyDisabledCommandIsNoticed(t, written);
});

function everyDisabledCommandIsNoticed(t, text) {
  const check = '          python -X utf8 .\\_PROJECT\\related_materials.py --check\n';
  const browserCheck = '          node .\\_PROJECT\\qa-related-materials.mjs\n';
  const nodeCheck = '          node --test .\\_PROJECT\\test-related-materials.mjs\n';
  const builderCheck = '          node --test .\\_PROJECT\\test-home-build.mjs\n';
  const coverageCheck = '          node --test .\\_PROJECT\\test-catalogue-coverage.mjs\n';
  const catalogueCheck = '          node .\\_PROJECT\\qa-catalogue-completeness.mjs\n';
  const lineOf = opening => text.match(new RegExp(`^${opening}(?: #.*)?\\n`, 'mu'))[0];
  const content = lineOf(' {6}- name: Run content regression tests'), stepsLine = lineOf(' {4}steps:');
  const releaseQa = '          node .\\_PROJECT\\browser-qa.mjs\n';
  for (const piece of [check, browserCheck, nodeCheck, builderCheck, coverageCheck, catalogueCheck, content, releaseQa]) assert.equal(text.split(piece).length, 2, piece);
  const stepText = name => { const from = text.indexOf(lineOf(` {6}- name: ${name}`)); return text.slice(from, text.indexOf('      - name: ', from + 10)); };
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
    [text.replace(/( {10}node \.\\_PROJECT\\browser-qa\.mjs\n.*\n)/u, '          if ($false) {\n$1          }\n'), /Run release browser QA: не прямой вызов «if \(\$false\) \{»/],
    // Установка тоже обязана останавливать CI: после неё проверки шли бы на чужих версиях.
    [text.replace(/^ {10}npm ci .*$/mu, '$& || $true'), /browser test dependency: не прямой вызов «npm ci /],
    [text.replace(/^( {10}python -m pip install .*requirements-documents.*)$/mu, '$1 || $true'), /content regression tests: не прямой вызов «python -m pip install /],
  ]) {
    assert.notEqual(broken, text);
    assert.match(requiredChecksProblems(broken).join('; '), words);
  }
  // Одно и то же свойство YAML можно записать по-разному. Каждая запись по очереди ставится всему заданию и каждому шагу.
  // причина: это испорченные образцы, проверка обязана их отклонить; в самом workflow таких строк нет.
  const spellings = [['if', 'false'], ['continue-on-error', 'true']].flatMap(([key, value]) => [
    [`${key}: ${value}`], [`"${key}": ${value}`], [`'${key}': ${value}`], [`${key} : ${value}`], [`"${key}" : ${value}`], [`"\\x${key.charCodeAt(0).toString(16)}${key.slice(1)}": ${value}`], [`? ${key}`, `: ${value}`], [`!!str ${key}: ${value}`],
  ]).concat([['<<: *skipped']]);
  const names = workflowSteps(text).map(step => step.name), from = text.indexOf(stepsLine);
  const starts = [...text.slice(from).matchAll(/^ {6}- .*\n/gmu)].map(match => from + match.index + match[0].length);
  assert.equal(starts.length, names.length, 'у каждого шага одна чёрточка');
  for (const lines of spellings) {
    const at = indent => lines.map(line => `${' '.repeat(indent)}${line}\n`).join('');
    const job = requiredChecksProblems(text.replace('    runs-on:', () => `${at(4)}    runs-on:`));
    assert.deepEqual(job, lines.map(line => `всё задание может быть пропущено или не остановит CI: «${line}»`), 'задание');
    names.forEach((name, n) => {
      const broken = text.slice(0, starts[n]) + at(8) + text.slice(starts[n]);
      assert.deepEqual(requiredChecksProblems(broken), lines.map(line => `шаг «${name}» может быть пропущен или не остановит CI: «${line}»`), name);
    });
  }
  assert.ok(names.length > 15 && spellings.length === 17, `шагов ${names.length}, записей ${spellings.length}`);
  // Имя только начинается как разрешённое: environment ждёт согласования, и задание может не начаться.
  assert.match(requiredChecksProblems(text.replace('    runs-on:', '    environment: production\n    runs-on:')).join('; '), /^всё задание [^;]*«environment: production»$/);
  // Шаг может начинаться с любого свойства. Здесь имя досталось установке, а сами проверки ушли в следующий шаг, безымянный и отключённый.
  // причина: ниже образцы отключения, которые проверка обязана заметить.
  for (const off of ['"if": false', 'if: false', 'continue-on-error: true']) {
    const split = browserStep.replace('        shell: pwsh\n', () => `        uses: actions/setup-node@v4\n      - ${off}\n        shell: pwsh\n`);
    const found = requiredChecksProblems(text.replace(browserStep, () => split));
    assert.ok(found.includes(`шаг «без имени» может быть пропущен или не остановит CI: «${off}»`) && found.some(problem => problem.startsWith('Run focused browser regression tests: не выполняется')), `${off}: ${found.join('; ')}`);
  }
  // Свойство на другом уровне: что в нём записано, разбор не знает.
  assert.match(requiredChecksProblems(text.replace(browserStep, () => browserStep.replace('      - name:', '      -   name:'))).join('; '), /«другой отступ: name: Run focused/);
  // Без «|» YAML склеивает команды в одну строку, и PowerShell получит не то, что здесь написано.
  for (const name of ['Run content regression tests', 'Install pinned browser test dependency', 'Run focused browser regression tests', 'Build release archives', 'Run release browser QA']) for (const folded of ['run:', 'run: >', 'run: >-', 'run: # |']) {
    const step = stepText(name);
    assert.match(requiredChecksProblems(text.replace(step, () => step.replace('run: |', folded))).join('; '), new RegExp(`${name}: не выполняется`), `${name}: ${folded}`);
  }
  // Настройки запуска, пояснения и порядок свойств ничего не отключают.
  for (const [from, to] of [
    ['  workflow_dispatch:\n', '  workflow_dispatch:\n    inputs:\n      reason:\n        description: Why\n        default: check\n'],
    ['  pull_request:\n', "  pull_request:\n    paths-ignore:\n      - '**/*.md'\n"],
    [stepsLine, '    steps: # every check of the site\n'],
    [browserStep, `${browserStep.trimEnd()}\n        env:\n          CI: true\n\n`],
    [browserStep, browserStep.replace('        shell: pwsh\n', '        env:\n          CI: true\n        shell: pwsh # PowerShell 7\n')],
    [browserStep, browserStep.replace('- name: Run focused browser regression tests', '- name:   "Run focused browser regression tests" # the page itself')],
  ]) {
    assert.equal(text.split(from).length, 2, from);
    assert.deepEqual(requiredChecksProblems(text.replace(from, () => to)), [], to.slice(0, 200));
  }
  // С другим отступом свойства задания не видны, поэтому такой файл тоже отклоняется.
  // причина: сообщение теперь называет и отступ, который ожидается.
  const jobHead = text.slice(text.indexOf('  smoke:\n') + 9, text.indexOf('      - name: '));
  assert.deepEqual(requiredChecksProblems(text.replace(jobHead, () => `    if: false\n${jobHead}`.replace(/^ {4}(?=\S)/gmu, '      '))), ['у задания другие отступы, его свойства не проверить: нужно 4 пробела, как сейчас']);
  // Обычные свойства, их порядок и пояснения рядом с ними ничего не отключают.
  assert.deepEqual(requiredChecksProblems(text.replace(content, `${content}        # if: false\n        id: content\n        timeout-minutes: 30\n`).replace('    runs-on:', '    # if: false\n    timeout-minutes: 60\n    runs-on:')), []);
  assert.deepEqual(requiredChecksProblems(text.replace(browserStep, () => `${browserStep.replace('        shell: pwsh\n', '')}        shell: pwsh\n`)), []);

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
  for (const [name, commands] of [['Run content regression tests', CONTENT_COMMANDS], ['Run focused browser regression tests', BROWSER_COMMANDS], ['Run release browser QA', RELEASE_COMMANDS]]) for (const command of commands) {
    const step = stepText(name), line = `          ${command}\n`;
    assert.equal(step.split(line).length, 2, command);
    for (const [how, change] of Object.entries(disabled)) {
      const found = requiredChecksProblems(text.replace(step, () => step.replace(line, () => (change(command) ? `          ${change(command)}\n` : ''))));
      assert.ok(found.length > 0 && found.every(problem => problem.startsWith(`${name}: `)), `${how}: «${command}»: ${found.join('; ') || 'не замечено'}`);
      planted++;
    }
  }
  assert.ok(planted > 500, `внесённых ошибок только ${planted}`);
  t.diagnostic(`обязательных команд ${CONTENT_COMMANDS.length + BROWSER_COMMANDS.length + RELEASE_COMMANDS.length}, внесённых ошибок ${planted}; записей отключения ${spellings.length}, мест ${names.length + 1}`);
  assert.deepEqual(requiredChecksProblems(text.replace(check, `          # пояснение\n\n${check}`)), [], 'a comment next to the command changes nothing');
  assert.deepEqual(requiredChecksProblems(text.replaceAll('\n', '\r\n')), [], 'line endings do not matter');
}

test('The release build step is compared word for word', () => {
  const text = workflow.replace(/\r\n/gu, '\n'), first = '          $sourceCommit = (git rev-parse --verify HEAD).Trim().ToLowerInvariant()\n';
  const from = text.indexOf(first), to = text.indexOf('\n      - name: Verify release build', from), body = text.slice(from, to), lines = body.split('\n').filter(Boolean);
  assert.ok(from > 0 && lines.length === 13, `строк сборки ${lines.length}`);
  const problems = changed => requiredChecksProblems(text.slice(0, from) + changed + text.slice(to));
  const line = '          "RELEASE_SOURCE_COMMIT=';
  for (const [what, changed, words] of [
    ['return до сборки', `          return\n${body}`, /строка 3: «return», а нужна «\$sourceCommit = /],
    ['выход из ветви', body.replace('          if ($isAcceptedMain) {\n', '$&            return\n'), /строка 9: «return»/],
    ['сборка в отключённой ветви', `          if ($false) {\n${body}          }\n`, /строка 3: «if \(\$false\) \{»/],
    ['обычная ветвь отключена', body.replace('          else {\n', '          elseif ($false) {\n'), /«elseif \(\$false\) \{», а нужна «else \{»/],
    ['лишняя команда в конце', `${body}          exit 0\n`, /строка 16: «exit 0», а нужна «никакая»/],
    ['переменная не записана', body.slice(0, body.lastIndexOf('          "RELEASE_ACCEPTED_MAIN')), /строка 15: «нет»/],
    ...lines.map(one => [`нет строки ${one.trim()}`, body.replace(`${one}\n`, ''), /сценарий сборки не тот/]),
  ]) {
    assert.notEqual(changed, body, what);
    const found = problems(changed);
    assert.ok(found.length > 0 && words.test(found.join('; ')) && found.every(problem => problem.startsWith('Build release archives: ')), `${what}: ${found.join('; ') || 'не замечено'}`);
  }
  // Пояснения и пустые строки сценария не меняют.
  assert.equal(body.split(line).length, 2);
  assert.deepEqual(problems(body.replace(line, () => `          # return\n\n${line}`)), []);
});

test('A command to the left of its run block is a mistake that YAML would not read', () => {
  const text = workflow.replace(/\r\n/gu, '\n');
  // Обязательная проверка, сборка выпуска и шаг, команды которого больше нигде не сверяются.
  for (const [step, command] of [['Run content regression tests', '          node --test .\\_PROJECT\\test-kapo-gost.mjs\n'], ['Build release archives', '          if ($isAcceptedMain) {\n'], ['Build certification course archives', '          python .\\fstec-sdlc\\_build\\make_all.py --check\n']]) {
    assert.equal(text.split(command).length, 2, command);
    const name = `${step}: YAML не прочитает «${command.trim()}»: строка левее начала блока run`;
    assert.deepEqual(requiredChecksProblems(text.replace(command, () => command.slice(1))), [name], 'на пробел левее');
    // Комментарий левее закрывает блок, поэтому и команда на своём месте после него не прочитается.
    assert.deepEqual(requiredChecksProblems(text.replace(command, () => `         # why\n${command}`)), [name], 'после комментария левее');
    assert.deepEqual(requiredChecksProblems(text.replace(command, () => `          # why\n${command}`)), [], 'комментарий на своём месте');
  }
  assert.deepEqual(requiredChecksProblems(text.replaceAll('\n      - name: ', '\n      # why\n      - name: ')), [], 'комментарий между шагами');
});

test('Another indentation is refused, and the message says which one is expected', () => {
  const text = workflow.replace(/\r\n/gu, '\n'), at = text.indexOf('      - name: '), refused = ['у шагов другие отступы, их не проверить: нужно 6 пробелов перед «- name» и 8 перед остальными свойствами, как сейчас'];
  for (const change of [list => list.replace(/^ {2}/gmu, ''), list => list.replace(/^(?=.)/gmu, '  ')]) assert.deepEqual(requiredChecksProblems(text.slice(0, at) + change(text.slice(at))), refused);
  assert.match(requiredChecksProblems(text.replace('      - name: Run smoke check', '      -   name: Run smoke check')).join('; '), /«другой отступ: name: Run smoke check \(нужно пробелов: 8, как сейчас\)»/);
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
