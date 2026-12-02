#Requires -Version 7
# Turns lost-in-the-session-sauce on in every Claude Code session (Desktop included):
# adds this mod's folder to CLAUDE_CODE_PLUGIN_DIRS in ~/.claude/settings.json,
# and sets CLAUDE_CODE_PLUGIN_DIR_WATCH=1 so a saved edit reloads the mod in
# open desktop sessions by itself.
# Safe to run twice. Backs settings.json up to settings.json.bak first.
param(
    [string]$SettingsPath = (Join-Path $HOME '.claude\settings.json')
)
$ErrorActionPreference = 'Stop'

$mod = $PSScriptRoot
if (-not (Test-Path (Join-Path $mod '.claude-plugin\plugin.json'))) {
    throw "No mod at $mod"
}

$settings = if (Test-Path $SettingsPath) {
    Get-Content $SettingsPath -Raw | ConvertFrom-Json
} else {
    [pscustomobject]@{}
}

if (-not $settings.env) {
    $settings | Add-Member -NotePropertyName env -NotePropertyValue ([pscustomobject]@{})
}

$dirs = @("$($settings.env.CLAUDE_CODE_PLUGIN_DIRS)" -split ';' | Where-Object { $_ })
$isListed = $dirs -contains $mod
$isWatched = "$($settings.env.CLAUDE_CODE_PLUGIN_DIR_WATCH)" -eq '1'
if ($isListed -and $isWatched) {
    Write-Host "Already on and watched: $mod"
    return
}
if (-not $isListed) {
    $dirs += $mod
    $settings.env | Add-Member -NotePropertyName CLAUDE_CODE_PLUGIN_DIRS -NotePropertyValue ($dirs -join ';') -Force
}
$settings.env | Add-Member -NotePropertyName CLAUDE_CODE_PLUGIN_DIR_WATCH -NotePropertyValue '1' -Force

if (Test-Path $SettingsPath) {
    Copy-Item $SettingsPath "$SettingsPath.bak" -Force
}
$settings | ConvertTo-Json -Depth 32 | Set-Content $SettingsPath -Encoding utf8NoBOM

Write-Host "On and watched: $mod"
Write-Host "Quit and reopen Claude Desktop so every session picks it up."
