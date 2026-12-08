<#
.SYNOPSIS
    Ship the website to the web server.

.DESCRIPTION
    Packs only the public files (pages, css, js, the assets the pages load),
    copies them over SSH and swaps them in, keeping the previous release for a
    one-command rollback. Needs ssh/scp/tar, which Windows 10+ ships with.
    First-time server setup (nginx, HTTPS) is in README.md, "Deploy".

.EXAMPLE
    .\tools\deploy.ps1                  # deploy
    .\tools\deploy.ps1 -PackageOnly     # just build ember-site.tgz, upload nothing
    .\tools\deploy.ps1 -Rollback        # put the previous release back
#>
param(
    [string]$Server = "217.160.240.67",
    [string]$RemoteUser = "root",
    [string]$RemotePath = "/app/ember",
    [switch]$PackageOnly,
    [switch]$Rollback
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$target = "$RemoteUser@$Server"

function Remote([string]$cmd) {
    ssh $target $cmd
    if ($LASTEXITCODE -ne 0) { throw "remote command failed: $cmd" }
}

if ($Rollback) {
    Remote "cd $RemotePath && test -d www.prev && mv www www.bad && mv www.prev www && mv www.bad www.prev && echo 'rolled back'"
    return
}

# --- 1. checks -------------------------------------------------------------
$public = "index.html", "privacy.html", "terms.html", "legal.html", "website.html", "delete-account.html", "delete-data.html", "reset-password.html", "css", "js", "assets"
foreach ($p in $public) {
    if (-not (Test-Path (Join-Path $root $p))) { throw "missing $p" }
}
$index = Get-Content (Join-Path $root "index.html") -Raw
if ($index -match "YOUR-DOMAIN") {
    Write-Warning "index.html still has YOUR-DOMAIN: link previews will have no image until canonical/og tags are filled in."
}
if ($index -match 'action="#access"') {
    Write-Host "Note: no signup endpoint yet, so the live site shows 'not open yet' instead of the form."
}

# --- 2. pack -----------------------------------------------------------------
# left out: the full-size PNG screenshots (the page loads the WebP versions)
# and the two unused images; promo/, tools/, docs and git never ship
$pkg = Join-Path $root "ember-site.tgz"
Push-Location $root
try {
    & "$env:SystemRoot\System32\tar.exe" -czf $pkg `
        --exclude "assets/app/*.png" --exclude "assets/heart.png" --exclude "assets/sky.jpg" `
        @public
    if ($LASTEXITCODE -ne 0) { throw "tar failed" }
} finally { Pop-Location }
"{0} ({1:N1} MB)" -f $pkg, ((Get-Item $pkg).Length / 1MB) | Write-Host
if ($PackageOnly) { return }

# --- 3. upload and swap ------------------------------------------------------
# the live site is $RemotePath/www (nginx's root); the one before stays in
# www.prev. nginx resolves the path on every request, so renaming switches
# releases instantly
Remote "mkdir -p $RemotePath"
scp $pkg "${target}:$RemotePath/ember-site.tgz"
if ($LASTEXITCODE -ne 0) { throw "upload failed" }
Remote ("cd $RemotePath && rm -rf www.new && mkdir www.new && tar -xzf ember-site.tgz -C www.new && " +
        "chmod -R a+rX www.new && rm -rf www.prev && (test -d www && mv www www.prev || true) && " +
        "mv www.new www && rm ember-site.tgz && echo 'deployed'")
Remove-Item $pkg
