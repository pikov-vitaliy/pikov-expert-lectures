# Операционный протокол pikov.expert

Дата актуализации: 2026-09-04.

Этот файл является стартовой точкой для следующих изменений сайта. Если задача касается контента, метаданных, публикации, очистки или проверки `pikov.expert`, начинать нужно отсюда и не менять порядок без явной причины.

## 1. Стартовая синхронизация

```powershell
git status --short --branch
git pull --ff-only
git status --short --branch
```

Если дерево не чистое, сначала понять происхождение изменений. Не смешивать чужие незавершенные правки с новой задачей.

## 2. Проверка scope

- Сверить задачу с `_PROJECT\lectures.json`.
- Проверить, затрагивается ли главная. Она собирается из `_PROJECT\home` и реестра,
  порядок правки – в разделе 8.
- Для опубликованных доменов проверять не только локальные файлы, но и живой URL.
- Помнить, что часть материалов может иметь внешний источник, например соседний source-tree, а не только текущую папку.
- `additionalSites` в `lectures.json` содержит действующие сайты без карточки
  лекции. Их закрытые списки `publicFiles` входят в тот же accepted release.
- Новый публичный файл сайта из `additionalSites` (страница, PDF, архив) сначала
  вносится в его `publicFiles`: иначе выпуск файл не берёт, а каждая ссылка на него
  даёт `staticIssues` и красный CI (seclab, 08.12.2026). Для PDF такого сайта – ещё
  исключение в `.gitignore` и, если PDF закреплён по хешу, строка в
  `test-public-release-independence.ps1`.
- Сверять полный список площадки командой `node .\_PROJECT\check-hosting-inventory.mjs`.
  Неизвестный webroot или отсутствующая главная страница дают ошибку. Проверка
  выполняется до работ и повторно после публикации; при добавлении нового сайта
  ожидаемое отсутствие входной страницы устраняется текущим выпуском.

## 3. Технические инварианты страницы

Для каждой HTML-страницы, которая публикуется как лекция или карточка курса:

- `lang` корневого HTML-элемента совпадает с языком активной версии страницы;
- иноязычные фрагменты размечены собственным `lang`, когда это требуется
  [WCAG 2.2 SC 3.1.2](https://www.w3.org/WAI/WCAG22/Understanding/language-of-parts.html);
- для bilingual root английская версия имеет `lang="en"` и self-canonical URL,
  русская — `lang="ru"` и свой self-canonical URL; обе версии публикуют
  согласованные `hreflang="en"`, `hreflang="ru"` и `hreflang="x-default"`;
- responsive viewport: `width=device-width, initial-scale=1.0`;
- `title`, `meta description`, canonical URL;
- Yandex Metrika `109116119` с `webvisor:false`;
- OpenGraph: `og:title`, `og:description`, `og:type`, `og:url`, `og:image`;
- JSON-LD `Course`, `CreativeWork` или `ItemList` по типу страницы;
- навигационная ссылка `brand-back` в каталог на языке страницы: с русской – на `https://pikov.expert/ru/`, с английской – на `https://pikov.expert/`, кроме самого корневого каталога;
- отсутствие ссылок на `_PROJECT`, локальные staging-папки, старые `index-v*`, `indexOLD*`, `index1.html`.

## 4. Обязательная локальная цепочка

Запускать в этом порядке. Первые шесть команд собирают из реестра главную, `/new/`
и русскую карту курсов и сверяют результат:

```powershell
$releaseDate = '<YYYY-MM-DD>'
$releaseIndex = ".\_PROJECT\RELEASE_INDEX_$releaseDate.json"
python -X utf8 .\_PROJECT\home\build.py
python -X utf8 .\_PROJECT\home\build.py --check
node .\_PROJECT\build-new-site.mjs
node .\_PROJECT\build-new-site.mjs --check
node .\_PROJECT\build-root-locales.mjs --write
node .\_PROJECT\build-root-locales.mjs --check
powershell -NoProfile -ExecutionPolicy Bypass -File .\_PROJECT\update-site-control-files.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\_PROJECT\smoke-check.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\_PROJECT\build-release.ps1 -ReleaseDate $releaseDate -FailOnIssues
powershell -NoProfile -ExecutionPolicy Bypass -File .\_PROJECT\test-public-release-independence.ps1 -ReleaseIndex $releaseIndex
$env:RELEASE_DATE=$releaseDate; node .\_PROJECT\browser-qa.mjs
python .\_PROJECT\check-release-links.py --index $releaseIndex
```

Ожидаемые признаки успеха:

- `SMOKE OK`;
- `RELEASE BUILD OK`;
- `PUBLIC INDEPENDENCE TEST OK`;
- `BROWSER QA OK`;
- `staticIssues=0`;
- нет новых предупреждений в `git diff --check`.

Focused-тесты, document render/a11y и browser-проверки изменённых страниц
добавляются к этой цепочке. Они не заменяют полный release gate.

Перед push изменений курсов (`27-07-2026`, `29-07-2026`, `p19` и других с кодом
для слушателей) – `py -3 .\appsec-lections\_build\security_regression_tests.py`.
В CI это шаг «content regression tests»; в нём закреплены, например, число тестов
secure-sql и запрет устаревших чисел в текстах курса.

Архив `isprasopen-2026-day-01/files/isprasopen-2026-day-01.zip` в git не хранится. Перед
`build-release.ps1` он собирается командой
`python .\isprasopen-2026-day-01\_build\build.py --zip`; страницы этого сайта правятся
только в `_build` и пересобираются тем же сценарием без ключей. Так же устроен второй
день: `isprasopen-2026-day-02/_build/build.py` и архив `files/isprasopen-2026-day-02.zip`.

Сборка без `-AcceptedSourceCommit` всегда создаёт candidate release. Даже из
чистого дерева он имеет `policyDecision=deny-deploy` и `deployable=false` и
предназначен только для локальных static/independence/browser gates. Для
изменённого tracked tree дополнительно записывается `sourceDirty=true`.
`sourceTreeSha256` в каждой записи связывает выбранное содержимое конкретной
цели с manifest и архивом.

## 5. Git и CI gate

Фиксировать изменения только после успешных локальных проверок. В рабочем
дереве может существовать непубличный пользовательский каталог `pc/`, поэтому
`git add -A` запрещён: staging всегда выполняется по явно перечисленным путям.

```powershell
git status --short --branch
git diff --check
git add -- <явно перечисленные пути>
git diff --cached --check
git diff --cached --stat
git commit -m "<короткое действие>"
git push origin HEAD
$prNumber = <PR-number>
gh pr checks $prNumber --watch --required
gh pr merge $prNumber --merge --delete-branch
$mergedPr = gh pr view $prNumber --json state,baseRefName,mergeCommit | ConvertFrom-Json
if ($mergedPr.state -ne 'MERGED' -or $mergedPr.baseRefName -ne 'main') {
    throw 'PR was not accepted and merged into main'
}

git switch main
git pull --ff-only origin main
$acceptedSha = git rev-parse origin/main
if ((git rev-parse HEAD) -ne $acceptedSha) { throw 'HEAD differs from accepted origin/main SHA' }

$acceptedRun = gh run list --commit $acceptedSha --workflow site-checks.yml --limit 1 --json databaseId,headSha | ConvertFrom-Json | Select-Object -First 1
if ($null -eq $acceptedRun -or $acceptedRun.headSha -ne $acceptedSha) {
    throw 'Exact-SHA CI run for accepted main commit was not found'
}
gh run watch $acceptedRun.databaseId --exit-status
$acceptedResult = gh run view $acceptedRun.databaseId --json headSha,status,conclusion | ConvertFrom-Json
if ($acceptedResult.headSha -ne $acceptedSha -or
    $acceptedResult.status -ne 'completed' -or
    $acceptedResult.conclusion -ne 'success') {
    throw 'Accepted main SHA did not complete CI successfully'
}
```

К публикации принимается не SHA feature-ветки, а только merge commit принятого
PR, полученный после fast-forward синхронизации локальной `main` с
`origin/main`. Публиковать можно только тот точный SHA, для которого GitHub
Actions завершился с `success`. Если после этой проверки в `main` появился
новый commit, нужно снова выполнить `git pull --ff-only origin main`, получить
новый `$acceptedSha` и подтвердить CI именно этого SHA.

## 6. Публикация принятого SHA

Перед публикацией подтвердить, что текущая ветка — `main`, `HEAD` равен
принятому SHA из `origin/main`, а рабочее дерево не содержит незакоммиченных
публичных изменений. Только после успешного exact-SHA CI пересобрать release из
этого SHA и развернуть его:

`-AcceptedSourceCommit` связывает артефакты с exact clean `HEAD` и отклоняет
commit вне локально доступной истории `main`, но сам по себе не доказывает, что
это текущий принятый tip с зелёным CI. Такое решение даёт только цепочка
PR → merged `main` → синхронизированный `origin/main` → exact-SHA CI `success`
из раздела 5. Detached accepted build разрешён исключительно для rollback по
процедуре 6.1 на ранее подтверждённый accepted SHA. Для воспроизводимости
accepted index использует логический `sourceRef=refs/heads/main` независимо от
main/detached checkout; фактический checkout ref записывается только в
недетерминированное deploy evidence.

```powershell
$releaseDate = '<YYYY-MM-DD>'
$releaseIndex = ".\_PROJECT\RELEASE_INDEX_$releaseDate.json"
if ((git rev-parse HEAD) -ne $acceptedSha) { throw 'HEAD differs from accepted SHA' }
powershell -NoProfile -ExecutionPolicy Bypass -File .\_PROJECT\build-release.ps1 -ReleaseDate $releaseDate -AcceptedSourceCommit $acceptedSha -FailOnIssues
$trackedDrift = @(git status --porcelain=v1 --untracked-files=no)
if ($LASTEXITCODE -ne 0) {
    throw 'Could not inspect tracked files after release build'
}
if ($trackedDrift.Count -ne 0) {
    $trackedDrift | ForEach-Object { Write-Host $_ }
    throw 'Tracked files changed during release build'
}
powershell -NoProfile -ExecutionPolicy Bypass -File .\_PROJECT\test-public-release-independence.ps1 -ReleaseIndex $releaseIndex
$releaseEntries = @(Get-Content -LiteralPath $releaseIndex -Encoding UTF8 -Raw | ConvertFrom-Json)
$invalidProvenance = @($releaseEntries | Where-Object {
    $_.sourceCommit -ne $acceptedSha -or
    $_.releaseKind -ne 'accepted' -or
    $_.sourceDirty -ne $false -or
    $_.deployable -ne $true -or
    $_.policyDecision -ne 'allow-deploy'
})
if ($invalidProvenance.Count -ne 0) { throw 'Accepted release provenance mismatch' }
powershell -NoProfile -ExecutionPolicy Bypass -File .\_PROJECT\deploy-hosting.ps1 -ReleaseDate $releaseDate -ExpectedSourceCommit $acceptedSha -KeepRemoteDeployRoot
powershell -NoProfile -ExecutionPolicy Bypass -File .\_PROJECT\hosting-check.ps1 -ReleaseDate $releaseDate
$env:RELEASE_DATE=$releaseDate; node .\_PROJECT\browser-qa-online.mjs
```

Проверка `--untracked-files=no` намеренно не затрагивает непубличный каталог
`pc/`, но завершает публикацию ошибкой при любом staged или unstaged изменении
отслеживаемого файла, которое появилось во время повторной сборки принятого SHA.
Tracked source manifests и checksum-файлы должны быть воспроизводимы и уже
находиться в Git в точном состоянии, соответствующем исходным материалам.
Release index, release manifests и ZIP воспроизводимо регенерируются из
accepted SHA и остаются ignored build artifacts; процесс публикации запрещает
их подмену между accepted build и deploy.

Для адресной публикации корня и одного поддомена без повторного развёртывания
всей сети:

```powershell
& .\_PROJECT\deploy-hosting.ps1 -ReleaseDate $releaseDate -ExpectedSourceCommit $acceptedSha -OnlyDomains @('pikov.expert', 'example.pikov.expert') -KeepRemoteDeployRoot
```

`deploy-hosting.ps1` повторно запускает gate публичной независимости, сверяет
exact `ExpectedSourceCommit`, accepted policy и SHA-256 release-архивов, а
per-target source-tree hash пересчитывает по путям, размерам и содержимому
файлов непосредственно из выбранного ZIP. Затем он делает временные резервные
копии и запускает полный `hosting-check.ps1` в дочернем процессе: его ненулевой
exit code переводит попытку в `FAILED`. Каждая попытка получает отдельное
свидетельство
`_PROJECT\HOSTING_DEPLOY_<date>_<stamp>_<shortsha>.md` со статусом
`PREPARED`, `DEPLOYED` или `FAILED`, UTC-временем, exact SHA и хешами всех
выбранных целей: частичный deploy не перезаписывает историю полного.

Эти проверки обнаруживают stale или внутренне несогласованные артефакты, но не
заменяют криптографическую подпись/attestation: процесс с write-доступом к
ignored index и ZIP способен согласованно заменить оба файла и пересчитать
хеши. Поэтому accepted-сборка и deploy выполняются в одной контролируемой
exact-SHA CI/операторской цепочке с ограниченным доступом к workspace. Для
защиты от враждебного процесса в той же среде потребуется подписанная
attestation либо свежая изолированная пересборка перед публикацией.

Для remediation и rollback удалённый `_deploy_pikov_<timestamp>` сохраняется
ключом `-KeepRemoteDeployRoot`. Без этого ключа скрипт удаляет его только после
успешного deploy и post-deploy check. Успешный retained-каталог удаляется лишь
после независимого verdict `READY` и проверки, что его backups больше не нужны.

### 6.1. Исполнимый rollback на предыдущий принятый SHA

**Видео курса kamaz-ai (`www/media`).** С 15.11.2026 видео занятий живут на хостинге в
`~/kamaz-ai.pikov.expert/www/media` вне git и вне release: `deploy-hosting.ps1` их не стирает
(`rsync --exclude=/media/`) и не кладёт в резервную копию (`tar --exclude=www/media`).
Скрипт выкладки из SHA до этой правки исключения не знает и при `rsync --delete` удалит
`media`. Перед откатом kamaz-ai на такой SHA: `ssh pikov-hosting "mv ~/kamaz-ai.pikov.expert/www/media ~/kamaz-ai-media-hold"`,
после отката – `ssh pikov-hosting "mv ~/kamaz-ai-media-hold ~/kamaz-ai.pikov.expert/www/media"`
(или заново `bash kamaz-ai/_build/upload-media.sh N` для каждого дня из локальной `kamaz-ai/media`).

Источник rollback — previous accepted SHA и его заново проверенный release из
отдельного чистого worktree. Область возврата должна точно совпадать со списком
доменов неудачной публикации. До запуска нужно подтвердить сохранённые
exact-SHA CI `success` и deploy/release evidence этого previous SHA:

```powershell
$previousAcceptedSha = '<40-hex previous accepted main SHA>'
$rollbackDomains = @('pikov.expert', 'example.pikov.expert')
$rollbackDate = '<YYYY-MM-DD>'
$rollbackWorktree = Join-Path (Split-Path -Parent $PWD) "pikov-rollback-$($previousAcceptedSha.Substring(0, 12))"

git worktree add --detach $rollbackWorktree $previousAcceptedSha
Push-Location $rollbackWorktree
try {
    if ((git rev-parse HEAD) -ne $previousAcceptedSha) { throw 'Rollback worktree SHA mismatch' }
    if (@(git status --porcelain=v1 --untracked-files=no).Count -ne 0) { throw 'Rollback worktree is dirty' }
    powershell -NoProfile -ExecutionPolicy Bypass -File .\_PROJECT\build-release.ps1 -ReleaseDate $rollbackDate -AcceptedSourceCommit $previousAcceptedSha -FailOnIssues
    $rollbackIndex = ".\_PROJECT\RELEASE_INDEX_$rollbackDate.json"
    powershell -NoProfile -ExecutionPolicy Bypass -File .\_PROJECT\test-public-release-independence.ps1 -ReleaseIndex $rollbackIndex
    powershell -NoProfile -ExecutionPolicy Bypass -File .\_PROJECT\deploy-hosting.ps1 -ReleaseDate $rollbackDate -ExpectedSourceCommit $previousAcceptedSha -OnlyDomains $rollbackDomains -KeepRemoteDeployRoot
    powershell -NoProfile -ExecutionPolicy Bypass -File .\_PROJECT\hosting-check.ps1 -ReleaseDate $rollbackDate
    $env:RELEASE_DATE=$rollbackDate; node .\_PROJECT\browser-qa-online.mjs
} finally {
    Pop-Location
}
```

После независимого `READY` удалить worktree командой
`git worktree remove $rollbackWorktree` и отдельно удалить только exact
retained remote path из deploy evidence. Перед `ssh ... rm -rf` путь обязан
пройти проверку ожидаемого `$HOME/_deploy_pikov_<timestamp>`; удаление по glob,
пустой переменной или непроверенному пути запрещено.

После публикации проверить минимум:

```powershell
curl.exe -I https://pikov.expert/
curl.exe -I https://spdx.pikov.expert/
```

Оба ответа должны быть `HTTP/1.1 200 OK` и содержать защитные заголовки:

- `Strict-Transport-Security`;
- `Content-Security-Policy`;
- `X-Content-Type-Options`;
- `X-Frame-Options`;
- `Referrer-Policy`;
- `Permissions-Policy`.

Закрывать работу можно только когда:

- локальное дерево чистое;
- `main...origin/main` без расхождения;
- remote `refs/heads/main` указывает на новый commit;
- GitHub Actions точного опубликованного SHA завершился `success`;
- опубликованный сайт прошел `hosting-check.ps1`.

## 7. Что не делать

- Не деплоить без `build-release.ps1`.
- Не деплоить до commit, push и успешного CI точного SHA.
- Не использовать `git add -A` в этом репозитории и не включать `pc/` в staging.
- Не считать локальный успех равным live-успеху.
- Не добавлять в `.htaccess` общий HTTP→HTTPS rewrite: этот редирект выполняется на уровне хостинга, а дублирование может создать self-redirect loop за TLS-терминатором. Допустимо только адресное правило с явной HTTPS-целью; например, legacy-редирект `RewriteRule ^$ https://pikov.expert/ru/? [R=302,L]`, защищенный regression-тестом.
- Не обновлять дополнительные домены, не входящие в текущий release index, без отдельного решения.
- Не хранить успешные `_deploy_pikov_*` в домашней папке хостинга: это временные ZIP, распакованные копии и резервные архивы, а не контент сайтов.
- Не оставлять опубликованное состояние незакоммиченным.

## 8. Главная страница и `/new/`

Английская главная – `/`, русская – `/ru/`, `x-default` указывает на `/`. Язык
браузера страницу не переключает: при русском браузере на `/` появляется только
строка со ссылкой «Русская версия».

Обе страницы собирает `_PROJECT/home/build.py`. Файлы `index.html` и `ru/index.html`
вручную не править: `build.py --check` в CI найдёт расхождение.

Что где менять:

| Что меняется | Файл |
|---|---|
| Название материала, описание, время, слова для поиска, место в задачах | `_PROJECT/lectures.json`: `title` и объект `card` |
| Заголовки и тексты страницы, названия задач | `_PROJECT/home/texts.json` |
| Вопросы и ответы | `_PROJECT/home/faq.json` |
| «Обо мне», первый экран, контакты | `_PROJECT/home/about.html` |
| Почта и Telegram | сразу в трёх файлах: `about.html`, `texts.json` и `profile.json` в `_PROJECT/home/`, значения обязаны совпасть |
| Сведения об авторе для поисковых систем | `_PROJECT/home/profile.json` |
| Синонимы и указатель поиска | `_PROJECT/home/search.json`, сам поиск – `search.js` рядом |
| Оформление, поведение, тема | `style.css`, `app.js`, `head.js` в `_PROJECT/home/` |
| Счётчик посещений | `_PROJECT/home/metrika.html` |
| Карта курсов | `course-map.html`; `ru/course-map.html` собирает `build-root-locales.mjs` |

Каталог и раздел «Обо мне» на `/new/` берутся из тех же файлов, поэтому после
правки пересобираются все страницы. Команды – в начале цепочки раздела 4.
`build.py --check` завершается с кодом 1, если страница разошлась с исходными
файлами: запустить `build.py` без ключа и просмотреть изменения. Код 3 – собрать
нельзя: сообщение называет файл, а для карточки ещё адрес материала и поле.
Прежние страницы при этом остаются на месте.

Если вторую страницу записать не удалось, первая возвращается сама. Когда не вышло
и это, рядом остаётся копия прежней страницы, например `index.html.k3v9x2ab.old`:
сообщение называет её и говорит, какая страница стоит сейчас. Устраните причину
и соберите ещё раз либо переименуйте копию обратно. Сборка чужие копии не трогает,
ненужную удалите вручную.

Ссылка на `/new/` стоит внизу главной, автоматических переходов туда нет.
Страницы `/new/`, `/new/ru/`, `/new/about/` и `/new/ru/about/` имеют
`noindex,follow` и не добавляются в sitemap.

Они входят в тот же root ZIP `pikov.expert-root-release-*`.
В `Get-RootReleaseFiles` перечислены только четыре HTML-страницы, CSS, JS и пять
иллюстраций WebP; исходные картинки и произвольные файлы из `new/` не попадают
в публикацию. Заголовки и MIME наследуются от корневого `.htaccess`.

Публикация после прохождения exact-SHA gate разделов 5–6 затрагивает только
главный домен:

```powershell
& .\_PROJECT\deploy-hosting.ps1 -ReleaseDate $releaseDate -ExpectedSourceCommit $acceptedSha -OnlyDomains @('pikov.expert') -KeepRemoteDeployRoot
```

После публикации проверить все шесть маршрутов (`/`, `/ru/` и четыре `/new/`),
переключение языка и переходы к лекциям на компьютере и телефоне. Полный
`hosting-check.ps1` при адресной публикации продолжает проверять всю сеть;
его ошибка на другом домене не расширяет разрешённую область deployment.

## 9. Личный знак и значки главной

Знак «Щит и крылья» стоит в шапке и подвале `/`, `/ru/` и страниц `/new/`.
Геометрия у всех копий одна: `viewBox="0 0 24 24"`, линии толщиной 1.9.
Для главной знак хранится в `_PROJECT/home/mark.svg`. Цвета задают только токены
`--logo-tile` и `--logo-lines`: в `_PROJECT/home/style.css` и в
`new/assets/styles.css`, для светлой и тёмной темы. После правки пересобрать
главную и `/new/`, команды – в начале цепочки раздела 4.

Значок вкладки берётся из `favicon.svg` в корне. После его правки
пересобрать растровые значки (нужен Playwright из `_PROJECT/.browser-node`):

```powershell
node .\_PROJECT\build-site-icons.mjs
```

Сценарий пишет `favicon.ico` (кадры 16, 32 и 48 px) и непрозрачный
`apple-touch-icon.png` 180×180. Все три файла перечислены в
`Get-RootReleaseFiles` и публикуются только на главном домене.

## 10. Блок «Что дальше» на страницах материалов

Связи материалов, подписи и место блока на каждой странице лежат в
`_PROJECT/related-materials.json`. Страницы вручную не править: после изменения
списка запустить вставку и проверку.

```powershell
python -X utf8 .\_PROJECT\related_materials.py
python -X utf8 .\_PROJECT\related_materials.py --check
node --test .\_PROJECT\test-related-materials.mjs
node .\_PROJECT\qa-related-materials.mjs
```

В презентациях блок бывает ниже видимой части последнего слайда. Для них в записи
страницы есть поле `go`: место в начале последнего слайда, перед которым сценарий
ставит ссылку «Что дальше» на блок. Проверка в браузере открывает последний слайд
на четырёх экранах и проходит по ссылке клавишей Enter и щелчком.

Девять презентаций листает щелчок у края экрана. Та же проверка щёлкает по краям и
середине слайда и нажимает каждую ссылку в слайдах. Ширина края и число ссылок
записаны в таблице `CLICKED` сценария `qa-related-materials.mjs`: добавил или убрал
ссылку в слайде – поправь число там же.

Она же проверяет пробел и Enter на кнопках и миниатюрах обзора, полный экран, колесо
на длинном слайде и с Ctrl, титул и низ слайда на телефоне, прокрутку широких таблиц
пальцем и прямые ссылки на слайды `astralinux01` и `astralinux02`.

У `astralinux01` и `astralinux02` стиль и сценарий лежат отдельными файлами с версией
в адресе, `styles.css?v=…`: это первые 10 знаков SHA-256 файла. Изменил файл – поставь
новую версию в `index.html`; верное значение подскажет `test-related-materials.mjs`.

Сборщики `is`, `isprasopen-2026-day-01`, `isprasopen-2026-day-02`, `kapo`,
`fstec-sdlc`, `mossecos-lessons`, `gost56939-webinars`, `tz` и `threats` ставят
блок сами. После правки списка запустить ещё
`python -X utf8 .\fstec-sdlc\_build\make_all.py`: он обновит запись о сборке. Главная курса `kamaz-ai` и страницы «Цифры» приходят из других
мест: после их замены запустить вставку ещё раз. Для нового материала нужны
запись в `materials`, своя страница в `pages` и ссылка на него с соседней
страницы, иначе тест не пройдёт.
