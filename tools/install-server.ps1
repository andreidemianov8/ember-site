<#
.SYNOPSIS
    One-time (and re-runnable) server setup for emberconnections.com.

.DESCRIPTION
    Installs, on the web server:
      - the signup service (deploy/signups/) as the systemd unit ember-signups,
        which adds every early-access signup to /var/lib/ember-signups/signups.csv
      - the nginx site (deploy/nginx.conf + deploy/ember-headers.conf)
    nginx is reloaded only if `nginx -t` passes, so the other sites on the
    server keep running even if something here is wrong. Safe to run again
    after changing any of those files. Then run .\tools\deploy.ps1 for the pages.
#>
param(
    [string]$Server = "217.160.240.67",
    [string]$RemoteUser = "root"
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$target = "$RemoteUser@$Server"

function Remote([string]$cmd) {
    ssh $target $cmd
    if ($LASTEXITCODE -ne 0) { throw "remote command failed: $cmd" }
}
function Upload([string]$from, [string]$to) {
    scp (Join-Path $root $from) "${target}:$to"
    if ($LASTEXITCODE -ne 0) { throw "upload failed: $from" }
}

Remote "mkdir -p /opt/ember-signups /app/ember /etc/nginx/snippets"

# the signup service
Upload "deploy/signups/ember_signups.py" "/opt/ember-signups/ember_signups.py"
Upload "deploy/signups/ember-signups.service" "/etc/systemd/system/ember-signups.service"
Remote ("chmod 755 /opt/ember-signups && chmod 644 /opt/ember-signups/ember_signups.py && " +
        "systemctl daemon-reload && systemctl enable ember-signups && systemctl restart ember-signups && " +
        "sleep 1 && systemctl is-active ember-signups")

# the security headers. certbot never edits this file, so it's always updated;
# if nginx rejects the new one, the previous one is put back
$snippet = "/etc/nginx/snippets/ember-headers.conf"
Remote "test -f $snippet && cp $snippet $snippet.prev || true"
Upload "deploy/ember-headers.conf" $snippet

# the nginx site. Once certbot has added HTTPS to the server's copy, uploading
# ours would drop those lines, so then it's left alone: edit it on the server
ssh $target "grep -q 'managed by Certbot' /etc/nginx/sites-available/ember 2>/dev/null"
if ($LASTEXITCODE -eq 0) {
    Write-Warning "The server's nginx site already has HTTPS from certbot; not replacing it. Edit /etc/nginx/sites-available/ember there if needed."
    Remote "if nginx -t; then systemctl reload nginx && echo 'nginx reloaded'; else test -f $snippet.prev && mv $snippet.prev $snippet; echo 'nginx -t failed: headers restored, nothing reloaded'; exit 1; fi"
    return
}
Upload "deploy/nginx.conf" "/etc/nginx/sites-available/ember"
Remote "ln -sf /etc/nginx/sites-available/ember /etc/nginx/sites-enabled/ember && nginx -t && systemctl reload nginx && echo 'nginx reloaded'"

Write-Host "Done. Next: .\tools\deploy.ps1, then (once DNS points here) HTTPS:"
Write-Host "  ssh $target `"certbot --nginx -d emberconnections.com -d www.emberconnections.com`""
