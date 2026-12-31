param(
  [string]$Root = (Split-Path -Parent $PSScriptRoot),
  [switch]$P19Only
)

$ErrorActionPreference = 'Stop'

function Fail([string]$Message) {
  throw "SMOKE FAIL: $Message"
}

function Decode-Utf8Base64([string]$Value) {
  [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($Value))
}

function Get-ExpectedIndexUrl($Lecture) {
  $expectedIndexUrl = ([string]$Lecture.url).Split('#')[0]
  if ($expectedIndexUrl.EndsWith('.html')) {
    $expectedIndexUrl = "https://$($Lecture.domain).pikov.expert/"
  }
  return $expectedIndexUrl
}

function Assert-PublicHtmlMetadata([string]$Html, [string]$Label, [string]$ExpectedUrl, [bool]$RequireBrandBack, [string]$ExpectedLang = 'ru') {
  # Язык проверяется параметром, а не константой: корневая карта курсов
  # отдаётся по умолчанию на английском, лекционные страницы остаются русскими.
  if ($Html -notmatch ('(?s)<html\b[^>]*\blang="' + [regex]::Escape($ExpectedLang) + '"')) { Fail "$Label missing lang=`"$ExpectedLang`"" }
  if ($Html -notmatch '<meta\s+name="viewport"\s+content="[^"]*width=device-width') { Fail "$Label missing responsive viewport" }
  if ($Html -match '<meta\s+name="viewport"\s+content="width=1920"') { Fail "$Label has fixed 1920px viewport" }
  if ($Html -notmatch '109116119|mc\.yandex\.ru/metrika') { Fail "$Label missing Yandex Metrika" }
  if ($Html -notmatch 'webvisor:false') { Fail "$Label must keep Yandex Webvisor disabled" }
  foreach ($property in @('og:title', 'og:description', 'og:type', 'og:url', 'og:image')) {
    if ($Html -notmatch ('property="' + [regex]::Escape($property) + '"')) { Fail "$Label missing $property" }
  }
  if ($Html -notmatch 'property="og:url"\s+content="([^"]+)"') { Fail "$Label missing og:url" }
  if ($Matches[1] -ne $ExpectedUrl) { Fail "$Label og:url $($Matches[1]) != $ExpectedUrl" }
  if ($Html -notmatch 'application/ld\+json') { Fail "$Label missing JSON-LD" }
  if ($RequireBrandBack) {
    $catalogueProblem = Get-CatalogueLinkProblem -Html $Html -Lang $ExpectedLang -Required $true
    if ($catalogueProblem) { Fail "$Label $catalogueProblem" }
  }
}

# Требование от 27.12.2026: со страницы на русском возврат ведёт в русский каталог, с английской - в английский.
# Раньше обе вели на https://pikov.expert/, и читатель русской лекции попадал на английскую главную.
# На вложенной странице курса та же кнопка может вести к его программе: только '../' и только на страницах из $parentLinkPages.
$parentLinkPages = @('scaner-vs/inspector/index.html', 'scaner-vs/scanner/index.html')
function Get-CatalogueLinkProblem([string]$Html, [string]$Lang, [bool]$Required, [bool]$AllowParent = $false) {
  $expected = if ($Lang -eq 'ru') { 'https://pikov.expert/ru/' } else { 'https://pikov.expert/' }
  $links = @([regex]::Matches($Html, '<a\b[^>]*\bclass="[^"]*(?<![\w-])brand-back(?![\w-])[^"]*"[^>]*>', 'IgnoreCase'))
  if ($links.Count -eq 0) {
    if ($Required) { return 'missing brand-back link' }
    return ''
  }
  foreach ($link in $links) {
    $href = [regex]::Match($link.Value, '\bhref="([^"]*)"', 'IgnoreCase').Groups[1].Value
    if ($AllowParent -and $href -ceq '../') { continue }
    if ($href -cne $expected) { return "brand-back links to '$href', a lang=`"$Lang`" page must link to $expected" }
  }
  return ''
}

function Assert-CatalogueLinkCheckWorks {
  $good = @(
    @('ru', '<a class="brand-back" href="https://pikov.expert/ru/">x</a>'),
    @('ru', '<a href="https://pikov.expert/ru/" class="brand brand-back">x</a>'),
    @('en', '<a class="brand-back" href="https://pikov.expert/">x</a>')
  )
  $bad = @(
    @('ru', '<a class="brand-back" href="https://pikov.expert/">x</a>'),
    @('ru', '<a class="brand-back" href="https://pikov.expert">x</a>'),
    @('ru', '<a class="brand-back" href="https://pikov.expert/ru">x</a>'),
    @('en', '<a class="brand-back" href="https://pikov.expert/ru/">x</a>'),
    @('ru', '<a class="brand-back" href="https://pikov.expert/ru/">x</a><a class="brand-back" href="https://pikov.expert/">x</a>'),
    @('ru', '<a class="brand-back">x</a>'),
    @('ru', '<a class="brand-back" href="../">x</a>'),
    @('ru', '<a class="my-brand-back" href="https://pikov.expert/ru/">x</a>')
  )
  foreach ($sample in $good) {
    $problem = Get-CatalogueLinkProblem -Html $sample[1] -Lang $sample[0] -Required $true
    if ($problem) { Fail "catalogue link check rejects a good sample: $($sample[1]): $problem" }
  }
  foreach ($sample in $bad) {
    if (-not (Get-CatalogueLinkProblem -Html $sample[1] -Lang $sample[0] -Required $true)) { Fail "catalogue link check accepts a bad sample: $($sample[0]) $($sample[1])" }
  }
  $parent = '<a class="brand-back" href="../">x</a>'
  if (Get-CatalogueLinkProblem -Html $parent -Lang 'ru' -Required $true -AllowParent $true) { Fail 'catalogue link check rejects a link from a nested page to its course' }
  if (-not (Get-CatalogueLinkProblem -Html ($parent + $bad[0][1]) -Lang 'ru' -Required $true -AllowParent $true)) { Fail 'catalogue link check accepts a wrong catalogue link next to a parent link' }
  if (Get-CataloguePageProblem -Relative 'scaner-vs/inspector/index.html' -Html "<html lang=`"ru`">$parent") { Fail 'catalogue page check rejects the inspector page' }
  if (-not (Get-CataloguePageProblem -Relative 'obs/arch/index.html' -Html "<html lang=`"ru`">$parent")) { Fail 'catalogue page check accepts a parent link outside the list' }
  if (Get-CatalogueGapProblem -Missing @{ 'obs' = @('obs/a.html') } -Expected @{ 'obs' = 1 }) { Fail 'catalogue gap check rejects a known page without the link' }
  if (-not (Get-CatalogueGapProblem -Missing @{ 'obs' = @('obs/arch/01-components.html') } -Expected @{})) { Fail 'catalogue gap check accepts a new page without the link' }
  if (-not (Get-CatalogueGapProblem -Missing @{} -Expected @{ 'obs' = 1 })) { Fail 'catalogue gap check accepts an outdated list' }
}

# Нарушение на одной странице поддомена: '../' разрешено только страницам из списка.
function Get-CataloguePageProblem([string]$Relative, [string]$Html) {
  $lang = [regex]::Match($Html, '<html\b[^>]*\blang="([^"]+)"', 'IgnoreCase').Groups[1].Value
  if (-not $lang) { return 'has a brand-back link but no lang' }
  return Get-CatalogueLinkProblem -Html $Html -Lang $lang -Required $false -AllowParent ($Relative -cin $parentLinkPages)
}

# Страниц без brand-back должно быть ровно столько, сколько записано: новая страница без ссылки не проходит молча.
function Get-CatalogueGapProblem([hashtable]$Missing, [hashtable]$Expected) {
  foreach ($name in @(@($Missing.Keys) + @($Expected.Keys) | Sort-Object -Unique)) {
    $found = @($Missing[$name] | Where-Object { $_ })
    $known = [int]$Expected[$name]
    if ($found.Count -ne $known) {
      return "$name has $($found.Count) pages without a brand-back link, expected $known. Add the link or change the number in `$pagesWithoutCatalogueLink: $(($found | Select-Object -Last 5) -join ', ')"
    }
  }
  return ''
}

Assert-CatalogueLinkCheckWorks

$rootPath = (Resolve-Path -LiteralPath $Root).Path
$projectPath = Join-Path $rootPath '_PROJECT'
$lecturesPath = Join-Path $projectPath 'lectures.json'
$indexPath = Join-Path $rootPath 'index.html'
$ruIndexPath = Join-Path (Join-Path $rootPath 'ru') 'index.html'
$courseMapPath = Join-Path $rootPath 'course-map.html'
$sitemapPath = Join-Path $rootPath 'sitemap.xml'
$robotsPath = Join-Path $rootPath 'robots.txt'
$p19HtmlPath = Join-Path (Join-Path $rootPath 'p19') 'index.html'

if (-not (Test-Path -LiteralPath $lecturesPath)) { Fail "Missing _PROJECT\lectures.json" }
if (-not (Test-Path -LiteralPath $indexPath)) { Fail "Missing root index.html" }
if (-not (Test-Path -LiteralPath $ruIndexPath)) { Fail "Missing ru/index.html" }
if (-not (Test-Path -LiteralPath $courseMapPath)) { Fail "Missing root course-map.html" }
if (-not (Test-Path -LiteralPath $sitemapPath)) { Fail "Missing root sitemap.xml" }
if (-not (Test-Path -LiteralPath $robotsPath)) { Fail "Missing root robots.txt" }
if (-not (Test-Path -LiteralPath $p19HtmlPath)) { Fail "Missing p19\index.html" }

if (-not $P19Only) {
  $controlFilesTest = Join-Path $projectPath 'test-update-site-control-files.ps1'
  if (-not (Test-Path -LiteralPath $controlFilesTest -PathType Leaf)) {
    Fail "Missing _PROJECT\test-update-site-control-files.ps1"
  }
  & $controlFilesTest

  $astraLabsBuilder = Join-Path $projectPath 'build-astra-hardening-labs.ps1'
  if (-not (Test-Path -LiteralPath $astraLabsBuilder -PathType Leaf)) {
    Fail "Missing _PROJECT\build-astra-hardening-labs.ps1"
  }
  & $astraLabsBuilder -Check
}

$p19Html = Get-Content -LiteralPath $p19HtmlPath -Encoding UTF8 -Raw
if ($p19Html -match '\u2116\s*18') { Fail 'p19 contains obsolete process number 18' }
if ($p19Html -notmatch '\u043F\u0440\u043E\u0446\u0435\u0441\u0441\s+\u2116\s*19') { Fail 'p19 does not identify the lecture as process 19' }

$p19Title = Decode-Utf8Base64 '0J3QtdGE0YPQvdC60YbQuNC+0L3QsNC70YzQvdC+0LUg0YLQtdGB0YLQuNGA0L7QstCw0L3QuNC1INCx0LXQt9C+0L/QsNGB0L3QvtGB0YLQuCDQn9Ce'
$obsoleteP19Title = Decode-Utf8Base64 '0J/RgNC+0LLQtdGA0LrQsCDQsdC10LfQvtC/0LDRgdC90L7RgdGC0Lgg0L/RgNC40LvQvtC20LXQvdC40Y8='
$rootIndexHtml = Get-Content -LiteralPath $indexPath -Encoding UTF8 -Raw
$ruIndexHtml = Get-Content -LiteralPath $ruIndexPath -Encoding UTF8 -Raw
$courseMapHtml = Get-Content -LiteralPath $courseMapPath -Encoding UTF8 -Raw
Assert-PublicHtmlMetadata -Html $courseMapHtml -Label 'course-map.html' -ExpectedUrl 'https://pikov.expert/course-map.html' -RequireBrandBack $true -ExpectedLang 'en'
$ruCourseMapPath = Join-Path (Join-Path $rootPath 'ru') 'course-map.html'
if (-not (Test-Path -LiteralPath $ruCourseMapPath)) { Fail 'Missing ru/course-map.html' }
$ruCourseMapHtml = Get-Content -LiteralPath $ruCourseMapPath -Encoding UTF8 -Raw
Assert-PublicHtmlMetadata -Html $ruCourseMapHtml -Label 'ru/course-map.html' -ExpectedUrl 'https://pikov.expert/ru/course-map.html' -RequireBrandBack $true -ExpectedLang 'ru'
$lectureCatalogJson = Get-Content -LiteralPath $lecturesPath -Encoding UTF8 -Raw
# причина: английская главная русских названий больше не содержит, исправленное
# название ищется на ru/index.html; прежнее название запрещено на обеих страницах.
if ($rootIndexHtml.IndexOf($obsoleteP19Title, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) { Fail 'index.html contains obsolete p19 title' }
foreach ($surface in @(
  [pscustomobject]@{ Label = 'p19'; Text = $p19Html },
  [pscustomobject]@{ Label = 'ru/index.html'; Text = $ruIndexHtml },
  [pscustomobject]@{ Label = 'lecture catalog'; Text = $lectureCatalogJson }
)) {
  if ($surface.Text.IndexOf($p19Title, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) { Fail "$($surface.Label) missing corrected p19 title" }
  if ($surface.Text.IndexOf($obsoleteP19Title, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) { Fail "$($surface.Label) contains obsolete p19 title" }
}

$requiredP19Text = @(
  $p19Title,
  '5.19.2.2',
  '5.19.2.5',
  '5.19.3.1',
  '5.19.3.2',
  '5.19.3.3',
  'SELECT id, password_hash FROM users WHERE username = ?',
  'passwordHasher.verify',
  (Decode-Utf8Base64 '0LjQvdGC0YDQvtGB0L/QtdC60YbQuNGPINGB0LDQvNCwINC/0L4g0YHQtdCx0LUg0L3QtSDRj9Cy0LvRj9C10YLRgdGPINGD0Y/Qt9Cy0LjQvNC+0YHRgtGM0Y4='),
  '-fstack-protector-strong',
  '-D_FORTIFY_SOURCE=3',
  (Decode-Utf8Base64 '0LjRgdGF0L7QtNC90YvQuSDRhNCw0LnQuyDQvdC1INCx0YvQuyDQv9C10YDQtdC30LDQv9C40YHQsNC9'),
  'org.freedesktop.DBus.ListNames',
  'org.freedesktop.DBus.ListActivatableNames',
  'connection.createStatement().executeQuery(sql)',
  'github.com/google/syzkaller',
  'CWE-732',
  'dbus-send --session'
)
foreach ($requiredText in $requiredP19Text) {
  if ($p19Html.IndexOf($requiredText, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) { Fail "p19 missing required corrected text: $requiredText" }
}

$forbiddenP19Text = @(
  (Decode-Utf8Base64 '0J/RgNC+0YbQtdGB0YEg4oSWMTkg4oCUIMKr0J/RgNC+0LLQtdGA0LrQsCDQsdC10LfQvtC/0LDRgdC90L7RgdGC0Lgg0L/RgNC40LvQvtC20LXQvdC40Y/Cuw=='),
  (Decode-Utf8Base64 '0JfQsNC/0YPRgdC60LDQtdGC0YHRjyDQv9C+0YHQu9C1INGE0YPQvdC60YbQuNC+0L3QsNC70YzQvdC+0LPQviDRgtC10YHRgtC40YDQvtCy0LDQvdC40Y8sINC+0LHRi9GH0L3QviDigJQg0L3QsCDRgdGC0LDQtNC40Lgg0LPQvtGC0L7QstC+0LPQviDQutCw0L3QtNC40LTQsNGC0LAg0LIg0YDQtdC70LjQty4='),
  'SELECT * FROM users WHERE username = ? AND password = ?',
  (Decode-Utf8Base64 '0JXQtNC40L3RgdGC0LLQtdC90L3Ri9C5INC/0YDQsNCy0LjQu9GM0L3Ri9C5INC/0L7QtNGF0L7QtCDigJQg0YbQtdC70LjQutC+0Lwg0LfQsNC40LzRgdGC0LLQvtCy0LDRgtGMINGH0YPQttC+0LUg0L/RgNC+0LPRgNCw0LzQvNC90L7QtSDRgNC10YjQtdC90LjQtQ=='),
  (Decode-Utf8Base64 '0LrRgNCw0LbRgyDRgdC10YHRgdC40Lgg0LvRjtCx0L7Qs9C+INC/0L7Qu9GM0LfQvtCy0LDRgtC10LvRjw=='),
  (Decode-Utf8Base64 '0L/QtdGA0LXQt9Cw0L/QuNGB0LDQuyDRgNC10YHRg9GA0YEg0L/RgNC40LvQvtC20LXQvdC40Y8gPGNvZGU+VHJhbnNsYXRpb24ueGFtbDwvY29kZT4='),
  (Decode-Utf8Base64 '0JvRjtCx0L7QuSDRgdCw0LzQvtC/0LjRgdC90YvQuSDQtNGA0LDQudCy0LXRgCDigJQg0LPQsNGA0LDQvdGC0LjRgNC+0LLQsNC90L3Ri9C5INC40YHRgtC+0YfQvdC40Log0L/RgNC+0LHQu9C10Lw='),
  'for (i = 0; i &lt; MAX_SYSCALL; i++)',
  '%c0%ae%c0%ae',
  (Decode-Utf8Base64 '0JIgV2F5bGFuZCDQuCBBbmRyb2lkINGBINCx0LXQt9C+0L/QsNGB0L3QvtGB0YLRjNGOINCy0YDQvtC00LUg0LLRgdGRINGF0L7RgNC+0YjQvi4='),
  (Decode-Utf8Base64 '0J3QvtGA0LzQsNC70YzQvdGL0YUg0YDQtdCw0LvQuNC30LDRhtC40Lkg0JzQo9CULCDQv9GA0LjQs9C+0LTQvdGL0YUg0LTQu9GPINC/0L7QstGB0LXQtNC90LXQstC90L7Qs9C+INC40YHQv9C+0LvRjNC30L7QstCw0L3QuNGPLCDQstC40LTQuNC80L4sINC90LXRgi4='),
  'set /p a=&lt;c:\secret\secret.doc',
  (Decode-Utf8Base64 'TGlzdFtBY3RpdmF0YWJsZV1OYW1lcw=='),
  (Decode-Utf8Base64 'U3FsQ29tbWFuZA=='),
  (Decode-Utf8Base64 'PGNvZGU+Li4vPC9jb2RlPiwgPGNvZGU+Li88L2NvZGU+IOKAlCDQv9C10YDQtdGF0L7QtCDQvdCwINGD0YDQvtCy0LXQvdGMINCy0YvRiNC1'),
  (Decode-Utf8Base64 '0L/RgNCw0LLQsCA8Y29kZT42NjY8L2NvZGU+IC8gPGNvZGU+RklMRV9BTllfQUNDRVNTPC9jb2RlPg=='),
  (Decode-Utf8Base64 '0LIg0L7QtNC90L7QstGA0LXQvNC10L3QvdC+INCy0YvQv9C+0LvQvdGP0Y7RidC40YXRgdGPINC/0YDQvtGG0LXRgdGB0LDRhSDRgNCw0YHQv9GA0LXQtNC10LvQtdC90LjQtSDQtNC+0LvQttC90L4g0L7RgtC70LjRh9Cw0YLRjNGB0Y8='),
  (Decode-Utf8Base64 '0L3QtdC+0LPRgNCw0L3QuNGH0LXQvdC90L4g0LTQvtC70LPQviDQvdC10LLQt9C40YDQsNGPINC90LAgQVNMUg=='),
  'dbus-send [--system]'
)
foreach ($forbiddenText in $forbiddenP19Text) {
  if ($p19Html.IndexOf($forbiddenText, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) { Fail "p19 contains obsolete or unsafe text: $forbiddenText" }
}
if ($P19Only) {
  Write-Output 'P19 CONTENT CHECK OK'
  return
}

$data = Get-Content -LiteralPath $lecturesPath -Encoding UTF8 -Raw | ConvertFrom-Json
$lectures = @($data.lectures)
$additionalFolders = @($data.additionalSites | Where-Object { $null -ne $_ } | Select-Object -ExpandProperty folder)

foreach ($htaccessPath in @(
  (Join-Path $rootPath '.htaccess'),
  (Join-Path (Join-Path $rootPath 'p19') '.htaccess')
)) {
  if (-not (Test-Path -LiteralPath $htaccessPath)) { Fail "Missing CSP control file: $htaccessPath" }
  $htaccess = Get-Content -LiteralPath $htaccessPath -Encoding UTF8 -Raw
  if ($htaccess -notmatch 'img-src[^\r\n"]*https://mc\.yandex\.com[^\r\n"]*https://\*\.mc\.yandex\.com') {
    Fail "$htaccessPath does not allow Yandex Metrika image endpoints on mc.yandex.com"
  }
  if ($htaccess -notmatch 'connect-src[^\r\n"]*https://mc\.yandex\.com[^\r\n"]*https://\*\.mc\.yandex\.com') {
    Fail "$htaccessPath does not allow Yandex Metrika connection endpoints on mc.yandex.com"
  }
  if ($htaccess -notmatch 'connect-src[^\r\n"]*wss://mc\.yandex\.com[^\r\n"]*wss://\*\.mc\.yandex\.com') {
    Fail "$htaccessPath does not allow Yandex Metrika WebSocket endpoints on mc.yandex.com"
  }
}

# summary.cards counts homepage cards; an entry with catalogueHidden is published but temporarily not listed there.
$listedLectures = @($lectures | Where-Object { -not $_.catalogueHidden })
if ($listedLectures.Count -ne [int]$data.summary.cards) {
  Fail "lectures.json listed count $($listedLectures.Count) != summary.cards $($data.summary.cards)"
}

$duplicatePositions = $lectures | Group-Object position | Where-Object Count -gt 1
if ($duplicatePositions) {
  Fail "Duplicate lecture positions: $($duplicatePositions.Name -join ', ')"
}

$expectedPositions = 1..$lectures.Count
$actualPositions = @($lectures | Sort-Object position | ForEach-Object { [int]$_.position })
for ($i = 0; $i -lt $expectedPositions.Count; $i++) {
  if ($actualPositions[$i] -ne $expectedPositions[$i]) {
    Fail "Position sequence mismatch at index ${i}: got $($actualPositions[$i]), expected $($expectedPositions[$i])"
  }
}

$domainFolders = @($lectures | Select-Object -ExpandProperty folder -Unique)
foreach ($folder in $domainFolders) {
  $folderPath = Join-Path $rootPath $folder
  $folderIndex = Join-Path $folderPath 'index.html'
  if (-not (Test-Path -LiteralPath $folderPath)) { Fail "Missing folder $folder" }
  if (-not (Test-Path -LiteralPath $folderIndex)) { Fail "Missing $folder\index.html" }
}

$rootLocaleDirs = @('ru')
$expectedRootLocaleFiles = @('ru/index.html', 'ru/course-map.html')
$rootPathPrefix = $rootPath.TrimEnd('\') + '\'
$actualRootLocaleFiles = @(
  foreach ($localeDir in $rootLocaleDirs) {
    $localePath = Join-Path $rootPath $localeDir
    if (-not (Test-Path -LiteralPath $localePath -PathType Container)) {
      Fail "Missing root locale directory: $localeDir"
    }
    Get-ChildItem -LiteralPath $localePath -File -Recurse -Force | ForEach-Object {
      if (-not $_.FullName.StartsWith($rootPathPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        Fail "Root locale file escapes the repository boundary: $($_.FullName)"
      }
      $_.FullName.Substring($rootPathPrefix.Length).Replace('\', '/')
    }
  }
)
$unexpectedRootLocaleFiles = @($actualRootLocaleFiles | Where-Object { $_ -notin $expectedRootLocaleFiles })
$missingRootLocaleFiles = @($expectedRootLocaleFiles | Where-Object { $_ -notin $actualRootLocaleFiles })
if ($unexpectedRootLocaleFiles.Count -gt 0) {
  Fail "Unexpected root locale files: $($unexpectedRootLocaleFiles -join ', ')"
}
if ($missingRootLocaleFiles.Count -gt 0) {
  Fail "Missing root locale files: $($missingRootLocaleFiles -join ', ')"
}

$actualRootDirObjects = @(Get-ChildItem -LiteralPath $rootPath -Directory -Force)
$quarantineDirs = @(
  $actualRootDirObjects |
    Where-Object { $_.Name.StartsWith('_') -and $_.Name -ne '_PROJECT' } |
    Select-Object -ExpandProperty Name
)
if ($quarantineDirs.Count -ne 1) {
  if ($quarantineDirs.Count -gt 1) {
    Fail "Expected at most one quarantine directory, got $($quarantineDirs.Count)"
  }
}
$allowedLocalToolDirs = @('.git', '.github', '.codegraph', '.codex', '.claude', '.agents', '.serena', '.gigacode', '.qwen', '.vscode', '.idea', '.sbom-tool', '.ruff_cache', 'output')
$localWorkspaceDirs = @(
  $actualRootDirObjects |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName '.obsidian') } |
    Select-Object -ExpandProperty Name
)
# The parallel homepage belongs to the root website, not to a lecture domain.
# Its exact pages and assets are allowlisted by Get-RootReleaseFiles.
# Additional managed sites have explicit public payloads in lectures.json.
$allowedRootDirs = $allowedLocalToolDirs + @('_PROJECT', 'release', 'docs', 'tests', 'new') + $rootLocaleDirs + $localWorkspaceDirs + $quarantineDirs + $domainFolders + $additionalFolders
$unexpectedRootDirs = @(
  $actualRootDirObjects |
    Where-Object { $allowedRootDirs -notcontains $_.Name } |
    Select-Object -ExpandProperty Name
)
if ($unexpectedRootDirs.Count -gt 0) {
  Fail "Unexpected root directories: $($unexpectedRootDirs -join ', ')"
}

$readyLocal = @($lectures | Where-Object status -eq 'ready-local').Count
$publishedSnapshot = @($lectures | Where-Object status -eq 'published-snapshot').Count
if ($readyLocal -ne [int]$data.summary.readyLocal) {
  Fail "ready-local count $readyLocal != summary.readyLocal $($data.summary.readyLocal)"
}
if ($publishedSnapshot -ne [int]$data.summary.publishedSnapshot) {
  Fail "published-snapshot count $publishedSnapshot != summary.publishedSnapshot $($data.summary.publishedSnapshot)"
}

# Both homepages are built from lectures.json by _PROJECT/home/build.py and carry
# every card, the Person/WebSite block and the ItemList in the HTML itself, so
# the built files are compared with the registry directly.
function Get-JsonLd([string]$Html, [string]$Id, [string]$Label) {
  $match = [regex]::Match($Html, '(?s)<script\b(?=[^>]*\btype="application/ld\+json")(?=[^>]*\bid="' + $Id + '")[^>]*>(.*?)</script>')
  if (-not $match.Success) { Fail "$Label missing static JSON-LD block $Id" }
  try { return $match.Groups[1].Value | ConvertFrom-Json } catch { Fail "$Label JSON-LD block $Id is not valid JSON: $($_.Exception.Message)" }
}

$listedUrls = @($listedLectures | ForEach-Object { ([string]$_.url).TrimEnd('/') })
foreach ($page in @(
  [pscustomobject]@{ Label = 'index.html'; Text = $rootIndexHtml },
  [pscustomobject]@{ Label = 'ru/index.html'; Text = $ruIndexHtml }
)) {
  # причина: массива LECTURES на странице больше нет, адреса читаются из карточек.
  $cardCount = [regex]::Matches($page.Text, '<li data-id="').Count
  $cardUrls = @([regex]::Matches($page.Text, '(?s)<li data-id="(?:(?!</li>).)*?<a class="btn[^"]*" href="([^"]+)"') | ForEach-Object { $_.Groups[1].Value })
  if ($cardUrls.Count -ne $cardCount) { Fail "$($page.Label): $cardCount cards but $($cardUrls.Count) card links" }
  if ($cardUrls.Count -ne $listedLectures.Count) {
    Fail "$($page.Label) card count $($cardUrls.Count) != lectures.json listed count $($listedLectures.Count)"
  }
  $cardUrlsNormalized = @($cardUrls | ForEach-Object { $_.TrimEnd('/') })
  foreach ($url in $listedUrls) {
    if ($cardUrlsNormalized -notcontains $url) { Fail "$($page.Label) has no card for $url" }
  }
  foreach ($url in $cardUrlsNormalized) {
    if ($listedUrls -notcontains $url) { Fail "$($page.Label) card is not in lectures.json: $url" }
  }
  if ($cardUrlsNormalized -notcontains 'https://spdx.pikov.expert') { Fail "$($page.Label) has no card for spdx.pikov.expert" }

  $profile = Get-JsonLd -Html $page.Text -Id 'ld-profile' -Label $page.Label
  if (@($profile.'@graph' | Where-Object { $_.'@type' -eq 'Person' }).Count -eq 0) { Fail "$($page.Label) static JSON-LD missing Person" }

  # причина: раньше число обязано было быть переменной скрипта, чтобы не разойтись с каталогом.
  # Теперь список собирается заранее, поэтому само число сверяется с карточками.
  $list = Get-JsonLd -Html $page.Text -Id 'ld-lectures' -Label $page.Label
  if ($list.'@type' -ne 'ItemList') { Fail "$($page.Label): ld-lectures is not an ItemList" }
  if ($list.numberOfItems -isnot [int] -or $list.numberOfItems -ne $cardUrls.Count) {
    Fail "$($page.Label): ItemList numberOfItems must be the JSON number $($cardUrls.Count), got $(ConvertTo-Json -InputObject $list.numberOfItems)"
  }
  $listItems = @($list.itemListElement)
  if ($listItems.Count -ne $cardUrls.Count) { Fail "$($page.Label): ItemList has $($listItems.Count) items for $($cardUrls.Count) cards" }
  for ($i = 0; $i -lt $listItems.Count; $i++) {
    if ([int]$listItems[$i].position -ne $i + 1) { Fail "$($page.Label): ItemList position $($listItems[$i].position) at place $($i + 1)" }
    if ($cardUrlsNormalized -notcontains ([string]$listItems[$i].item.url).TrimEnd('/')) { Fail "$($page.Label): ItemList names $($listItems[$i].item.url), which has no card" }
  }
  Write-Output "HOMEPAGE CHECK OK: $($page.Label), $($cardUrls.Count) cards"
}

[xml]$sitemap = Get-Content -LiteralPath $sitemapPath -Encoding UTF8 -Raw
$ns = New-Object System.Xml.XmlNamespaceManager($sitemap.NameTable)
$ns.AddNamespace('sm', 'http://www.sitemaps.org/schemas/sitemap/0.9')
$sitemapUrls = @($sitemap.SelectNodes('//sm:url/sm:loc', $ns) | ForEach-Object { $_.'#text' })
$expectedSitemapUrls = New-Object System.Collections.Generic.HashSet[string]
[void]$expectedSitemapUrls.Add('https://pikov.expert/')
[void]$expectedSitemapUrls.Add('https://pikov.expert/course-map.html')
[void]$expectedSitemapUrls.Add('https://pikov.expert/ru/course-map.html')
foreach ($lecture in $lectures) {
  $loc = [string]$lecture.url
  if ($loc.Contains('#')) { $loc = $loc.Split('#')[0] }
  [void]$expectedSitemapUrls.Add($loc)
}
foreach ($loc in $expectedSitemapUrls) {
  if ($sitemapUrls -notcontains $loc) { Fail "Sitemap missing $loc" }
}

$robots = Get-Content -LiteralPath $robotsPath -Encoding UTF8 -Raw
if ($robots -notmatch 'Sitemap:\s+https://pikov\.expert/sitemap\.xml') {
  Fail "robots.txt does not include canonical sitemap"
}
if ($robots -match 'komrad-build|2026-06-20|_PROJECT') {
  Fail "robots.txt includes an internal or obsolete path"
}

$trackedHtml = git -C $rootPath grep -n 'pikov@yandex\.ru' -- '*.html' 2>$null
if ($LASTEXITCODE -eq 0 -and $trackedHtml) {
  Fail "Public HTML still references pikov@yandex.ru"
}

$webvisorHtml = git -C $rootPath grep -n 'webvisor:true' -- '*.html' 2>$null
if ($LASTEXITCODE -eq 0 -and $webvisorHtml) {
  Fail "Yandex Webvisor/session replay must stay disabled unless explicitly approved"
}

$spdxExternalFontAwesome = git -C $rootPath grep -n -F 'netdna.bootstrapcdn.com/font-awesome' -- 'spdx' 2>$null
if ($LASTEXITCODE -eq 0 -and $spdxExternalFontAwesome) {
  Fail "SPDX content loads external Font Awesome that is blocked by the site CSP"
}

$spdxLegacyGoogleAnalytics = git -C $rootPath grep -n -E 'google-analytics\.com/ga\.js|_gaq|UA-3676394-2' -- 'spdx' 2>$null
if ($LASTEXITCODE -eq 0 -and $spdxLegacyGoogleAnalytics) {
  Fail "SPDX content still contains the obsolete Google Analytics loader blocked by CSP"
}

$spdxHtaccessPath = Join-Path (Join-Path $rootPath 'spdx') '.htaccess'
$spdxHtaccess = Get-Content -LiteralPath $spdxHtaccessPath -Encoding UTF8 -Raw
$spdxHtmlFilesMatch = '<FilesMatch "(?i)^(?!\.)(?!^(?:LICENSE|NOTICE)$)(?!.*\.(?:css|html?|ico|js|json|jsonld|md|ttl|txt|xml|zip|orig|py)$).+$">'
$spdxHtmlFilesMatchBlock = '(?is)' + [regex]::Escape($spdxHtmlFilesMatch) + '\s*ForceType\s+text/html\s*</FilesMatch>'
if ($spdxHtaccess -notmatch $spdxHtmlFilesMatchBlock) {
  Fail "SPDX .htaccess does not assign text/html to paired extensionless pages"
}

$spdxKnownAssetExtension = '\.(?:css|html?|ico|js|json|jsonld|md|ttl|txt|xml|zip|orig|py)$'
$spdxKnownAssetNames = @('LICENSE', 'NOTICE')
$spdxHtmlCandidates = @(Get-ChildItem -LiteralPath (Join-Path $rootPath 'spdx') -Recurse -File | Where-Object {
  -not $_.Name.StartsWith('.') -and $_.Name -notin $spdxKnownAssetNames -and $_.Name -notmatch $spdxKnownAssetExtension
})
$spdxUnsafeForcedHtml = @($spdxHtmlCandidates | Where-Object {
  -not (Test-Path -LiteralPath ($_.FullName + '.html') -PathType Leaf)
})
if ($spdxUnsafeForcedHtml.Count -gt 0) {
  Fail "SPDX ForceType rule would cover a non-HTML asset: $($spdxUnsafeForcedHtml[0].FullName)"
}

foreach ($blockedPath in @(
  'p19/materials',
  'ppk/materials_from_4days',
  'threats-kii/threats-kii',
  'astralinux01/materials/astra-linux-se-1.8.3.7'
)) {
  $candidate = Join-Path $rootPath $blockedPath
  if (Test-Path -LiteralPath $candidate) {
    $trackedBlocked = git -C $rootPath ls-files -- $blockedPath
    if ($LASTEXITCODE -eq 0 -and $trackedBlocked) {
      Fail "High-risk or duplicate tracked path remains: $blockedPath"
    }
  }
}

foreach ($folder in $domainFolders) {
  $lecture = @($lectures | Where-Object { $_.folder -eq $folder })[0]
  if (-not $lecture) { Fail "Missing $folder in lectures.json" }

  $lectureHtmlPath = Join-Path (Join-Path $rootPath $folder) 'index.html'
  $lectureHtml = Get-Content -LiteralPath $lectureHtmlPath -Encoding UTF8 -Raw
  if ($lectureHtml -notmatch '<link\s+rel="canonical"\s+href="([^"]+)"') { Fail "$folder missing canonical" }
  $expectedIndexUrl = Get-ExpectedIndexUrl $lecture
  if ($Matches[1] -ne $expectedIndexUrl) { Fail "$folder canonical $($Matches[1]) != $expectedIndexUrl" }
  if ($lectureHtml -notmatch 'property="og:url"\s+content="([^"]+)"') { Fail "$folder missing og:url" }
  if ($Matches[1] -ne $expectedIndexUrl) { Fail "$folder og:url $($Matches[1]) != $expectedIndexUrl" }
  if ($lectureHtml -notmatch 'property="og:image"\s+content="https://[^"]+"') {
    Fail "$folder missing og:image"
  }
  # The digit lab and the webinar series open in English; their Russian pages live under /ru/.
  $pageLang = if ($folder -in @('neural-network-digit-recognition', '56939-lections', 'fuzz-kit')) { 'en' } else { 'ru' }
  Assert-PublicHtmlMetadata -Html $lectureHtml -Label $folder -ExpectedUrl $expectedIndexUrl -RequireBrandBack $true -ExpectedLang $pageLang
}

foreach ($lecture in @($lectures | Where-Object { ([string]$_.url).Split('#')[0].EndsWith('.html') })) {
  $cleanUrl = ([string]$lecture.url).Split('#')[0]
  $fileName = [System.IO.Path]::GetFileName(([Uri]$cleanUrl).AbsolutePath)
  $pagePath = Join-Path (Join-Path $rootPath ([string]$lecture.folder)) $fileName
  if (-not (Test-Path -LiteralPath $pagePath)) { Fail "Missing lecture detail page: $pagePath" }
  $pageHtml = Get-Content -LiteralPath $pagePath -Encoding UTF8 -Raw
  Assert-PublicHtmlMetadata -Html $pageHtml -Label "$($lecture.folder)/$fileName" -ExpectedUrl $cleanUrl -RequireBrandBack $true
}

# The other pages of the webinar series that have a card of their own in the catalogue.
foreach ($page in @(@('ru', 'ru'), @('EP01', 'en'))) {
  $pageHtml = Get-Content -LiteralPath (Join-Path $rootPath "56939-lections/$($page[0])/index.html") -Encoding UTF8 -Raw
  Assert-PublicHtmlMetadata -Html $pageHtml -Label "56939-lections/$($page[0])" -ExpectedUrl "https://56939-lections.pikov.expert/$($page[0])/" -RequireBrandBack $true -ExpectedLang $page[1]
}

# Обратная ссылка стоит не только на первых страницах: проверяются все страницы поддоменов, кроме исходников и сборок.
# Раздатки, схемы, суфлёры, ответы к заданиям и тексты лицензий открываются со страницы своего курса, кнопки на них нет.
# У kapo таких страниц 16: слайды четырёх занятий, суфлёры к ним и их копии без сети, общий суфлёр с копией без сети и две схемы.
$pagesWithoutCatalogueLink = @{
  '27-07-2026' = 1
  '27001' = 5
  '5485-1' = 1
  'astra-hardening' = 4
  'dast' = 3
  'fstec-sdlc' = 14
  'gost56939' = 11
  'kamaz-ai' = 132
  'kapo' = 16
  'knowledge-tests' = 2
  'local-triage' = 3
  'pentest' = 2
  'spdx' = 813
}
$catalogueLinkPages = 0
$catalogueLinkGaps = @{}
$catalogueLinkFolders = @($domainFolders + $additionalFolders | Select-Object -Unique)
foreach ($folder in $catalogueLinkFolders) {
  $folderPath = Join-Path $rootPath $folder
  foreach ($page in @(Get-ChildItem -LiteralPath $folderPath -Recurse -File -Filter '*.html')) {
    $relative = $page.FullName.Substring($rootPath.TrimEnd('\').Length + 1).Replace('\', '/')
    if ($relative -match '/(?:_[^/]+|release|node_modules)/') { continue }
    $pageHtml = [System.IO.File]::ReadAllText($page.FullName, [System.Text.Encoding]::UTF8)
    if ($pageHtml -notmatch '(?<![\w-])brand-back(?![\w-])[^"<>]*"[^>]*>') {
      $catalogueLinkGaps[$folder] = @($catalogueLinkGaps[$folder] | Where-Object { $_ }) + $relative
      continue
    } else {
      $catalogueProblem = Get-CataloguePageProblem -Relative $relative -Html $pageHtml
    }
    if ($catalogueProblem) { Fail "$relative $catalogueProblem" }
    $catalogueLinkPages++
  }
}
$gapProblem = Get-CatalogueGapProblem -Missing $catalogueLinkGaps -Expected $pagesWithoutCatalogueLink
if ($gapProblem) { Fail $gapProblem }
if ($catalogueLinkPages -lt $domainFolders.Count) { Fail "catalogue link sweep read only $catalogueLinkPages pages" }

foreach ($folder in @('main-rbpo', 'tz', 'fstec-sdlc', 'kapo', 'sast', 'p19', 'ppk')) {
  $lectureHtmlPath = Join-Path (Join-Path $rootPath $folder) 'index.html'
  $lectureHtml = Get-Content -LiteralPath $lectureHtmlPath -Encoding UTF8 -Raw
  if ($lectureHtml -notmatch '<meta\s+name="description"') { Fail "$folder missing meta description" }
  if ($lectureHtml -notmatch '<meta\s+name="author"') { Fail "$folder missing meta author" }
}

Write-Output "SMOKE OK"
Write-Output "lectures=$($lectures.Count)"
Write-Output "domainFolders=$($domainFolders.Count)"
Write-Output "readyLocal=$readyLocal"
Write-Output "publishedSnapshot=$publishedSnapshot"
Write-Output "sitemapUrls=$($sitemapUrls.Count)"
Write-Output "catalogueLinkPages=$catalogueLinkPages"
Write-Output "pagesWithoutCatalogueLink=$(($catalogueLinkGaps.Values | ForEach-Object { $_.Count } | Measure-Object -Sum).Sum)"
