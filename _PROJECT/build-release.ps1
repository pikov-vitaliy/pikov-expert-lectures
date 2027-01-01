param(
  [string]$Root = (Split-Path -Parent $PSScriptRoot),
  [string]$ReleaseDate = '',
  [string]$AcceptedSourceCommit = '',
  [switch]$KeepStaging,
  [switch]$FailOnIssues
)

$ErrorActionPreference = 'Stop'

function Fail([string]$Message) {
  throw "RELEASE FAIL: $Message"
}

function Test-GitCommitOnMainHistory(
  [string]$RepositoryRoot,
  [string]$Commit,
  [object]$GitCommand
) {
  $originMainRef = 'refs/remotes/origin/main'
  & $GitCommand.Source -C $RepositoryRoot show-ref --verify --quiet $originMainRef 2>$null
  if ($LASTEXITCODE -eq 0) {
    & $GitCommand.Source -C $RepositoryRoot merge-base --is-ancestor $Commit $originMainRef 2>$null
    return ($LASTEXITCODE -eq 0)
  }

  $localMainRef = 'refs/heads/main'
  & $GitCommand.Source -C $RepositoryRoot show-ref --verify --quiet $localMainRef 2>$null
  if ($LASTEXITCODE -ne 0) { return $false }
  & $GitCommand.Source -C $RepositoryRoot merge-base --is-ancestor $Commit $localMainRef 2>$null
  return ($LASTEXITCODE -eq 0)
}

function Get-GitReleaseState([string]$RepositoryRoot) {
  if (-not (Test-Path -LiteralPath (Join-Path $RepositoryRoot '.git'))) {
    return [pscustomobject]@{
      isRepository = $false
      sourceCommit = $null
      sourceRef = $null
      onMainHistory = $false
      trackedDirty = $true
    }
  }

  $gitCommand = Get-Command git -ErrorAction SilentlyContinue
  if ($null -eq $gitCommand) {
    Fail 'Git is required to establish release provenance in a repository checkout'
  }

  $headOutput = @(& $gitCommand.Source -C $RepositoryRoot rev-parse --verify HEAD 2>&1)
  $headExitCode = $LASTEXITCODE
  $sourceCommit = $null
  if ($headExitCode -eq 0) {
    $sourceCommit = (($headOutput | Select-Object -First 1) -as [string]).Trim().ToLowerInvariant()
    if ($sourceCommit -notmatch '^[0-9a-f]{40}$') {
      Fail "Git HEAD is not a full 40-character commit: $sourceCommit"
    }
  }

  $refOutput = @(& $gitCommand.Source -C $RepositoryRoot symbolic-ref -q HEAD 2>$null)
  $sourceRef = if ($LASTEXITCODE -eq 0 -and $refOutput.Count -gt 0) {
    ([string]$refOutput[0]).Trim()
  } else {
    'detached-HEAD'
  }

  $statusOutput = @(& $gitCommand.Source -c core.quotepath=false -C $RepositoryRoot status --porcelain=v1 --untracked-files=no 2>&1)
  if ($LASTEXITCODE -ne 0) {
    Fail "Could not inspect tracked Git state for release provenance: $($statusOutput -join ' ')"
  }
  $trackedChanges = @($statusOutput | Where-Object { -not [string]::IsNullOrWhiteSpace([string]$_) })
  $onMainHistory = $false
  if ($null -ne $sourceCommit) {
    $onMainHistory = Test-GitCommitOnMainHistory `
      -RepositoryRoot $RepositoryRoot `
      -Commit $sourceCommit `
      -GitCommand $gitCommand
  }

  return [pscustomobject]@{
    isRepository = $true
    sourceCommit = $sourceCommit
    sourceRef = $sourceRef
    onMainHistory = $onMainHistory
    trackedDirty = ($trackedChanges.Count -gt 0)
  }
}

$archiveHelper = Join-Path $PSScriptRoot 'deterministic-archive.ps1'
if (-not (Test-Path -LiteralPath $archiveHelper -PathType Leaf)) {
  Fail "Missing deterministic archive helper: $archiveHelper"
}
. $archiveHelper

function Get-RelativePathSafe([string]$BasePath, [string]$Path) {
  $base = [System.IO.Path]::GetFullPath($BasePath).TrimEnd('\') + '\'
  $target = [System.IO.Path]::GetFullPath($Path)
  $baseUri = [Uri]::new($base)
  $targetUri = [Uri]::new($target)
  [Uri]::UnescapeDataString($baseUri.MakeRelativeUri($targetUri).ToString()).Replace('/', '\')
}

function Test-LexicalPathWithin([string]$Parent, [string]$Child, [switch]$AllowEqual) {
  $parentFull = [System.IO.Path]::GetFullPath($Parent).TrimEnd('\')
  $childFull = [System.IO.Path]::GetFullPath($Child).TrimEnd('\')
  if ($AllowEqual -and $childFull.Equals($parentFull, [System.StringComparison]::OrdinalIgnoreCase)) {
    return $true
  }
  return $childFull.StartsWith($parentFull + '\', [System.StringComparison]::OrdinalIgnoreCase)
}

function Assert-ChildPath([string]$Parent, [string]$Child, [switch]$AllowEqual) {
  if (-not (Test-LexicalPathWithin -Parent $Parent -Child $Child -AllowEqual:$AllowEqual)) {
    Fail "Unsafe path outside parent: $([System.IO.Path]::GetFullPath($Child))"
  }
}

function Assert-NoReparsePathComponents([string]$BoundaryRoot, [string]$TargetPath, [switch]$RequireTarget) {
  Assert-ChildPath -Parent $BoundaryRoot -Child $TargetPath -AllowEqual
  $boundaryFull = [System.IO.Path]::GetFullPath($BoundaryRoot).TrimEnd('\')
  $targetFull = [System.IO.Path]::GetFullPath($TargetPath).TrimEnd('\')
  $targetItem = Get-Item -LiteralPath $targetFull -Force -ErrorAction SilentlyContinue
  if ($RequireTarget -and $null -eq $targetItem) {
    Fail "Missing release source path: $targetFull"
  }

  $current = $targetFull
  while ($true) {
    $item = Get-Item -LiteralPath $current -Force -ErrorAction SilentlyContinue
    if ($null -ne $item -and (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)) {
      Fail "Release path contains a reparse point: $current"
    }
    if ($current.Equals($boundaryFull, [System.StringComparison]::OrdinalIgnoreCase)) { break }
    $parent = Split-Path -Parent $current
    if ([string]::IsNullOrWhiteSpace($parent) -or $parent.Equals($current, [System.StringComparison]::OrdinalIgnoreCase)) {
      Fail "Could not validate release path ancestry: $targetFull"
    }
    $current = [System.IO.Path]::GetFullPath($parent).TrimEnd('\')
  }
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
  $folderPath = [System.IO.Path]::GetFullPath((Join-Path $RootPath $Folder))
  Assert-ChildPath -Parent $RootPath -Child $folderPath
  if (-not (Test-Path -LiteralPath $folderPath -PathType Container)) {
    Fail "Missing lecture folder: $Folder"
  }
  Assert-NoReparsePathComponents -BoundaryRoot $RootPath -TargetPath $folderPath -RequireTarget
}

function Assert-SafeLectureDomain([string]$Domain) {
  if ([string]::IsNullOrWhiteSpace($Domain) -or
      $Domain.Length -gt 63 -or
      $Domain -notmatch '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$') {
    Fail "Unsafe lecture domain in lectures.json: $Domain"
  }
}

function Reset-Directory([string]$Path, [string]$RequiredParent) {
  Assert-ChildPath -Parent $RequiredParent -Child $Path
  Assert-NoReparsePathComponents -BoundaryRoot $RequiredParent -TargetPath $RequiredParent -RequireTarget
  Assert-NoReparsePathComponents -BoundaryRoot $RequiredParent -TargetPath $Path
  if (Test-Path -LiteralPath $Path) {
    Remove-Item -LiteralPath $Path -Recurse -Force
  }
  [void](New-Item -ItemType Directory -Path $Path -Force)
  Assert-NoReparsePathComponents -BoundaryRoot $RequiredParent -TargetPath $Path -RequireTarget
}

function Get-ValidatedReleaseSourcePath([string]$SourceRoot, [string]$RelativePath) {
  if ([string]::IsNullOrWhiteSpace($RelativePath) -or [System.IO.Path]::IsPathRooted($RelativePath)) {
    Fail "Unsafe release relative path: $RelativePath"
  }
  $segments = $RelativePath.Replace('/', '\').Split('\')
  if ($segments -contains '..' -or $segments -contains '.') {
    Fail "Unsafe release relative path: $RelativePath"
  }

  $source = [System.IO.Path]::GetFullPath((Join-Path $SourceRoot $RelativePath))
  Assert-ChildPath -Parent $SourceRoot -Child $source
  Assert-ChildPath -Parent $script:ReleaseRepositoryRoot -Child $source -AllowEqual
  Assert-NoReparsePathComponents -BoundaryRoot $script:ReleaseRepositoryRoot -TargetPath $source -RequireTarget
  if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
    Fail "Missing release source file: $source"
  }

  Assert-ReleaseSourcePolicy -SourcePath $source

  return $source
}

function Copy-ReleaseFile([string]$SourceRoot, [string]$StageRoot, [string]$RelativePath) {
  $source = Get-ValidatedReleaseSourcePath -SourceRoot $SourceRoot -RelativePath $RelativePath

  $dest = [System.IO.Path]::GetFullPath((Join-Path $StageRoot $RelativePath))
  Assert-ChildPath -Parent $StageRoot -Child $dest
  Assert-NoReparsePathComponents -BoundaryRoot $StageRoot -TargetPath $StageRoot -RequireTarget
  $destParent = Split-Path -Parent $dest
  Assert-NoReparsePathComponents -BoundaryRoot $StageRoot -TargetPath $destParent
  if (-not (Test-Path -LiteralPath $destParent)) {
    [void](New-Item -ItemType Directory -Path $destParent -Force)
  }
  Assert-NoReparsePathComponents -BoundaryRoot $StageRoot -TargetPath $destParent -RequireTarget
  Copy-Item -LiteralPath $source -Destination $dest -Force
}

function Should-ExcludeDirectory([string]$Name) {
  $lower = $Name.ToLowerInvariant()
  $excluded = @(
    'release',
    'source',
    'tools',
    'output',
    'notes',
    'tests',
    'test-results',
    'node_modules',
    '.git',
    '.codegraph',
    '.codex',
    '.claude',
    '.agents',
    '.gigacode',
    '.qwen',
    '.vscode',
    '.idea',
    'materials_from_4days',
    # Build artifacts of local tooling. A lecture folder that ships runnable
    # code collects these as soon as anyone runs the linter, the tests or the
    # sample app in it, and without this they end up published.
    '__pycache__',
    '.pytest_cache',
    '.ruff_cache',
    '.mypy_cache',
    '.venv',
    'venv',
    'export'
  )
  if ($excluded -contains $lower) { return $true }
  if ($Name.StartsWith('_')) { return $true }
  return $false
}

function Should-ExcludeDistributable([string]$Name) {
  $extension = [System.IO.Path]::GetExtension($Name).ToLowerInvariant()
  return $extension -in @('.pdf', '.pptx', '.docx', '.xlsx', '.eps', '.zip')
}

# Lecture folders explicitly cleared to publish a 'materials.zip' handout bundle.
# The exception is per folder, not per file name: a stray archive dropped into
# any other lecture still gets excluded. Each bundle is assembled by that
# lecture's own build-materials-zip.ps1 from a literal file list, so nothing
# reaches it that was not reviewed.
$script:MaterialsZipFolders = @('27-07-2026', '29-07-2026')

# Generated archives are ignored in Git by design and are rebuilt from literal
# source allowlists immediately before release selection. They are the only
# ignored source artifacts that the global release builder may publish.
$script:ApprovedIgnoredReleaseArtifacts = @(
  'local-triage/materials.zip',
  'dast/downloads/my-first-python-project-v02.zip',
  'kapo/downloads/sca-osa-course.zip',
  'kapo/downloads/sca-lab.zip',
  'kapo/lesson/files/student.zip',
  'kapo/lesson/files/teacher.zip',
  '27-07-2026/materials.zip',
  '29-07-2026/materials.zip',
  'appsec-lections/downloads/day-01-canonical-safe-package.zip',
  'appsec-lections/downloads/day-01-edited-transcript-and-summaries.zip',
  'appsec-lections/downloads/day-02-edited-transcript-and-protocol.zip',
  'appsec-lections/downloads/day-02-laboratory-materials.zip',
  'appsec-lections/downloads/day-02-public-materials.zip',
  'kamaz-ai/downloads/kamaz-ai-day-01.zip',
  'kamaz-ai/downloads/kamaz-ai-day-02.zip',
  'kamaz-ai/downloads/kamaz-ai-day-03.zip',
  'kamaz-ai/downloads/kamaz-ai-day-04.zip',
  'kamaz-ai/downloads/kamaz-ai-day-05.zip',
  'kamaz-ai/downloads/kamaz-ai-course.zip',
  'kamaz-ai/downloads/kamaz-ai-workbook.zip',
  'isprasopen-2026-day-01/files/isprasopen-2026-day-01.zip',
  'isprasopen-2026-day-02/files/isprasopen-2026-day-02.zip',
  'fstec-sdlc/files/student.zip',
  'fstec-sdlc/files/teacher.zip',
  'fuzz-kit/downloads/fuzzing-day.zip'
)

function Test-HighRiskReleaseFileName([string]$Name) {
  $lower = $Name.ToLowerInvariant()
  if ($lower -eq '.env' -or $lower.StartsWith('.env.')) { return $true }
  if ($lower -in @('id_rsa', 'id_ed25519')) { return $true }
  if ($lower -match '\.(?:db|sqlite|sqlite3)(?:-journal|-shm|-wal)?$') { return $true }
  $extension = [System.IO.Path]::GetExtension($lower)
  return $extension -in @('.orig', '.key', '.pem', '.pfx', '.p12', '.kdbx', '.log', '.exe', '.dll', '.msi')
}

function Initialize-IgnoredReleaseSourceGate([string]$RepositoryRoot) {
  $script:IgnoredReleaseSourcePaths = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
  $script:UntrackedReleaseSourcePaths = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
  if (-not (Test-Path -LiteralPath (Join-Path $RepositoryRoot '.git'))) { return }
  $gitCommand = Get-Command git -ErrorAction SilentlyContinue
  if ($null -eq $gitCommand) {
    Fail 'Git is required to verify ignored release sources in a repository checkout'
  }
  $ignored = @(& $gitCommand.Source -c core.quotepath=false -C $RepositoryRoot ls-files --others --ignored --exclude-standard)
  if ($LASTEXITCODE -ne 0) {
    Fail 'Could not enumerate ignored repository artifacts before release selection'
  }
  foreach ($relative in $ignored) {
    if (-not [string]::IsNullOrWhiteSpace($relative)) {
      [void]$script:IgnoredReleaseSourcePaths.Add($relative.Replace('\', '/'))
    }
  }
  $untracked = @(& $gitCommand.Source -c core.quotepath=false -C $RepositoryRoot ls-files --others --exclude-standard)
  if ($LASTEXITCODE -ne 0) {
    Fail 'Could not enumerate untracked repository artifacts before release selection'
  }
  foreach ($relative in $untracked) {
    if (-not [string]::IsNullOrWhiteSpace($relative)) {
      [void]$script:UntrackedReleaseSourcePaths.Add($relative.Replace('\', '/'))
    }
  }
}

function Assert-ReleaseSourcePolicy([string]$SourcePath) {
  if (Test-HighRiskReleaseFileName ([System.IO.Path]::GetFileName($SourcePath))) {
    Fail "High-risk release source file is not allowed: $SourcePath"
  }
  if ($null -eq $script:IgnoredReleaseSourcePaths) { return }
  $relative = Get-RelativePathSafe -BasePath $script:ReleaseRepositoryRoot -Path $SourcePath
  $normalized = $relative.Replace('\', '/')
  if ($script:IgnoredReleaseSourcePaths.Contains($normalized) -and
      $script:ApprovedIgnoredReleaseArtifacts -notcontains $normalized) {
    Fail "Ignored repository artifact is not approved for release: $normalized"
  }
  if ($script:UntrackedReleaseSourcePaths.Contains($normalized)) {
    Fail "Untracked repository artifact is not approved for release: $normalized"
  }
}

# Raw Day 1 working trees are editorial inputs, not public handouts. Their
# reviewed output is rebuilt into the canonical ZIP, transcript ZIP, checksum
# document and manifest. Keep this directory-level boundary ahead of the
# generic nested-file rules so a newly added Markdown or script cannot leak.
$script:QuarantinedNestedDirectories = @{
  # kamaz-ai: lesson videos live on the hosting in www/media (outside Git, uploaded by
  # kamaz-ai/_build/upload-media.sh); deploy-hosting.ps1 keeps that folder. The local copy is
  # only for the Docker preview and must never enter a release archive.
  'kamaz-ai' = @(
    'media'
  )
  # fuzz-kit: the lecture video, the same arrangement.
  'fuzz-kit' = @(
    'media'
  )
  # pikov-live-stt: the demo video, the same arrangement.
  'pikov-live-stt' = @(
    'media'
  )
  'appsec-lections' = @(
    'downloads\day-01\lab-results',
    'downloads\day-01\participant-materials',
    'downloads\day-01\program-and-environment'
  )
}

function Should-ExcludeQuarantinedNestedDirectory([string]$FolderName, [string]$RelativePath) {
  if (-not $script:QuarantinedNestedDirectories.ContainsKey($FolderName)) { return $false }
  $normalized = $RelativePath.Replace('/', '\')
  foreach ($prefix in $script:QuarantinedNestedDirectories[$FolderName]) {
    if ($normalized -eq $prefix -or $normalized.StartsWith($prefix + '\', [System.StringComparison]::OrdinalIgnoreCase)) {
      return $true
    }
  }
  return $false
}

# Narrow allowlist for reviewed nested handouts that must remain downloadable
# from the published HTML. The global distributable rules still exclude every
# other ZIP and README file from lecture releases.
$script:ReviewedNestedDistributables = @{
  'kapo' = @(
    'downloads\composition-analysis-national-standard-draft.pdf',
    'downloads\composition-analysis-national-standard-draft.docx',
    'downloads\sca-osa-course.zip',
    'downloads\sca-lab.zip',
    'downloads\SHA256SUMS.txt',
    'lesson\files\blanks.docx',
    'lesson\files\lesson-1.pptx',
    'lesson\files\lesson-2.pptx',
    'lesson\files\lesson-3.pptx',
    'lesson\files\lesson-4.pptx',
    'lesson\files\slides-1.pdf',
    'lesson\files\slides-2.pdf',
    'lesson\files\slides-3.pdf',
    'lesson\files\slides-4.pdf',
    'lesson\files\teacher-plan.docx',
    'lesson\files\teacher-plan.pdf',
    'lesson\files\workbook.docx',
    'lesson\files\workbook.pdf',
    'lesson\files\student.zip',
    'lesson\files\teacher.zip'
  )
  'dast' = @(
    'downloads\dynamic-analysis-national-standard-draft.pdf',
    'downloads\dynamic-analysis-explanatory-note.pdf',
    'downloads\gost-r-56939-2024.pdf',
    'downloads\gost-r-71207-2024.pdf',
    'downloads\pns-dynamic-analysis.pdf',
    'downloads\pns-dynamic-analysis.md',
    'downloads\my-first-python-project-v02.zip',
    'downloads\SHA256SUMS.txt',
    'downloads\aflpp_fuzzing_windows10_student.pdf',
    'downloads\aflpp_fuzzing_windows10_student.md',
    'downloads\libfuzzer_main_cpp_student.pdf',
    'downloads\libfuzzer_main_cpp_student.md',
    'downloads\fuzzing_bug_fix_demo.pdf',
    'downloads\fuzzing_bug_fix_demo.md'
  )

  'main-rbpo' = @(
    'downloads\mantra-brpo-rbpo-v03.pdf',
    'downloads\konspekt-rbpo-ot-processa-k-dokumentam.md',
    'downloads\SHA256SUMS.txt'
  )
  'scaner-vs' = @(
    'materials\README.md',
    'materials\downloads\all-labs-markdown.zip',
    'materials\downloads\inspector-labs-markdown.zip',
    'materials\downloads\scanner-labs-markdown.zip'
  )
  # Day 1 publishes only the reviewed transcript and the canonical package
  # rebuilt from Markdown plus the bounded local lab. Legacy combined archives
  # with unreviewed binaries are deliberately not allowlisted.
  'appsec-lections' = @(
    'downloads\day-01-edited-transcript-and-summaries.zip',
    'downloads\day-01-canonical-safe-package.zip',
    'downloads\day-01-SHA256SUMS.md',
    'downloads\day-01-manifest.json',
    'lab\juice-shop\README.md',
    'downloads\day-02-edited-transcript-and-protocol.zip',
    'downloads\day-02-laboratory-materials.zip',
    'downloads\day-02-public-materials.zip',
    'downloads\day-02\participant-materials\lr-memory\README.md',
    'downloads\day-02\participant-materials\lr-ssrf\README.md'
  )
  # The folder that learners unpack before the practice sessions.
  'fuzz-kit' = @(
    'downloads\fuzzing-day.zip'
  )
  # Offline packages of the five course days and of the whole course.
  'kamaz-ai' = @(
    'downloads\kamaz-ai-day-01.zip',
    'downloads\kamaz-ai-day-02.zip',
    'downloads\kamaz-ai-day-03.zip',
    'downloads\kamaz-ai-day-04.zip',
    'downloads\kamaz-ai-day-05.zip',
    'downloads\kamaz-ai-course.zip',
    'downloads\kamaz-ai-workbook.zip',
    # Script archive published by the author of the "Skrytyy sloy" channel for
    # viewers of his AI-agent video; kept byte-for-byte (SHA-256 on video-notes.html),
    # tracked in Git, published with attribution by the course author's decision.
    'materials\video-notes\agent.zip',
    # Easter egg on the course home page: sample filled workbook (PDF and Word), approved after review
    # 24.11.2026; exact paths, PDF SHA-256 pinned in test-public-release-independence.ps1.
    'x\681a72c4c4474658b43d\Рабочая-тетрадь-образец-заполнения.pdf',
    'x\681a72c4c4474658b43d\Рабочая-тетрадь-образец-заполнения.docx',
    # Word template of the course workbook linked from praktika.html; the same file as in kamaz-ai-workbook.zip.
    'materials\praktika\Рабочая-тетрадь-итогового-проекта.docx',
    # "Practical advice" (sovety.html) as Word and PDF and the YCodex guide PDF, reviewed 25.11.2026.
    'materials\sovety\Практические-советы-по-применению-ИИ-в-РФ.docx',
    'materials\sovety\Практические-советы-по-применению-ИИ-в-РФ.pdf',
    'materials\sovety\YCodex-установка-и-первый-запуск.pdf',
    # Topic slides as PDF and PowerPoint (day pages) and the supplier letter of the day 2 exercise;
    # SHA-256 pinned in test-public-release-independence.ps1.
    'materials\day-01\slides\День-1-Слайды-Тема-1.1-Модели-и-сервисы.pdf',
    'materials\day-01\slides\День-1-Слайды-Тема-1.1-Модели-и-сервисы.pptx',
    'materials\day-01\slides\День-1-Слайды-Тема-1.2-Запросы.pdf',
    'materials\day-01\slides\День-1-Слайды-Тема-1.2-Запросы.pptx',
    'materials\day-02\practice\День-2-Письмо-поставщика-со-скрытой-строкой.docx',
    'materials\day-02\slides\День-2-Слайды-Тема-2.1-Защита-информации.pdf',
    'materials\day-02\slides\День-2-Слайды-Тема-2.1-Защита-информации.pptx',
    'materials\day-02\slides\День-2-Слайды-Тема-2.2-Техническая-документация.pdf',
    'materials\day-02\slides\День-2-Слайды-Тема-2.2-Техническая-документация.pptx',
    'materials\day-03\slides\День-3-Слайды-Тема-3.1-Поиск-решений.pdf',
    'materials\day-03\slides\День-3-Слайды-Тема-3.1-Поиск-решений.pptx',
    'materials\day-03\slides\День-3-Слайды-Тема-3.2-Анализ-отказов.pdf',
    'materials\day-03\slides\День-3-Слайды-Тема-3.2-Анализ-отказов.pptx',
    'materials\day-04\slides\День-4-Слайды-Тема-4.1-Расчёты.pdf',
    'materials\day-04\slides\День-4-Слайды-Тема-4.1-Расчёты.pptx',
    'materials\day-04\slides\День-4-Слайды-Тема-4.2-Испытания.pdf',
    'materials\day-04\slides\День-4-Слайды-Тема-4.2-Испытания.pptx',
    'materials\day-05\slides\День-5-Слайды-Тема-5.1-Инструменты.pdf',
    'materials\day-05\slides\День-5-Слайды-Тема-5.1-Инструменты.pptx',
    'materials\day-05\slides\День-5-Слайды-Тема-5.2-Свой-сценарий.pdf',
    'materials\day-05\slides\День-5-Слайды-Тема-5.2-Свой-сценарий.pptx'
  )
}

function Should-IncludeReviewedNestedDistributable([string]$FolderName, [string]$RelativePath) {
  if (-not $script:ReviewedNestedDistributables.ContainsKey($FolderName)) { return $false }
  $normalized = $RelativePath.Replace('/', '\')
  return $script:ReviewedNestedDistributables[$FolderName] -contains $normalized
}

function Should-ExcludeFile([string]$Name) {
  $lower = $Name.ToLowerInvariant()
  if ($lower -eq 'index1.html' -or $lower -like 'indexold*.html' -or $lower -like 'index-v*.html') { return $true }
  if (Should-ExcludeDistributable $Name) { return $true }
  if ($Name.ToLowerInvariant().EndsWith('.md') -and $Name.ToLowerInvariant() -ne 'materials.md') { return $true }
  if ($Name -like '00_*.md') { return $true }
  if ($Name -in @('README.md', 'SOURCE.md')) { return $true }
  if ($Name.EndsWith('.tmp') -or $Name.EndsWith('.bak')) { return $true }
  return $false
}

function Should-ExcludeNestedFile([string]$Name) {
  $lower = $Name.ToLowerInvariant()
  $generatedReadFirstHtml = ((1095, 1080, 1090, 1072, 1090, 1100, 45, 1087, 1077, 1088, 1074, 1099, 1084 | ForEach-Object { [char]$_ }) -join '') + '.html'
  if ($Name.StartsWith('_')) { return $true }
  if ($lower -eq $generatedReadFirstHtml) { return $true }
  if (Should-ExcludeDistributable $Name) { return $true }
  if ($lower -like 'img_*.jpg' -or $lower -like 'img_*.jpeg') { return $true }
  if ($Name -like '00_*.md') { return $true }
  if ($Name -in @('README.md', 'SOURCE.md')) { return $true }
  if ($Name.EndsWith('.tmp') -or $Name.EndsWith('.bak')) { return $true }
  return $false
}

function Get-ThreatsReleaseFiles([string]$FolderPath) {
  # The supplied catalogue has a closed public payload. Canonical build inputs,
  # review notes, extra workbooks and future scratch files are never selected.
  $publicFiles = @('.htaccess', 'excluded-threats.csv', 'excluded.html', 'favicon.svg', 'index.html', 'robots.txt', 'sitemap.xml', 'software-threats.csv', 'thrlist.xlsx')
  foreach ($relative in $publicFiles) {
    $source = Get-ValidatedReleaseSourcePath -SourceRoot $FolderPath -RelativePath $relative
    if ($relative -eq 'thrlist.xlsx') {
      $hash = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($hash -cne 'e412ac6a8a6f49f0e21d532d87d86665c8df95354fa71c9fc0e7201f34f0fa2b') {
        Fail 'Threat snapshot differs from the reviewed public XLSX; review its data and metadata before updating the pinned hash'
      }
    }
  }
  return $publicFiles
}

function Get-DomainReleaseFiles([string]$FolderPath) {
  $folderName = Split-Path -Leaf $FolderPath
  # A reviewed public payload stays closed when the site becomes a catalogue entry.
  $additional = @($siteEntries | Where-Object { $_.folder -eq $folderName -and $_.PSObject.Properties.Name -contains 'publicFiles' })
  if ($additional.Count -gt 0 -or @($additionalSites | Where-Object { $_.folder -eq $folderName }).Count -gt 0) {
    if ($additional.Count -ne 1 -or @($additional[0].publicFiles).Count -eq 0) { Fail "Invalid additional site allowlist: $folderName" }
    foreach ($relative in @($additional[0].publicFiles)) {
      [void](Get-ValidatedReleaseSourcePath -SourceRoot $FolderPath -RelativePath $relative)
    }
    return @($additional[0].publicFiles)
  }
  if ((Split-Path -Leaf $FolderPath) -eq 'threats') {
    return Get-ThreatsReleaseFiles -FolderPath $FolderPath
  }
  $files = New-Object System.Collections.Generic.List[string]

  Get-ChildItem -LiteralPath $FolderPath -File -Force | ForEach-Object {
    if (($_.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
      Fail "Release source file is a reparse point: $($_.FullName)"
    }
    if (Test-HighRiskReleaseFileName $_.Name) {
      Fail "High-risk release source file is not allowed: $($_.FullName)"
    }
    if (-not (Should-ExcludeFile $_.Name)) {
      $files.Add($_.Name)
    }
  }

  $folderName = Split-Path -Leaf $FolderPath
  if ($script:MaterialsZipFolders -contains $folderName) {
    $bundlePath = Join-Path $FolderPath 'materials.zip'
    if (Test-Path -LiteralPath $bundlePath -PathType Leaf) {
      $files.Add('materials.zip')
    }
  }

  Get-ChildItem -LiteralPath $FolderPath -Directory -Force | ForEach-Object {
    if (Should-ExcludeDirectory $_.Name) { return }
    if (($_.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
      Fail "Release source directory is a reparse point: $($_.FullName)"
    }
    Get-ChildItem -LiteralPath $_.FullName -File -Recurse -Force | ForEach-Object {
      # Excluded directories must be honoured at EVERY depth, not just at the
      # top level. A lecture folder that ships runnable code grows nested
      # '__pycache__' and '.ruff_cache' the moment anyone runs it, and their
      # files carry ordinary names that no per-file rule would catch.
      $relative = Get-RelativePathSafe -BasePath $FolderPath -Path $_.FullName
      $segments = $relative.Split('\')
      $parentSegments = @($segments | Select-Object -First ([Math]::Max($segments.Count - 1, 0)))
      if (@($parentSegments | Where-Object { Should-ExcludeDirectory $_ }).Count -gt 0) { return }

      if (($_.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
        Fail "Release source file is a reparse point: $($_.FullName)"
      }
      if (Test-HighRiskReleaseFileName $_.Name) {
        Fail "High-risk release source file is not allowed: $($_.FullName)"
      }

      if (Should-ExcludeQuarantinedNestedDirectory -FolderName $folderName -RelativePath $relative) { return }

      # Photographs taken during the first-day session are a private editorial
      # source. Keep this narrow guard even if a local working folder returns.
      if ($folderName -eq 'appsec-lections' -and $relative -match '^downloads\\day-01\\slides(\\|$)') { return }

      # Day 2 is published only as a reconstructed accessible HTML deck.
      # Keep both the former gallery index and its image directory out of a
      # release even if somebody reintroduces a local working copy.
      if ($folderName -eq 'appsec-lections' -and ($relative -eq 'assets\\day-02-slides.js' -or $relative -match '^assets\\day-02-slides(\\|$)')) { return }

      # Published AppSec downloads use Markdown for reader-facing text. Raw
      # ASR TXT files must not re-enter the public release by accident.
      if ($folderName -eq 'appsec-lections' -and $relative -match '^downloads\\.*\.txt$') {
        throw "TXT is not allowed in published AppSec downloads: $relative"
      }

      if (Should-IncludeReviewedNestedDistributable -FolderName $folderName -RelativePath $relative) {
        $files.Add($relative)
        return
      }

      if (-not (Should-ExcludeNestedFile $_.Name)) {
        $files.Add($relative)
      }
    }
  }

  @($files | Sort-Object -Unique)
}

function Get-RootReleaseFiles([string]$RootPath) {
  $rootNames = @(
    '.htaccess',
    # Site icons of the root pages: personal mark, built by build-site-icons.mjs.
    'apple-touch-icon.png',
    'course-map.html',
    'favicon.ico',
    'favicon.svg',
    'index.html',
    'new/index.html',
    'new/ru/index.html',
    'new/about/index.html',
    'new/ru/about/index.html',
    'new/assets/styles.css',
    'new/assets/site.js',
    'new/assets/illustrations/rbpo.webp',
    'new/assets/illustrations/os.webp',
    'new/assets/illustrations/reg.webp',
    'new/assets/illustrations/offense.webp',
    'new/assets/illustrations/edu.webp',
    'photo.jpg',
    'robots.txt',
    'ru/course-map.html',
    'ru/index.html',
    'sitemap.xml',
    'yandex_bf73d77ba788688e.html'
  )
  @($rootNames | Where-Object { Test-Path -LiteralPath (Join-Path $RootPath $_) })
}

function Normalize-LocalUrl([string]$Url) {
  $u = $Url.Trim()
  if ($u.Length -eq 0) { return $null }
  $u = $u.Trim('"', "'", ' ')
  if ($u.Length -eq 0) { return $null }
  if ($u.StartsWith('#')) { return $null }
  if ($u -match '^(?i)(https?:|mailto:|tel:|javascript:|data:|about:|//)') { return $null }
  $u = ($u -split '#', 2)[0]
  $u = ($u -split '\?', 2)[0]
  if ($u.Length -eq 0) { return $null }
  try {
    return [Uri]::UnescapeDataString($u)
  } catch {
    return $u
  }
}

function Get-StaticResourceMarkup([string]$Html) {
  # Script bodies are raw text in HTML, not rendered elements. Keep each
  # opening tag so an external script src still participates in resource QA.
  # Quoted attributes may contain >; the raw-text body ends at </script> or EOF.
  $scriptElement = '(?is)(<script\b(?:[^''"<>]|"[^"]*"|''[^'']*'')*>).*?(?:</script\s*>|$)'
  return [regex]::Replace($Html, $scriptElement, '$1</script>')
}

function Test-StaticRelease([string]$StageRoot, [string]$SiteName) {
  $issues = @()
  # Resolve-Path preserves Windows 8.3 aliases (for example RUNNER~1), while
  # Get-ChildItem expands them in FullName. Use the same filesystem spelling
  # for the stage boundary and all candidates before comparing containment.
  $StageRoot = (Get-Item -LiteralPath $StageRoot -Force).FullName
  $stageResolved = [System.IO.Path]::GetFullPath($StageRoot).TrimEnd('\') + '\'
  $htmlFiles = @(
    Get-ChildItem -LiteralPath $StageRoot -Recurse -File -Force |
      Where-Object { $_.Extension.ToLowerInvariant() -in @('.html', '.htm') }
  )

  if (-not (Test-Path -LiteralPath (Join-Path $StageRoot 'index.html'))) {
    $issues += [pscustomobject]@{ severity = 'P0'; site = $SiteName; file = 'index.html'; issue = 'index.html is missing in release root' }
  }

  foreach ($htmlFile in $htmlFiles) {
    $relativeHtml = Get-RelativePathSafe -BasePath $StageRoot -Path $htmlFile.FullName
    $html = Get-Content -LiteralPath $htmlFile.FullName -Encoding UTF8 -Raw
    $resourceMarkup = Get-StaticResourceMarkup $html

    foreach ($pattern in @('(?i)(?:href|src)\s*=\s*["'']([^"'']+)["'']', '(?i)url\(([^)]*\.(?:png|jpe?g|gif|svg|webp|ico|css|js|woff2?|ttf|eot|pdf)[^)]*)\)')) {
      foreach ($match in [regex]::Matches($resourceMarkup, $pattern)) {
        $raw = $match.Groups[1].Value
        $local = Normalize-LocalUrl $raw
        if (-not $local) { continue }

        if ($local -match '^[A-Za-z]:\\') {
          $issues += [pscustomobject]@{ severity = 'P0'; site = $SiteName; file = $relativeHtml; issue = "absolute local path reference: $raw" }
          continue
        }

        if ($local -match '(^|/|\\)(_PROJECT|release|source|_[^/\\]*)($|/|\\)') {
          $issues += [pscustomobject]@{ severity = 'P0'; site = $SiteName; file = $relativeHtml; issue = "internal path reference: $raw" }
          continue
        }

        $candidate = $local.Replace('/', '\')
        if ($candidate.StartsWith('\')) {
          $candidatePath = Join-Path $StageRoot $candidate.TrimStart('\')
        } else {
          $candidatePath = Join-Path (Split-Path -Parent $htmlFile.FullName) $candidate
        }
        try {
          $fullCandidate = [System.IO.Path]::GetFullPath($candidatePath)
        } catch {
          $issues += [pscustomobject]@{ severity = 'P1'; site = $SiteName; file = $relativeHtml; issue = "invalid local resource reference: $raw" }
          continue
        }
        if (-not (($fullCandidate + '\').StartsWith($stageResolved, [System.StringComparison]::OrdinalIgnoreCase))) {
          $issues += [pscustomobject]@{ severity = 'P0'; site = $SiteName; file = $relativeHtml; issue = "path escapes release root: $raw" }
          continue
        }
        if (-not (Test-Path -LiteralPath $fullCandidate)) {
          $issues += [pscustomobject]@{ severity = 'P1'; site = $SiteName; file = $relativeHtml; issue = "missing local resource: $raw" }
        }
      }
    }
  }

  return @($issues)
}

function New-Manifest([string]$StageRoot, [object]$Target, [object[]]$Issues, [string]$ArchiveName) {
  $filesByPath = New-Object 'System.Collections.Generic.Dictionary[string,string]' ([System.StringComparer]::Ordinal)
  foreach ($file in @(Get-ChildItem -LiteralPath $StageRoot -Recurse -File -Force)) {
    $relative = (Get-RelativePathSafe -BasePath $StageRoot -Path $file.FullName).Replace('\', '/')
    if ($filesByPath.ContainsKey($relative)) {
      Fail "Duplicate source tree path while creating manifest: $relative"
    }
    $filesByPath.Add($relative, $file.FullName)
  }

  [string[]]$relativePaths = @($filesByPath.Keys)
  [System.Array]::Sort($relativePaths, [System.StringComparer]::Ordinal)
  $files = @(
    foreach ($relative in $relativePaths) {
      $fullPath = [string]$filesByPath[$relative]
      $file = Get-Item -LiteralPath $fullPath -Force
      [pscustomobject]@{
        path = $relative
        size = $file.Length
        sha256 = (Get-DeterministicFileSha256 -Path $fullPath).ToLowerInvariant()
      }
    }
  )

  $treeLines = @(
    $files | ForEach-Object {
      "$($_.path)`t$($_.size)`t$($_.sha256)"
    }
  )
  $treeText = ($treeLines -join "`n") + "`n"
  $treeBytes = (New-Object System.Text.UTF8Encoding($false)).GetBytes($treeText)
  $sourceTreeSha256 = (Get-DeterministicSha256 -Bytes $treeBytes).ToLowerInvariant()

  [pscustomobject]@{
    generated = "$($script:ReleaseDateValue)T00:00:00Z"
    releaseDate = $script:ReleaseDateValue
    provenanceVersion = 1
    releaseKind = $script:ReleaseProvenance.releaseKind
    sourceCommit = $script:ReleaseProvenance.sourceCommit
    sourceRef = $script:ReleaseProvenance.sourceRef
    sourceDirty = $script:ReleaseProvenance.sourceDirty
    deployable = $script:ReleaseProvenance.deployable
    policyDecision = $script:ReleaseProvenance.policyDecision
    sourceTreeSha256 = $sourceTreeSha256
    target = $Target
    archive = $ArchiveName
    fileCount = $files.Count
    files = $files
    staticIssues = $Issues
  }
}

$rootPath = (Resolve-Path -LiteralPath $Root).Path
$script:ReleaseRepositoryRoot = [System.IO.Path]::GetFullPath($rootPath).TrimEnd('\')
Assert-NoReparsePathComponents -BoundaryRoot $script:ReleaseRepositoryRoot -TargetPath $script:ReleaseRepositoryRoot -RequireTarget
$acceptedCommit = $AcceptedSourceCommit.Trim().ToLowerInvariant()
if ($acceptedCommit.Length -gt 0 -and $acceptedCommit -notmatch '^[0-9a-f]{40}$') {
  Fail "AcceptedSourceCommit must be a full 40-character hexadecimal commit, got $AcceptedSourceCommit"
}
Initialize-IgnoredReleaseSourceGate -RepositoryRoot $script:ReleaseRepositoryRoot
$projectPath = Join-Path $rootPath '_PROJECT'
$lecturesPath = Join-Path $projectPath 'lectures.json'
if (-not (Test-Path -LiteralPath $lecturesPath)) { Fail "Missing _PROJECT\lectures.json" }

$astraLabsBuilder = Join-Path $projectPath 'build-astra-hardening-labs.ps1'
if (-not (Test-Path -LiteralPath $astraLabsBuilder -PathType Leaf)) {
  Fail "Missing _PROJECT\build-astra-hardening-labs.ps1"
}
& $astraLabsBuilder -Check

$data = Get-Content -LiteralPath $lecturesPath -Encoding UTF8 -Raw | ConvertFrom-Json
if ([string]::IsNullOrWhiteSpace($ReleaseDate)) {
  $ReleaseDate = [string]$data.updated
}
if ($ReleaseDate -notmatch '^\d{4}-\d{2}-\d{2}$') {
  Fail "ReleaseDate must be YYYY-MM-DD, got $ReleaseDate"
}
$script:ReleaseDateValue = $ReleaseDate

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

$targets = New-Object System.Collections.Generic.List[object]

$targets.Add([pscustomobject]@{
  kind = 'root'
  folder = ''
  domain = 'pikov.expert'
  url = 'https://pikov.expert/'
  title = 'Root lecture catalog'
})

foreach ($folder in $uniqueFolders) {
  $lecture = @($siteEntries | Where-Object { $_.folder -eq $folder })[0]
  $targets.Add([pscustomobject]@{
    kind = 'domain'
    folder = $folder
    domain = "$($lecture.domain).pikov.expert"
    url = $lecture.url
    title = $lecture.title
  })
}

# Build every canonical generated handout before selecting any release source.
# A builder can legitimately replace an ignored generated archive, but it must
# not be able to create an undeclared ignored/untracked file after the Git gate
# snapshot and have that file selected by the broad site-file enumerator.
foreach ($target in @($targets | Where-Object { $_.kind -eq 'domain' })) {
  $sourceRoot = Join-Path $rootPath $target.folder

  if ($target.folder -eq 'threats') {
    Write-Output 'CHECK generated threats catalogue'
    & node (Join-Path $sourceRoot '_build\build.mjs') --check
    if ($LASTEXITCODE -ne 0) { Fail 'Threat catalogue generated files are stale or inconsistent' }
  }

  if ($target.folder -eq 'scaner-vs') {
    $scanerBundleScript = Join-Path $projectPath 'build-scaner-vs-archives.ps1'
    if (-not (Test-Path -LiteralPath $scanerBundleScript -PathType Leaf)) {
      Fail "Missing Scanner-VS bundle builder: $scanerBundleScript"
    }
    Write-Output 'RUN bundle scaner-vs'
    & $scanerBundleScript -Root $rootPath | Out-Null
  }

  $bundleScript = Join-Path $sourceRoot '_build\build-materials-zip.ps1'
  if (Test-Path -LiteralPath $bundleScript -PathType Leaf) {
    Write-Output "RUN bundle $($target.folder)"
    & $bundleScript | Out-Null
    if ($LASTEXITCODE -ne 0) {
      Fail "Bundle builder failed for $($target.folder) with exit code $LASTEXITCODE"
    }
  }
}

# Refresh after all builders and before all selection. From this point until
# staging, release inputs are read-only and every selected path is checked
# against the post-build tracked/ignored/untracked repository state.
Initialize-IgnoredReleaseSourceGate -RepositoryRoot $script:ReleaseRepositoryRoot

$gitState = Get-GitReleaseState -RepositoryRoot $script:ReleaseRepositoryRoot
if ($acceptedCommit.Length -gt 0) {
  if (-not $gitState.isRepository) {
    Fail 'AcceptedSourceCommit requires a Git repository checkout'
  }
  if ($gitState.sourceCommit -cne $acceptedCommit) {
    Fail "AcceptedSourceCommit does not match Git HEAD: expected $acceptedCommit, got $($gitState.sourceCommit)"
  }
  if (-not $gitState.onMainHistory) {
    Fail "AcceptedSourceCommit is not in accepted main history: $acceptedCommit"
  }
  if ($gitState.trackedDirty) {
    Fail 'Accepted release requires a clean tracked Git tree after all release builders have run'
  }
  $script:ReleaseProvenance = [pscustomobject]@{
    releaseKind = 'accepted'
    sourceCommit = $gitState.sourceCommit
    sourceRef = 'refs/heads/main'
    sourceDirty = $false
    deployable = $true
    policyDecision = 'allow-deploy'
  }
} else {
  $script:ReleaseProvenance = [pscustomobject]@{
    releaseKind = 'candidate'
    sourceCommit = $gitState.sourceCommit
    sourceRef = $gitState.sourceRef
    sourceDirty = [bool]$gitState.trackedDirty
    deployable = $false
    policyDecision = 'deny-deploy'
  }
}

$rootReleaseFiles = @(Get-RootReleaseFiles $rootPath)
foreach ($relativeFile in $rootReleaseFiles) {
  [void](Get-ValidatedReleaseSourcePath -SourceRoot $rootPath -RelativePath $relativeFile)
}

$domainReleaseFiles = @{}
foreach ($target in @($targets | Where-Object { $_.kind -eq 'domain' })) {
  $sourceRoot = Join-Path $rootPath $target.folder
  $selected = @(Get-DomainReleaseFiles $sourceRoot)
  foreach ($relativeFile in $selected) {
    [void](Get-ValidatedReleaseSourcePath -SourceRoot $sourceRoot -RelativePath $relativeFile)
  }
  $domainReleaseFiles[$target.folder] = $selected
}

$stagingRoot = Join-Path $projectPath ".release-staging-$ReleaseDate"
Reset-Directory -Path $stagingRoot -RequiredParent $projectPath

$results = New-Object System.Collections.Generic.List[object]

foreach ($target in $targets) {
  if ($target.kind -eq 'root') {
    $sourceRoot = $rootPath
    $releaseDir = Join-Path $rootPath 'release'
    $archiveName = "pikov.expert-root-release-$ReleaseDate.zip"
    $relativeFiles = $rootReleaseFiles
    $stageName = 'root'
  } else {
    $sourceRoot = Join-Path $rootPath $target.folder
    if (-not (Test-Path -LiteralPath (Join-Path $sourceRoot 'index.html'))) {
      Fail "Missing index.html for $($target.folder)"
    }
    $releaseDir = Join-Path $sourceRoot 'release'
    $archiveName = "$($target.domain)-release-$ReleaseDate.zip"

    $relativeFiles = $domainReleaseFiles[$target.folder]
    $stageName = $target.folder
  }

  Reset-Directory -Path $releaseDir -RequiredParent $sourceRoot
  $stageDir = Join-Path $stagingRoot $stageName
  Reset-Directory -Path $stageDir -RequiredParent $stagingRoot

  foreach ($relativeFile in $relativeFiles) {
    Copy-ReleaseFile -SourceRoot $sourceRoot -StageRoot $stageDir -RelativePath $relativeFile
  }
  $preserveBytesPaths = @()
  if ($target.kind -eq 'domain' -and $target.folder -eq 'threats') {
    # These downloads intentionally retain the reviewed UTF-8 BOM and CRLF,
    # matching both the supplied CSV files and the catalogue's browser export.
    $preserveBytesPaths = @('software-threats.csv', 'excluded-threats.csv')
  }
  ConvertTo-DeterministicArchiveTree -Root $stageDir -PreserveBytesPaths $preserveBytesPaths

  $issues = @(Test-StaticRelease -StageRoot $stageDir -SiteName $target.domain)
  $archivePath = Join-Path $releaseDir $archiveName
  Assert-ChildPath -Parent $releaseDir -Child $archivePath
  if (Test-Path -LiteralPath $archivePath) { Remove-Item -LiteralPath $archivePath -Force }

  $stageChildren = @(Get-ChildItem -LiteralPath $stageDir -Force)
  if ($stageChildren.Count -eq 0) { Fail "No files selected for $($target.domain)" }
  New-DeterministicArchive -SourceRoot $stageDir -Destination $archivePath -PreserveBytesPaths $preserveBytesPaths

  $verifyDir = Join-Path $releaseDir 'verify-unpacked'
  Reset-Directory -Path $verifyDir -RequiredParent $releaseDir
  Expand-Archive -LiteralPath $archivePath -DestinationPath $verifyDir -Force
  if (-not (Test-Path -LiteralPath (Join-Path $verifyDir 'index.html'))) {
    Fail "Archive verification failed for $($target.domain): no index.html at unpacked root"
  }
  Remove-Item -LiteralPath $verifyDir -Recurse -Force

  $archiveHash = (Get-DeterministicFileSha256 -Path $archivePath).ToLowerInvariant()
  $archiveItem = Get-Item -LiteralPath $archivePath
  $manifest = New-Manifest -StageRoot $stageDir -Target $target -Issues $issues -ArchiveName $archiveName
  $manifestPath = Join-Path $releaseDir 'MANIFEST.json'
  Write-DeterministicUtf8Text `
    -Path $manifestPath `
    -Text ($manifest | ConvertTo-Json -Depth 10) `
    -TrailingNewline

  $shaPath = Join-Path $releaseDir 'SHA256SUMS.txt'
  $shaLines = New-Object System.Collections.Generic.List[string]
  $shaLines.Add("$archiveHash  $archiveName")
  foreach ($file in $manifest.files) {
    $shaLines.Add("$($file.sha256)  $($file.path)")
  }
  Write-DeterministicUtf8Text -Path $shaPath -Text ($shaLines -join "`n") -TrailingNewline

  $notesPath = Join-Path $releaseDir 'RELEASE_NOTES.md'
  $staticStatus = if ($issues.Count -eq 0) { 'ok' } else { "issues-$($issues.Count)" }
  $riskLines = New-Object System.Collections.Generic.List[string]
  if ($issues.Count -eq 0) {
    $riskLines.Add('- No static local-link blockers were found.')
  } else {
    foreach ($issue in $issues) {
      $riskLines.Add("- [$($issue.severity)] $($issue.file): $($issue.issue)")
    }
  }
  $noteLines = @(
    "# Release notes: $($target.domain)",
    '',
    "Build date: $ReleaseDate",
    "Release kind: $($script:ReleaseProvenance.releaseKind)",
    "Source commit: $($script:ReleaseProvenance.sourceCommit)",
    "Source ref: $($script:ReleaseProvenance.sourceRef)",
    "Source tree SHA256: $($manifest.sourceTreeSha256)",
    "Source dirty: $($script:ReleaseProvenance.sourceDirty.ToString().ToLowerInvariant())",
    "Deployable: $(if ($script:ReleaseProvenance.deployable) { 'yes' } else { 'no' })",
    "Policy decision: $($script:ReleaseProvenance.policyDecision)",
    "Target URL: $($target.url)",
    "Archive: $archiveName",
    "Archive SHA256: $archiveHash",
    "Files in archive: $($manifest.files.Count)",
    "Static QA: $staticStatus",
    "Browser QA: not-run",
    '',
    '## Purpose',
    '',
    'Unpack this archive directly into the target document root. The archive has no extra top-level wrapper directory.',
    '',
    '## Residual risks'
  ) + @($riskLines)
  Write-DeterministicUtf8Text -Path $notesPath -Text ($noteLines -join "`n") -TrailingNewline

  $results.Add([pscustomobject]@{
    kind = $target.kind
    folder = $target.folder
    domain = $target.domain
    url = $target.url
    releaseDir = $releaseDir
    archivePath = $archivePath
    archiveName = $archiveName
    archiveSha256 = $archiveHash
    archiveBytes = $archiveItem.Length
    releaseDate = $ReleaseDate
    provenanceVersion = 1
    releaseKind = $script:ReleaseProvenance.releaseKind
    sourceCommit = $script:ReleaseProvenance.sourceCommit
    sourceRef = $script:ReleaseProvenance.sourceRef
    sourceDirty = $script:ReleaseProvenance.sourceDirty
    deployable = $script:ReleaseProvenance.deployable
    policyDecision = $script:ReleaseProvenance.policyDecision
    sourceTreeSha256 = $manifest.sourceTreeSha256
    fileCount = $manifest.files.Count
    staticIssueCount = $issues.Count
    staticStatus = $staticStatus
    browserQA = 'not-run'
  })
}

$indexPath = Join-Path $projectPath "RELEASE_INDEX_$ReleaseDate.md"
$totalIssues = ($results | Measure-Object staticIssueCount -Sum).Sum
$indexLines = New-Object System.Collections.Generic.List[string]
$indexLines.Add("# Release index pikov.expert")
$indexLines.Add('')
$indexLines.Add("Build date: $ReleaseDate")
$indexLines.Add("Release kind: $($script:ReleaseProvenance.releaseKind)")
$indexLines.Add("Source commit: $($script:ReleaseProvenance.sourceCommit)")
$indexLines.Add("Source ref: $($script:ReleaseProvenance.sourceRef)")
$indexLines.Add("Source dirty: $($script:ReleaseProvenance.sourceDirty.ToString().ToLowerInvariant())")
$indexLines.Add("Deployable: $(if ($script:ReleaseProvenance.deployable) { 'yes' } else { 'no' })")
$indexLines.Add("Policy decision: $($script:ReleaseProvenance.policyDecision)")
$indexLines.Add("Archives: $($results.Count) ($($uniqueFolders.Count) subdomains + root)")
$indexLines.Add("Static issues: $totalIssues")
$indexLines.Add("Browser QA: not-run")
$indexLines.Add('')
$indexLines.Add('## Smoke')
$indexLines.Add('')
$indexLines.Add('Run after build:')
$indexLines.Add('')
$indexLines.Add('```powershell')
$indexLines.Add("powershell -NoProfile -ExecutionPolicy Bypass -File `"$projectPath\smoke-check.ps1`"")
$indexLines.Add('```')
$indexLines.Add('')
$indexLines.Add('## Archives')
$indexLines.Add('')
$indexLines.Add('| Target | URL | Archive | Size | Archive SHA256 | Source tree SHA256 | Static QA | Browser QA |')
$indexLines.Add('|---|---|---|---:|---|---|---|---|')
foreach ($result in $results) {
  $sizeMb = [math]::Round($result.archiveBytes / 1MB, 2)
  $archiveDisplay = $result.archivePath.Replace('\', '\\')
  $indexLines.Add("| $($result.domain) | $($result.url) | $archiveDisplay | $sizeMb MB | $($result.archiveSha256) | $($result.sourceTreeSha256) | $($result.staticStatus) | $($result.browserQA) |")
}
$indexLines.Add('')
$indexLines.Add('## Publishing instruction')
$indexLines.Add('')
$indexLines.Add('- Unpack `pikov.expert-root-release-*.zip` into the document root for `pikov.expert`.')
$indexLines.Add('- Unpack `<subdomain>.pikov.expert-release-*.zip` into the matching subdomain document root.')
$indexLines.Add('- Archives have no extra top-level wrapper directory: `index.html` must land directly in the site root.')
$indexLines.Add("- Deployment is permitted only when `Deployable: yes` and `_PROJECT/deploy-hosting.ps1` receives `-ExpectedSourceCommit $($script:ReleaseProvenance.sourceCommit)`.")
$indexLines.Add('')
$indexLines.Add('## Residual risks')
$indexLines.Add('')
if ($totalIssues -eq 0) {
  $indexLines.Add('- No static local-link blockers were found.')
} else {
  $indexLines.Add("- Static issues found: $totalIssues. See `MANIFEST.json` and `RELEASE_NOTES.md` in each release directory.")
}
$indexLines.Add('- Browser QA is not run by this script yet; run a separate Playwright pass for desktop/tablet/mobile.')
Write-DeterministicUtf8Text -Path $indexPath -Text ($indexLines -join "`n") -TrailingNewline

if (-not $KeepStaging) {
  Remove-Item -LiteralPath $stagingRoot -Recurse -Force
}

Write-DeterministicUtf8Text `
  -Path (Join-Path $projectPath "RELEASE_INDEX_$ReleaseDate.json") `
  -Text ($results | ConvertTo-Json -Depth 6) `
  -TrailingNewline

Write-Output "RELEASE BUILD OK"
Write-Output "archives=$($results.Count)"
Write-Output "staticIssues=$totalIssues"
Write-Output "releaseIndex=$indexPath"

if ($FailOnIssues -and $totalIssues -gt 0) {
  Fail "Static release issues found: $totalIssues"
}
