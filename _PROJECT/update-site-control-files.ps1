param(
  [string]$Root = (Split-Path -Parent $PSScriptRoot)
)

$ErrorActionPreference = 'Stop'

function Fail([string]$Message) {
  throw "CONTROL FILES FAIL: $Message"
}

function Assert-SafeLectureFolder([string]$RootPath, [string]$Folder) {
  if ([string]::IsNullOrWhiteSpace($Folder) -or
      [System.IO.Path]::IsPathRooted($Folder) -or
      $Folder -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]*$' -or
      $Folder.Contains('/') -or
      $Folder.Contains('\') -or
      $Folder -in @('.', '..') -or
      $Folder.ToLowerInvariant() -in @('release', 'source', 'tools', 'output', 'notes', 'tests', 'test-results', 'node_modules') -or
      $Folder.IndexOfAny([System.IO.Path]::GetInvalidFileNameChars()) -ge 0) {
    Fail "Unsafe lecture folder in lectures.json: $Folder"
  }
  $rootFull = [System.IO.Path]::GetFullPath($RootPath).TrimEnd('\')
  $folderPath = [System.IO.Path]::GetFullPath((Join-Path $RootPath $Folder)).TrimEnd('\')
  if (-not $folderPath.StartsWith($rootFull + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
    Fail "Unsafe lecture folder outside repository: $Folder"
  }
  if (-not (Test-Path -LiteralPath $folderPath -PathType Container)) {
    Fail "Missing folder: $Folder"
  }
  $item = Get-Item -LiteralPath $folderPath -Force
  if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
    Fail "Unsafe lecture folder is a reparse point: $Folder"
  }
}

function Assert-SafeLectureDomain([string]$Domain) {
  if ([string]::IsNullOrWhiteSpace($Domain) -or
      $Domain.Length -gt 63 -or
      $Domain -notmatch '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$') {
    Fail "Unsafe lecture domain in lectures.json: $Domain"
  }
}

function Write-Utf8File([string]$Path, [string[]]$Lines) {
  $parent = Split-Path -Parent $Path
  if (-not (Test-Path -LiteralPath $parent)) {
    [void](New-Item -ItemType Directory -Path $parent -Force)
  }

  $content = [string]::Join([Environment]::NewLine, $Lines)
  if ($Lines.Count -gt 0) { $content += [Environment]::NewLine }

  if (Test-Path -LiteralPath $Path) {
    $existing = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8)
    $existingNormalized = (($existing -replace "`r`n", "`n") -replace "`r", "`n").TrimEnd([char[]]"`n")
    $contentNormalized = (($content -replace "`r`n", "`n") -replace "`r", "`n").TrimEnd([char[]]"`n")
    if ($existingNormalized -ceq $contentNormalized) { return }
  }

  # Write a neighbour file first: an interrupted write must not damage the current one.
  $temporary = "$Path.tmp"
  try {
    [System.IO.File]::WriteAllText($temporary, $content, [System.Text.UTF8Encoding]::new($false))
    if (Test-Path -LiteralPath $Path) { [System.IO.File]::Replace($temporary, $Path, [NullString]::Value) }
    else { [System.IO.File]::Move($temporary, $Path) }
  }
  finally {
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
  }
}

function HtmlPathToUrl([string]$RelativePath, [string]$BaseUrl) {
  $urlPath = $RelativePath.Replace('\', '/')
  if ($urlPath -ieq 'index.html' -or $urlPath -ieq 'index.htm') {
    return $BaseUrl
  }
  return ($BaseUrl.TrimEnd('/') + '/' + $urlPath)
}

function Add-UniqueUrl([System.Collections.Generic.List[string]]$List, [string]$Url) {
  if ([string]::IsNullOrWhiteSpace($Url)) { return }
  $clean = $Url.Trim()
  if ($clean.Contains('#')) { $clean = $clean.Split('#')[0] }
  if ($List -notcontains $clean) { $List.Add($clean) }
}

function Get-RelativePathSafe([string]$BasePath, [string]$Path) {
  $base = (Resolve-Path -LiteralPath $BasePath).Path.TrimEnd('\') + '\'
  $target = (Resolve-Path -LiteralPath $Path).Path
  $baseUri = [Uri]::new($base)
  $targetUri = [Uri]::new($target)
  [Uri]::UnescapeDataString($baseUri.MakeRelativeUri($targetUri).ToString()).Replace('/', '\')
}

function Should-SkipSitemapPath([string]$RelativePath) {
  $normalized = $RelativePath.Replace('\', '/')
  $generatedReadFirstHtml = ((1095, 1080, 1090, 1072, 1090, 1100, 45, 1087, 1077, 1088, 1074, 1099, 1084 | ForEach-Object { [char]$_ }) -join '') + '.html'
  if ($normalized -match '(^|/)(release|source|tools|output|notes|tests|test-results|node_modules)(/|$)') { return $true }
  if ($normalized -match '(^|/)(_PROJECT|_[^/]*|\.git|\.codegraph|\.codex|\.claude|\.agents|\.gigacode|\.qwen|\.vscode|\.idea)(/|$)') { return $true }
  if ($normalized -match '(^|/)index-v[0-9].*\.html$') { return $true }
  if ($normalized -match '(^|/)indexOLD.*\.html$') { return $true }
  if ([System.IO.Path]::GetFileName($normalized) -ieq $generatedReadFirstHtml) { return $true }
  return $false
}

# Reads <folder>/_build/redirects.csv: old;new;... with one header line. Every target must exist,
# and no old address may still be a live page, otherwise the redirect would hide it.
function Read-MovedPages([string]$FolderPath) {
  $file = Join-Path $FolderPath '_build\redirects.csv'
  if (-not (Test-Path -LiteralPath $file)) { return @() }
  $rows = @([System.IO.File]::ReadAllLines($file) | Select-Object -Skip 1 | Where-Object { $_.Trim() })
  if ($rows.Count -eq 0) { Fail "Moved pages list is empty: $file" }
  $seen = @{}
  foreach ($row in $rows) {
    $cells = $row.Split(';')
    if ($cells.Count -lt 2 -or $cells[0] -notmatch '^doc-[0-9a-f]{12}\.html$' -or $cells[1] -notmatch '^(?:doc-[0-9a-f]{12}|index)\.html$') { Fail "Invalid moved page row in $file`: $row" }
    if ($seen.ContainsKey($cells[0])) { Fail "Duplicate moved page in $file`: $($cells[0])" }
    $seen[$cells[0]] = $true
    if (Test-Path -LiteralPath (Join-Path $FolderPath "library\$($cells[0])")) { Fail "Moved page still exists: $($cells[0])" }
    if (-not (Test-Path -LiteralPath (Join-Path $FolderPath "library\$($cells[1])"))) { Fail "Moved page target is missing: $($cells[1])" }
    "  Redirect 301 /library/$($cells[0]) /library/$($cells[1])"
  }
}

function New-HtaccessLines([switch]$SpdxExtensionlessHtml, [switch]$RootLocaleRedirect, [switch]$WebpImages, [switch]$SameOriginFrames, [switch]$RevalidateCode, [switch]$LegacyDatedNames, [string[]]$MovedPages, [switch]$OwnNotFoundPage) {
  $lines = [System.Collections.ArrayList]@(
    '# pikov.expert static lecture site rules',
    '# Keep text and Markdown files readable as UTF-8 in browsers.',
    '',
    'DirectoryIndex index.html',
    'AddDefaultCharset UTF-8',
    '',
    '# HTTPS redirect is handled by the hosting layer. Duplicating it here can',
    '# create self-redirect loops when Apache runs behind a TLS terminator.',
    '',
    '<IfModule mod_headers.c>',
    '  Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"',
    '  Header always set X-Content-Type-Options "nosniff"',
    '  Header always set X-Frame-Options "DENY"',
    '  Header always set Referrer-Policy "strict-origin-when-cross-origin"',
    '  Header always set Permissions-Policy "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()"',
    '  Header always set Content-Security-Policy "default-src ''self''; base-uri ''self''; object-src ''none''; frame-ancestors ''none''; img-src ''self'' data: https://mc.yandex.ru https://*.mc.yandex.ru https://mc.yandex.com https://*.mc.yandex.com https://spdx.org; script-src ''self'' ''unsafe-inline'' https://mc.yandex.ru; style-src ''self'' ''unsafe-inline'' https://fonts.googleapis.com; font-src ''self'' data: https://fonts.gstatic.com; connect-src ''self'' https://mc.yandex.ru https://*.mc.yandex.ru https://mc.yandex.com https://*.mc.yandex.com wss://mc.yandex.com wss://*.mc.yandex.com; form-action ''self''; upgrade-insecure-requests"',
    '</IfModule>',
    '',
    '<IfModule mod_headers.c>',
    '<FilesMatch "\.(md|markdown|csv|txt|log|ttl|json|jsonld)$">',
    '  Header set X-Robots-Tag "noindex, noarchive"',
    '</FilesMatch>',
    '</IfModule>',
    '',
    'AddCharset UTF-8 .html .htm .css .js .mjs .json .jsonld .xml .svg .txt .md .markdown .csv .log .ttl',
    'AddType "text/markdown; charset=UTF-8" .md .markdown',
    'AddType "text/plain; charset=UTF-8" .txt .log',
    'AddType application/json .json',
    'AddType application/ld+json .jsonld',
    'AddType text/turtle .ttl',
    'AddType application/pdf .pdf',
    'AddType application/vnd.openxmlformats-officedocument.presentationml.presentation .pptx',
    'AddType application/vnd.openxmlformats-officedocument.wordprocessingml.document .docx',
    'AddType application/vnd.openxmlformats-officedocument.spreadsheetml.sheet .xlsx',
    'AddType image/svg+xml .svg',
    'AddType image/x-icon .ico',
    '',
    '<Files ".htaccess">',
    '  Require all denied',
    '</Files>'
  )

  if ($WebpImages) {
    [void]$lines.Insert($lines.IndexOf('AddType image/svg+xml .svg'), 'AddType image/webp .webp')
  }

  if ($LegacyDatedNames) {
    # Course files used to carry the session date in their names (2026-11-16-...).
    # The public names are undated now; old links keep working. The Cyrillic prefix
    # is built from code points because this script has no BOM for PowerShell 5.1.
    $dayWord = -join [char[]](0x0414, 0x0435, 0x043D, 0x044C)
    $index = $lines.IndexOf('<IfModule mod_headers.c>')
    if ($index -lt 0) { throw 'Legacy names insertion marker is missing from the common template' }
    $legacy = @('# Former dated names of the course files.', '<IfModule mod_alias.c>')
    $legacyDays = [ordered]@{ '16' = 1; '18' = 2; '20' = 3; '23' = 4; '25' = 5 }
    foreach ($date in $legacyDays.Keys) {
      $legacy += ('  RedirectMatch 301 "^/materials/((?:[^/]+/)*)2026-11-{0}-([^/]+)$" "/materials/$1{1}-{2}-$2"' -f $date, $dayWord, $legacyDays[$date])
    }
    $legacy += '  RedirectMatch 301 "^/materials/faq/2026-11-15-([^/]+)$" "/materials/faq/$1"'
    $legacy += @('</IfModule>', '')
    [void]$lines.InsertRange($index, [object[]]$legacy)
  }

  if ($OwnNotFoundPage) {
    $index = $lines.IndexOf('AddDefaultCharset UTF-8')
    if ($index -lt 0) { throw 'Charset marker is missing from the common template' }
    [void]$lines.Insert($index + 1, 'ErrorDocument 404 /404.html')
  }

  if ($MovedPages) {
    # kapo: the library was rebuilt from a new edition, renamed notes got new addresses.
    $index = $lines.IndexOf('<IfModule mod_headers.c>')
    if ($index -lt 0) { throw 'Moved pages insertion marker is missing from the common template' }
    $moved = @('# Renamed library pages keep their old addresses.', '<IfModule mod_alias.c>') + $MovedPages + @('</IfModule>', '')
    [void]$lines.InsertRange($index, [object[]]$moved)
  }

  if ($RootLocaleRedirect) {
    $commentIndex = $lines.IndexOf('# HTTPS redirect is handled by the hosting layer. Duplicating it here can')
    if ($commentIndex -lt 0) {
      throw 'HTTPS ownership comment is missing from the common template'
    }
    $lines.RemoveRange($commentIndex, 2)
    [void]$lines.InsertRange($commentIndex, [object[]]@(
      '# The hosting layer owns the blanket HTTP-to-HTTPS redirect; duplicating that',
      '# rule here can create self-redirect loops behind a TLS terminator. The scoped',
      '# legacy-locale rule below intentionally uses an absolute HTTPS target.'
    ))

    $index = $lines.IndexOf('<IfModule mod_headers.c>')
    if ($index -lt 0) {
      throw 'Root locale redirect insertion marker is missing from the common template'
    }
    [void]$lines.InsertRange($index, [object[]]@(
      '# Legacy Russian locale URL: use the crawlable static /ru/ document.',
      '<IfModule mod_rewrite.c>',
      '  RewriteEngine On',
      '  RewriteCond %{REQUEST_URI} ^/$',
      '  RewriteCond %{QUERY_STRING} ^lang=ru$ [NC]',
      '  RewriteRule ^$ https://pikov.expert/ru/? [R=302,L]',
      '</IfModule>',
      ''
    ))
  }

  if ($SameOriginFrames) {
    # kamaz-ai: the lesson player shows the course's own slide decks in an iframe
    # and syncs them by URL hash. Framing stays limited to the same origin.
    for ($i = 0; $i -lt $lines.Count; $i++) {
      $lines[$i] = ([string]$lines[$i]).Replace('X-Frame-Options "DENY"', 'X-Frame-Options "SAMEORIGIN"').Replace("frame-ancestors 'none'", "frame-ancestors 'self'")
    }
    $index = $lines.IndexOf('AddType image/svg+xml .svg')
    if ($index -lt 0) { throw 'svg AddType marker is missing from the common template' }
    [void]$lines.Insert($index, 'AddType audio/mp4 .m4a')
  }

  if ($RevalidateCode) {
    # neural-network-digit-recognition: ES modules are imported without version tags, so the browser
    # revalidates code on every visit; otherwise old and new modules could mix after an update.
    $index = $lines.IndexOf('<Files ".htaccess">')
    if ($index -lt 0) { throw '.htaccess Files marker is missing from the common template' }
    [void]$lines.InsertRange($index, [object[]]@(
      '<IfModule mod_headers.c>',
      '<FilesMatch "\.(html|js|css|json)$">',
      '  Header set Cache-Control "no-cache"',
      '</FilesMatch>',
      '</IfModule>',
      ''
    ))
  }

  if ($SpdxExtensionlessHtml) {
    $index = $lines.IndexOf('<Files ".htaccess">')
    if ($index -lt 0) {
      throw 'SPDX .htaccess marker is missing from the common template'
    }
    [void]$lines.InsertRange($index, [object[]]@(
      '# Preserve the upstream catalogue path used by license breadcrumbs.',
      '<IfModule mod_alias.c>',
      '  RedirectMatch 301 ^/licenses/?$ https://spdx.pikov.expert/',
      '</IfModule>',
      '',
      '# SPDX publishes each XHTML page both as <id> and <id>.html. Apache cannot',
      '# infer a MIME type for names such as 0BSD or Apache-2.0, while nosniff is set.',
      '# Known non-HTML formats are excluded; smoke-check verifies every remaining',
      '# matched file has a paired .html page.',
      '<FilesMatch "(?i)^(?!\.)(?!^(?:LICENSE|NOTICE)$)(?!.*\.(?:css|html?|ico|js|json|jsonld|md|ttl|txt|xml|zip|orig|py)$).+$">',
      '  ForceType text/html',
      '</FilesMatch>',
      ''
    ))
  }

  [string[]]$lines
}

function New-RobotsLines([string]$SitemapUrl) {
  @(
    'User-agent: *',
    'Allow: /',
    'Disallow: /release/',
    'Disallow: /source/',
    'Disallow: /tools/',
    'Disallow: /output/',
    'Disallow: /notes/',
    'Disallow: /tests/',
    'Disallow: /test-results/',
    'Disallow: /node_modules/',
    'Disallow: /materials_from_4days/',
    'Disallow: /_*/',
    '',
    "Sitemap: $SitemapUrl"
  )
}

function Get-SitemapEntries([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return @() }

  $document = [System.Xml.XmlDocument]::new()
  $document.XmlResolver = $null
  try {
    $document.Load($Path)
  } catch {
    Fail "Invalid sitemap XML at $Path`: $($_.Exception.Message)"
  }

  $entries = New-Object System.Collections.Generic.List[object]
  foreach ($node in @($document.SelectNodes('/*[local-name()="urlset"]/*[local-name()="url"]'))) {
    $locNode = $node.SelectSingleNode('./*[local-name()="loc"]')
    $lastModNode = $node.SelectSingleNode('./*[local-name()="lastmod"]')
    $url = if ($null -eq $locNode) { '' } else { $locNode.InnerText.Trim() }
    $entryLastMod = if ($null -eq $lastModNode) { '' } else { $lastModNode.InnerText.Trim() }
    if ([string]::IsNullOrWhiteSpace($url)) { Fail "Missing sitemap loc in $Path" }
    if ($entryLastMod -notmatch '^\d{4}-\d{2}-\d{2}$') { Fail "Invalid sitemap lastmod for $url in $Path" }
    $entries.Add([pscustomobject]@{ Url = $url; LastMod = $entryLastMod })
  }
  foreach ($entry in $entries) { $entry }
}

function New-SitemapLines([string[]]$Urls, [string]$DefaultLastMod, [object]$LastModsByUrl) {
  $lines = New-Object System.Collections.Generic.List[string]
  $lines.Add('<?xml version="1.0" encoding="UTF-8"?>')
  $lines.Add('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
  foreach ($url in $Urls) {
    $escaped = [System.Security.SecurityElement]::Escape($url)
    $entryLastMod = if ($null -ne $LastModsByUrl -and $LastModsByUrl.ContainsKey($url)) { $LastModsByUrl[$url] } else { $DefaultLastMod }
    $lines.Add('  <url>')
    $lines.Add("    <loc>$escaped</loc>")
    $lines.Add("    <lastmod>$entryLastMod</lastmod>")
    $lines.Add('  </url>')
  }
  $lines.Add('</urlset>')
  @($lines)
}

function Write-SitemapFile([string]$Path, [string[]]$Urls, [string]$DefaultLastMod) {
  $desiredByUrl = [System.Collections.Generic.Dictionary[string,string]]::new([System.StringComparer]::OrdinalIgnoreCase)
  foreach ($url in $Urls) {
    if (-not $desiredByUrl.ContainsKey($url)) { $desiredByUrl.Add($url, $url) }
  }

  $existingEntries = @(Get-SitemapEntries -Path $Path)
  $existingByUrl = [System.Collections.Generic.Dictionary[string,object]]::new([System.StringComparer]::OrdinalIgnoreCase)
  foreach ($entry in $existingEntries) {
    if (-not $existingByUrl.ContainsKey($entry.Url)) { $existingByUrl.Add($entry.Url, $entry) }
  }

  $sameUrlSet = $existingEntries.Count -eq $desiredByUrl.Count
  if ($sameUrlSet) {
    foreach ($url in $desiredByUrl.Keys) {
      if (-not $existingByUrl.ContainsKey($url)) {
        $sameUrlSet = $false
        break
      }
    }
  }
  $sameLastMod = $existingEntries.Count -gt 0
  foreach ($entry in $existingEntries) {
    if ($entry.LastMod -ne $DefaultLastMod) {
      $sameLastMod = $false
      break
    }
  }
  if ($sameUrlSet -and $sameLastMod) { return }

  $orderedUrls = New-Object System.Collections.Generic.List[string]
  $lastModsByUrl = [System.Collections.Generic.Dictionary[string,string]]::new([System.StringComparer]::OrdinalIgnoreCase)
  foreach ($entry in $existingEntries) {
    if ($desiredByUrl.ContainsKey($entry.Url) -and -not $lastModsByUrl.ContainsKey($entry.Url)) {
      $canonicalUrl = $desiredByUrl[$entry.Url]
      $orderedUrls.Add($canonicalUrl)
      $lastModsByUrl.Add($canonicalUrl, $DefaultLastMod)
    }
  }
  foreach ($url in $Urls) {
    if (-not $lastModsByUrl.ContainsKey($url)) {
      $orderedUrls.Add($url)
      $lastModsByUrl.Add($url, $DefaultLastMod)
    }
  }

  Write-Utf8File -Path $Path -Lines (New-SitemapLines -Urls @($orderedUrls) -DefaultLastMod $DefaultLastMod -LastModsByUrl $lastModsByUrl)
}

$rootPath = (Resolve-Path -LiteralPath $Root).Path
$projectPath = Join-Path $rootPath '_PROJECT'
$lecturesPath = Join-Path $projectPath 'lectures.json'
if (-not (Test-Path -LiteralPath $lecturesPath)) { Fail "Missing _PROJECT\lectures.json" }

$data = Get-Content -LiteralPath $lecturesPath -Encoding UTF8 -Raw | ConvertFrom-Json
$lastMod = [string]$data.updated
if ($lastMod -notmatch '^\d{4}-\d{2}-\d{2}$') { Fail "Invalid lectures.json updated date: $lastMod" }
$additionalSites = @()
if ($data.PSObject.Properties.Name -contains 'additionalSites') { $additionalSites = @($data.additionalSites) }
$siteEntries = @($data.lectures) + $additionalSites
$uniqueFolders = @($siteEntries | Select-Object -ExpandProperty folder -Unique)
foreach ($lectureEntry in @($siteEntries)) {
  Assert-SafeLectureDomain -Domain ([string]$lectureEntry.domain)
}
foreach ($folder in $uniqueFolders) {
  Assert-SafeLectureFolder -RootPath $rootPath -Folder ([string]$folder)
}

$rootUrls = New-Object System.Collections.Generic.List[string]
Add-UniqueUrl -List $rootUrls -Url 'https://pikov.expert/'
Add-UniqueUrl -List $rootUrls -Url 'https://pikov.expert/ru/'
Add-UniqueUrl -List $rootUrls -Url 'https://pikov.expert/course-map.html'
Add-UniqueUrl -List $rootUrls -Url 'https://pikov.expert/ru/course-map.html'
foreach ($lecture in @($data.lectures | Sort-Object position)) {
  Add-UniqueUrl -List $rootUrls -Url ([string]$lecture.url)
}

Write-Utf8File -Path (Join-Path $rootPath '.htaccess') -Lines (New-HtaccessLines -RootLocaleRedirect -WebpImages)
Write-Utf8File -Path (Join-Path $rootPath 'robots.txt') -Lines (New-RobotsLines -SitemapUrl 'https://pikov.expert/sitemap.xml')
Write-SitemapFile -Path (Join-Path $rootPath 'sitemap.xml') -Urls @($rootUrls) -DefaultLastMod $lastMod

# Folders whose .htaccess is domain-specific and must NOT be overwritten by the
# common template. The 27001 deck unpacks its runtime into blob: URLs and needs
# 'unsafe-eval' plus blob: in script-src; the shared policy drops both and the
# slide navigation stops working. robots.txt and sitemap.xml are still generated.
$customHtaccessFolders = @('27001', 'local-triage', 'mossecos-lessons', '29-07-2026', 'main-rbpo', 'dast', 'p18', 'redirect-27-07-2026', 'redirect-29-07-2026', 'rbpo-audit-start-result')

# Some sites intentionally curate all three controls. Scanner-VS publishes
# selected Markdown materials in its sitemap, serves offline ZIP archives,
# blocks those downloads in robots.txt, and adds ZIP-specific response headers.
$customControlFolders = @('scaner-vs')

foreach ($folder in $uniqueFolders) {
  $folderPath = Join-Path $rootPath $folder
  if (-not (Test-Path -LiteralPath $folderPath)) { Fail "Missing folder: $folder" }
  $lecture = @($siteEntries | Where-Object { $_.folder -eq $folder } | Sort-Object position)[0]
  $domain = "$($lecture.domain).pikov.expert"
  $baseUrl = "https://$domain/"

  if ($folder -eq 'spdx') {
    Write-Utf8File -Path (Join-Path $folderPath '.htaccess') -Lines (New-HtaccessLines -SpdxExtensionlessHtml)
    Write-Utf8File -Path (Join-Path $folderPath 'robots.txt') -Lines (New-RobotsLines -SitemapUrl ($baseUrl + 'sitemap.xml'))
    Write-Output "controlExternalFolder=$folder"
    continue
  }

  if ($customControlFolders -contains $folder) {
    foreach ($controlName in @('.htaccess', 'robots.txt', 'sitemap.xml')) {
      if (-not (Test-Path -LiteralPath (Join-Path $folderPath $controlName))) {
        Fail "Folder $folder is marked as having custom controls, but $controlName is missing"
      }
    }
    Write-Output "controlCustomFiles=$folder"
    continue
  }

  $urls = New-Object System.Collections.Generic.List[string]
  foreach ($entry in @($siteEntries | Where-Object { $_.folder -eq $folder } | Sort-Object position)) {
    Add-UniqueUrl -List $urls -Url ([string]$entry.url)
  }

  Get-ChildItem -LiteralPath $folderPath -Recurse -File -Force |
    Where-Object { $_.Extension.ToLowerInvariant() -in @('.html', '.htm') } |
    Sort-Object FullName |
    ForEach-Object {
      $relative = Get-RelativePathSafe -BasePath $folderPath -Path $_.FullName
      if ($folder -eq 'gost56939' -and $relative.Replace('\', '/') -eq 'materials/process-map-original/index.html') { return }
      # kamaz-ai: the sitemap lists only the course landing pages. teachers.html and 404.html
      # are noindex, and nested materials (teacher keys included) are reached from
      # the day pages rather than advertised to search engines. voice/ holds the slide
      # windows of the lesson player, not pages to land on.
      if ($folder -eq 'kamaz-ai' -and $relative.Replace('\', '/') -match '^(?:teachers|404)\.html$|^(?:materials|voice)/') { return }
      # fstec-sdlc: the teacher page, decks and prompters are noindex; copies in files/ are downloads.
      if ($folder -eq 'fstec-sdlc' -and $relative.Replace('\', '/') -match '^(?:teacher|slides-[1-4]|prompter-(?:[1-4]|all))\.html$|^files/') { return }
      # kapo: the same pages of the lesson day live in lesson/.
      if ($folder -eq 'kapo' -and $relative.Replace('\', '/') -match '^lesson/(?:(?:teacher|slides-[1-4]|prompter-(?:[1-4]|all))\.html$|files/)') { return }
      # The digit lab: the Russian start page is published as /ru/, its canonical address.
      if ($folder -eq 'neural-network-digit-recognition' -and $relative.Replace('\', '/') -eq 'ru/index.html') {
        Add-UniqueUrl -List $urls -Url ($baseUrl + 'ru/')
        return
      }
      # The webinar series: the start page of a folder is published under the address of the folder.
      if ($folder -eq '56939-lections' -and $relative.Replace('\', '/') -match '^(ru|EP\d\d)/index\.html$') {
        Add-UniqueUrl -List $urls -Url ($baseUrl + $Matches[1] + '/')
        return
      }
      if (-not (Should-SkipSitemapPath $relative)) {
        Add-UniqueUrl -List $urls -Url (HtmlPathToUrl -RelativePath $relative -BaseUrl $baseUrl)
      }
    }

  if ($customHtaccessFolders -contains $folder) {
    if (-not (Test-Path -LiteralPath (Join-Path $folderPath '.htaccess'))) {
      Fail "Folder $folder is marked as having a custom .htaccess, but the file is missing"
    }
    Write-Output "controlCustomHtaccess=$folder"
  } else {
    $hasWebpImages = $null -ne (Get-ChildItem -LiteralPath $folderPath -Filter '*.webp' -Recurse -File | Select-Object -First 1)
    Write-Utf8File -Path (Join-Path $folderPath '.htaccess') -Lines (New-HtaccessLines -WebpImages:$hasWebpImages -SameOriginFrames:($folder -eq 'kamaz-ai') -LegacyDatedNames:($folder -eq 'kamaz-ai') -RevalidateCode:($folder -eq 'neural-network-digit-recognition') -MovedPages @(Read-MovedPages $folderPath) -OwnNotFoundPage:(Test-Path -LiteralPath (Join-Path $folderPath '404.html')))
  }
  Write-Utf8File -Path (Join-Path $folderPath 'robots.txt') -Lines (New-RobotsLines -SitemapUrl ($baseUrl + 'sitemap.xml'))
  Write-SitemapFile -Path (Join-Path $folderPath 'sitemap.xml') -Urls @($urls) -DefaultLastMod $lastMod
}

Write-Output "CONTROL FILES OK"
Write-Output "rootUrls=$($rootUrls.Count)"
Write-Output "domainFolders=$($uniqueFolders.Count)"
