# Marks shell scripts inside a finished ZIP as executable (Unix mode 0755).
# The shared archive writer stores every file as 0644, so on Linux an unpacked
# start.sh would not run as ./start.sh. Only the central directory changes:
# file bytes, order and timestamps stay as the writer produced them.
function Set-ArchiveUnixExecutable {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string[]]$EntryName
  )

  $bytes = [System.IO.File]::ReadAllBytes($Path)
  $end = $bytes.Length - 22
  if ($end -lt 0 -or [System.BitConverter]::ToUInt32($bytes, $end) -ne 0x06054b50) {
    throw "ZIP end record was not found: $Path"
  }
  $count = [System.BitConverter]::ToUInt16($bytes, $end + 10)
  $offset = [int][System.BitConverter]::ToUInt32($bytes, $end + 16)
  $marked = @()
  for ($index = 0; $index -lt $count; $index++) {
    if ([System.BitConverter]::ToUInt32($bytes, $offset) -ne 0x02014b50) {
      throw "ZIP central directory is damaged: $Path"
    }
    $nameLength = [System.BitConverter]::ToUInt16($bytes, $offset + 28)
    $extraLength = [System.BitConverter]::ToUInt16($bytes, $offset + 30)
    $commentLength = [System.BitConverter]::ToUInt16($bytes, $offset + 32)
    $name = [System.Text.Encoding]::UTF8.GetString($bytes, $offset + 46, $nameLength)
    if ($EntryName -ccontains $name) {
      # "Version made by": 3 is Unix, so that unpackers read the mode below.
      $bytes[$offset + 5] = 3
      # External attributes: 0100755 in the two high bytes, little-endian.
      $bytes[$offset + 38] = 0
      $bytes[$offset + 39] = 0
      $bytes[$offset + 40] = 0xED
      $bytes[$offset + 41] = 0x81
      $marked += $name
    }
    $offset += 46 + $nameLength + $extraLength + $commentLength
  }
  $missing = @($EntryName | Where-Object { $marked -cnotcontains $_ })
  if ($missing.Count -gt 0) { throw "Shell script is missing in ${Path}: $($missing[0])" }

  $temporary = $Path + '.tmp-' + [System.Guid]::NewGuid().ToString('N')
  try {
    [System.IO.File]::WriteAllBytes($temporary, $bytes)
    Move-Item -LiteralPath $temporary -Destination $Path -Force
  }
  finally {
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
  }
}
