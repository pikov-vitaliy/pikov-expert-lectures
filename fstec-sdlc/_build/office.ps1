# Opens each file in a new Word or Excel instance, refreshes it, saves it and exports a PDF.
# The instance is ours only if its own window belongs to a process that was not running before. No other instance is ever closed.
# PidFile gets the number of the confirmed instance: after a timeout office.py names it, but does not end it.
# ASCII only: Windows PowerShell 5.1 reads this file without a BOM.
param([ValidateSet('word', 'excel')][string]$App, [string]$Jobs, [string]$PidFile)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -Namespace Sdlc -Name Win -MemberDefinition '[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint id);'
$list = @([IO.File]::ReadAllText($Jobs, [Text.Encoding]::UTF8) | ConvertFrom-Json | ForEach-Object { $_ })
$exe = if ($App -eq 'word') { 'WINWORD' } else { 'EXCEL' }
$before = @(Get-Process -Name $exe -ErrorAction Ignore | ForEach-Object Id)
$office = New-Object -ComObject $(if ($App -eq 'word') { 'Word.Application' } else { 'Excel.Application' })
$doc, $own, $id = $null, $false, [uint32]0
try {
    if ($App -eq 'word') { $books = $office.Documents } else { $books = $office.Workbooks }
    if ($books.Count -ne 0) { "STATE foreign 0"; exit 1 }
    if ($App -eq 'word') { $doc = $books.Add(); $hwnd = $doc.ActiveWindow.Hwnd } else { $hwnd = $office.Hwnd }  # Word has a window handle only while a document is open
    [void][Sdlc.Win]::GetWindowThreadProcessId([IntPtr]$hwnd, [ref]$id)
    $me = Get-Process | Where-Object { $_.Id -eq $id }
    if ($before -contains $id -or $me.ProcessName -ne $exe) { "STATE foreign $id"; exit 1 }
    [IO.File]::WriteAllText($PidFile, "$id")
    $own = $true
    if ($null -ne $doc) { $doc.Close(0); $doc = $null }
    $office.Visible = $false
    if ($App -eq 'word') { $office.DisplayAlerts = 0 } else { $office.DisplayAlerts = $false; $office.UserControl = $true }  # otherwise Excel quits with us even if somebody opened a workbook in it
    foreach ($job in $list) {
        if ($App -eq 'word') {
            $doc = $office.Documents.Open($job.path, $false, [bool]$job.check, $false)
            if (-not $job.check) {
                foreach ($toc in $doc.TablesOfContents) { $toc.Update() }
                $doc.Repaginate()
                foreach ($toc in $doc.TablesOfContents) { $toc.UpdatePageNumbers() }
            }
            $pages = $doc.ComputeStatistics(2)
            if (-not $job.check) { $doc.Saved = $false; $doc.Save() }
            if ($job.pdf) { $doc.ExportAsFixedFormat($job.pdf, 17, $false, 0, 0, 1, 1, 0, $true, $true, 1, $true, $true, $false) }
            $doc.Close(0)
        } else {
            $doc = $office.Workbooks.Open($job.path, 0, [bool]$job.check)
            if (-not $job.check) {
                foreach ($fit in $job.fit) {
                    $sheet = $doc.Worksheets.Item([int]$fit.sheet)
                    for ($r = [int]$fit.first; $r -le [int]$fit.last; $r++) {
                        $row = $sheet.Rows.Item($r)
                        [void]$row.AutoFit()
                        $need = $row.RowHeight * 1.05 + 5
                        if ($row.RowHeight -ge 409) { throw "Sheet $($fit.sheet), row ${r}: text is higher than Excel allows (409 pt). Widen the column" }
                        $row.RowHeight = [Math]::Min(409, [Math]::Max([double]$fit.min, $need))
                    }
                }
                $doc.Worksheets.Item(1).Activate()
            }
            $office.CalculateFull()
            foreach ($set in $job.set) {
                $sheet = $doc.Worksheets.Item([int]$set.sheet)
                foreach ($cell in $set.cells) { $sheet.Range($cell.at).Value2 = $cell.value }
                $office.CalculateFull()
                "VALUES " + (@(foreach ($at in $set.read) { [string]$sheet.Range($at).Value2 }) -join '|')
            }
            $pages = 0
            foreach ($sheet in $doc.Worksheets) { $pages += $sheet.PageSetup.Pages.Count }
            if (-not $job.check) { $doc.Saved = $false; $doc.Save() }
            if ($job.pdf) { $doc.ExportAsFixedFormat(0, $job.pdf) }
            $doc.Close($false)
        }
        $doc = $null
        "PAGES $pages"
    }
} finally {
    if ($null -ne $doc) { try { if ($App -eq 'word') { $doc.Close(0) } else { $doc.Close($false) } } catch { "Own file is still open: $_" } }
    if ($own -and -not $me.HasExited) {
        if ($books.Count -or $office.ProtectedViewWindows.Count -or $office.Visible) {
            if ($App -eq 'word') { $office.DisplayAlerts = -1 } else { $office.DisplayAlerts = $true }
            $office.Visible = $true
            "STATE shared $id"
        } elseif ($App -eq 'word') { $office.Quit([ref]0) } else { $office.Quit() }
    }
    foreach ($o in @($sheet, $row, $doc, $books, $office)) { if ($null -ne $o -and [Runtime.InteropServices.Marshal]::IsComObject($o)) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($o) } }
    [GC]::Collect(); [GC]::WaitForPendingFinalizers()
}
