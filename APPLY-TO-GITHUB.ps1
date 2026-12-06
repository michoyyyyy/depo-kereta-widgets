$ErrorActionPreference = "Stop"

# This script must be run from the extracted Depo-Kereta-OneApp-v0.4.0 folder.
$Source = (Resolve-Path $PSScriptRoot).Path
$Required = @(
    ".github\workflows\build-one-app.yml",
    "website\index.html",
    "website\api\widget.js",
    "widget-apps\android\app\build.gradle.kts",
    "widget-apps\ios\project.yml"
)

foreach ($RelativePath in $Required) {
    if (!(Test-Path (Join-Path $Source $RelativePath))) {
        throw "Source paket tidak lengkap: $RelativePath"
    }
}

$DefaultRepo = Join-Path $env:USERPROFILE "OneDrive\Documents\depo-kereta-widgets"
if (!(Test-Path (Join-Path $DefaultRepo ".git"))) {
    $DefaultRepo = Join-Path $env:USERPROFILE "Documents\depo-kereta-widgets"
}

$Repo = $DefaultRepo
if (!(Test-Path (Join-Path $Repo ".git"))) {
    Add-Type -AssemblyName System.Windows.Forms
    $Dialog = New-Object System.Windows.Forms.FolderBrowserDialog
    $Dialog.Description = "Pilih folder repository GitHub depo-kereta-widgets hasil git clone"
    $Dialog.ShowNewFolderButton = $false
    if ($Dialog.ShowDialog() -ne "OK") {
        throw "Folder repository belum dipilih."
    }
    $Repo = $Dialog.SelectedPath
}

$Repo = (Resolve-Path $Repo).Path
if (!(Test-Path (Join-Path $Repo ".git"))) {
    throw "Folder yang dipilih bukan repository Git (folder .git tidak ditemukan)."
}
if ($Repo -eq $Source) {
    throw "Folder source tidak boleh sama dengan folder repository. Ekstrak ZIP di folder terpisah."
}

Write-Host "SOURCE : $Source" -ForegroundColor Cyan
Write-Host "REPO   : $Repo" -ForegroundColor Cyan
Write-Host ""
Write-Host "PERHATIAN: /MIR akan menyamakan seluruh file repository dengan paket ini." -ForegroundColor Yellow
Write-Host "Folder .git dan pengaturan GitHub Secrets/Variables tidak dihapus." -ForegroundColor Yellow
$Confirm = Read-Host "Ketik GANTI untuk melanjutkan"
if ($Confirm -cne "GANTI") {
    throw "Dibatalkan oleh pengguna."
}

robocopy $Source $Repo /MIR /XD (Join-Path $Repo ".git") /R:2 /W:2
if ($LASTEXITCODE -ge 8) {
    throw "Robocopy gagal dengan kode $LASTEXITCODE."
}

Set-Location $Repo
git add -A
if ($LASTEXITCODE -ne 0) {
    throw "git add gagal."
}

git diff --cached --quiet
$HasChanges = ($LASTEXITCODE -eq 1)
if ($LASTEXITCODE -gt 1) {
    throw "Gagal memeriksa perubahan Git."
}

if ($HasChanges) {
    git commit -m "Unify Depo Kereta portal and native widgets v0.4.0"
    if ($LASTEXITCODE -ne 0) {
        throw "git commit gagal. Periksa identitas Git atau perubahan yang belum terselesaikan."
    }
} else {
    Write-Host "Tidak ada perubahan source baru untuk dikirim." -ForegroundColor Yellow
}

$Branch = (git branch --show-current).Trim()
if (!$Branch) {
    throw "Branch Git saat ini tidak ditemukan."
}
git push origin $Branch
if ($LASTEXITCODE -ne 0) {
    throw "git push gagal. Periksa koneksi, hak akses, atau apakah repository perlu pull terlebih dahulu."
}

Write-Host ""
Write-Host "BERHASIL: source Depo Kereta One App v0.4.0 sudah dikirim ke GitHub." -ForegroundColor Green
Write-Host "Berikutnya: GitHub -> Actions -> Build Depo Kereta One App -> Run workflow." -ForegroundColor Green
