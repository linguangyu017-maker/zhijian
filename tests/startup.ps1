param([Parameter(Mandatory)][string]$Exe, [int]$Runs = 3)
$ErrorActionPreference = 'Stop'
$binary = (Resolve-Path -LiteralPath $Exe).Path
$profileDir = Join-Path $PSScriptRoot '..\build\startup-test'
$profileDir = [IO.Path]::GetFullPath($profileDir)
$samples = foreach ($i in 1..$Runs) {
  $before = @(Get-Process -Name zhijian -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
  $watch = [Diagnostics.Stopwatch]::StartNew()
  $root = Start-Process -FilePath $binary -WindowStyle Hidden -PassThru -ArgumentList "--user-data-dir=`"$profileDir`""
  $window = $null
  while (!$window -and $watch.Elapsed.TotalSeconds -lt 60) {
    $window = Get-Process -Name zhijian -ErrorAction SilentlyContinue |
      Where-Object { $_.Id -notin $before -and $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -eq '纸间' } |
      Select-Object -First 1
    if (!$window) { Start-Sleep -Milliseconds 15 }
  }
  $ms = $watch.ElapsedMilliseconds
  if (!$window) { throw 'Test window not found' }
  $info = Get-CimInstance -ClassName Win32_Process -Filter "ProcessId = $($window.Id)"
  if (!$info.CommandLine.Contains($profileDir)) { throw 'Not the test profile' }
  Start-Sleep -Milliseconds 1300
  if (!$window.CloseMainWindow() -or !$root.WaitForExit(20000)) { throw 'Test window did not close' }
  $ms
}
Write-Output "$binary -> window (ms): $samples"
