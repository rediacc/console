# unit suite (agent/plans/PLAN-windows-lane.md D8 revised, WL7): the CLI's Windows unit tier on the VM itself.
# The driver stages `git ls-files` as params.repoZip; this suite extracts it to params.repoDir, runs `npm.cmd ci`
# at the repository root, then `npx.cmd vitest run --config vitest.windows.config.ts` in packages/cli. Each
# native call writes its output to files (no pipes, no stdin), and its exit code comes from $LASTEXITCODE.
# The vitest step also needs a "Test Files" summary line with no "failed" count, so a run that executed no
# test file cannot pass on its exit code alone.

. (Join-Path $PSScriptRoot 'common.ps1')
$p = Initialize-RdcSuite 'unit'

$repo = $p.repoDir
$sw = [Diagnostics.Stopwatch]::StartNew()
$extractRc = 0
$extractDetail = "$($p.repoZip) to $repo"
try {
    if (Test-Path $repo) { Remove-Item -Recurse -Force $repo }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($p.repoZip, $repo)
} catch {
    $extractRc = 1
    $extractDetail = "$extractDetail failed: $($_.Exception.Message)"
}
$sw.Stop()
Write-RdcStep -Id 'extract' -Rc $extractRc -Expect 0 -Ms ([int]$sw.ElapsedMilliseconds) -Detail $extractDetail

if ($extractRc -eq 0) {
    $ci = Invoke-RdcNative -Name 'npm-ci' -Line "cd /d $repo&& npm.cmd ci --no-audit --no-fund > $($script:RdcWork)\npm-ci.out 2> $($script:RdcWork)\npm-ci.err"
    Write-RdcStep -Id 'npm-ci' -Rc $ci.Rc -Expect 0 -Ms $ci.Ms -Detail ('npm.cmd ci: ' + $ci.Err.Trim() + ' | ' + $ci.Out.Trim())

    $vt = Invoke-RdcNative -Name 'vitest' -Line "cd /d $repo\packages\cli&& npx.cmd vitest run --config vitest.windows.config.ts > $($script:RdcWork)\vitest.out 2> $($script:RdcWork)\vitest.err"
    $summary = [regex]::Match(($vt.Out + "`n" + $vt.Err), 'Test Files\s+([^\r\n]*)').Groups[1].Value
    $ran = ($summary -match 'passed') -and -not ($summary -match 'failed')
    Write-RdcStep -Id 'vitest' -Rc $vt.Rc -Expect 0 -Ms $vt.Ms -Match $ran -Detail ("Test Files $summary | " + $vt.Err.Trim())
}

Complete-RdcSuite
