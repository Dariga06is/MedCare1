$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
$appPath = Join-Path $root 'react-app\src\App.jsx'
$htmlPath = Join-Path $root 'react-app\index.html'
$componentsDir = Join-Path $root 'react-app\src\components'
$layoutPath = Join-Path $root 'react-app\src\layout.css'
$footerPath = Join-Path $componentsDir 'Footer.jsx'

foreach ($path in @($appPath, $htmlPath)) {
    if (-not (Test-Path -LiteralPath $path)) {
        throw "Required file not found: $path. Run this script from the MedCare project root."
    }
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
foreach ($path in @($appPath, $htmlPath, $layoutPath, $footerPath)) {
    if (Test-Path -LiteralPath $path) {
        Copy-Item -LiteralPath $path -Destination ($path + '.backup-lab4-' + $stamp) -Force
    }
}

New-Item -ItemType Directory -Force -Path $componentsDir | Out-Null

$css = @'
/* MEDCARE Lab 4: box model, Flexbox, Grid and mobile-first layout */
*,
*::before,
*::after {
  box-sizing: border-box;
}

html { scroll-behavior: smooth; }
body {
  margin: 0;
  min-width: 320px;
  font-family: Inter, Arial, sans-serif;
  background: #f5f9fc;
  color: #193b50;
}

img { max-width: 100%; display: block; }
button, input, select, textarea { font: inherit; }

/* Phone first */
.app-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-height: 100vh;
}

.sidebar {
  position: static;
  width: auto;
  min-width: 0;
  min-height: 0;
  height: auto;
  padding: 14px;
  border-right: 0;
  border-bottom: 1px solid #e2edf2;
}

.brand { padding: 0 8px 12px; }
.brand > div:last-child { display: block; }
.side-label { margin-bottom: 10px; }
.navigation {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.nav-link {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  min-width: 0;
  padding: 10px;
  font-size: 12px;
}
.nav-link svg { flex: 0 0 auto; }
.sidebar-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
  padding-top: 10px;
}
.doctor-mini { display: flex; }
.logout { display: flex; font-size: 12px; padding: 10px; }

.main { min-width: 0; width: 100%; }
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  min-height: 65px;
  height: auto;
  padding: 12px 16px;
}
.top-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
.page-content {
  width: 100%;
  max-width: 1500px;
  margin: 0 auto;
  padding: 16px;
}
.welcome {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
  padding: 22px;
}
.stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 14px;
}
.stat-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 18px;
}
.stat-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.content-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}
.panel { min-width: 0; padding: 18px; }
.panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}
.appointment-row { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.patient-info { flex: 1 1 160px; min-width: 0; }
.table-wrap { width: 100%; overflow-x: auto; }
.search-input { width: 100%; max-width: 100%; }
.site-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 18px 16px;
  border-top: 1px solid #e2edf2;
  color: #718b99;
  font-size: 12px;
}
.site-footer address { font-style: normal; }
.site-footer a { color: #087eab; text-decoration: none; }
.site-footer a:hover { text-decoration: underline; }

/* Tablet */
@media (min-width: 768px) {
  .app-layout { grid-template-columns: 220px minmax(0, 1fr); }
  .sidebar {
    position: sticky;
    top: 0;
    width: auto;
    min-width: 0;
    height: 100vh;
    min-height: 100vh;
    padding: 22px 12px;
    border-right: 1px solid #e2edf2;
    border-bottom: 0;
  }
  .navigation { display: grid; grid-template-columns: minmax(0, 1fr); }
  .sidebar-bottom { display: block; margin-top: auto; padding-top: 18px; }
  .logout { padding: 14px 10px; }
  .topbar { padding: 0 24px; min-height: 70px; }
  .page-content { padding: 24px; }
  .welcome { padding: 28px; }
  .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .content-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .site-footer { padding: 20px 24px; }
}

/* Desktop */
@media (min-width: 1024px) {
  .app-layout { grid-template-columns: 252px minmax(0, 1fr); }
  .sidebar { padding: 27px 15px; }
  .page-content { padding: 32px 38px; }
  .stats { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .content-grid { grid-template-columns: minmax(0, 1.6fr) minmax(280px, 1fr); gap: 20px; }
  .site-footer { padding: 20px 38px; }
}

@media (max-width: 420px) {
  .navigation { grid-template-columns: minmax(0, 1fr); }
  .welcome { padding: 18px; }
  .welcome h1 { font-size: 20px; }
  .panel { padding: 14px; }
  .top-actions { gap: 8px; }
}
'@
[System.IO.File]::WriteAllText($layoutPath, $css, [System.Text.UTF8Encoding]::new($true))

$footer = @'
function Footer() {
  return (
    <footer className="site-footer">
      <address>MEDCARE · Медициналық қызмет платформасы</address>
      <a href="http://localhost:3000/support.html">Қолдау қызметі</a>
      <small>© 2026 MEDCARE. Барлық құқықтар қорғалған.</small>
    </footer>
  );
}

export default Footer;
'@
if (-not (Test-Path -LiteralPath $footerPath)) {
    [System.IO.File]::WriteAllText($footerPath, $footer, [System.Text.UTF8Encoding]::new($true))
}

$appText = [System.IO.File]::ReadAllText($appPath, [System.Text.Encoding]::UTF8)
$layoutImport = 'import "./layout.css";'
$footerImport = 'import Footer from "./components/Footer.jsx";'
$doctorCssImport = 'import "./doctor.css";'

if (-not $appText.Contains($layoutImport)) {
    if ($appText.Contains($doctorCssImport)) {
        $appText = $appText.Replace($doctorCssImport, $doctorCssImport + "`r`n" + $layoutImport)
    } else {
        throw 'Could not find import "./doctor.css"; App.jsx was not updated.'
    }
}
if (-not $appText.Contains($footerImport)) {
    $appText = $appText.Replace($layoutImport, $layoutImport + "`r`n" + $footerImport)
}

if (-not $appText.Contains('<Footer />')) {
    $footerAnchor = [regex]::new('(?s)(</Routes>\s*</div>)(\s*</main>)')
    if (-not $footerAnchor.IsMatch($appText)) {
        throw 'Could not find the closing Routes/page-content/main markup; Footer was not inserted.'
    }
    $appText = $footerAnchor.Replace(
        $appText,
        [System.Text.RegularExpressions.MatchEvaluator]{
            param($match)
            $match.Groups[1].Value + "`r`n          <Footer />" + $match.Groups[2].Value
        },
        1
    )
}
[System.IO.File]::WriteAllText($appPath, $appText, [System.Text.UTF8Encoding]::new($true))

$html = [System.IO.File]::ReadAllText($htmlPath, [System.Text.Encoding]::UTF8)
$htmlTag = [regex]::new('<html\s+lang="[^"]*"')
if ($htmlTag.IsMatch($html)) {
    $html = $htmlTag.Replace($html, '<html lang="kk"', 1)
} elseif ($html -match '<html') {
    $html = [regex]::Replace($html, '<html', '<html lang="kk"', 1)
} else {
    throw 'Could not find the html tag in react-app/index.html.'
}
$titleTag = [regex]::new('<title>.*?</title>', [System.Text.RegularExpressions.RegexOptions]::Singleline)
if ($titleTag.IsMatch($html)) {
    $html = $titleTag.Replace($html, '<title>MEDCARE — Дәрігер кабинеті</title>', 1)
}
[System.IO.File]::WriteAllText($htmlPath, $html, [System.Text.UTF8Encoding]::new($true))

Write-Host ''
Write-Host 'DONE: MEDCARE Lab 4 starter layout has been added.' -ForegroundColor Green
Write-Host 'Created: react-app/src/layout.css and react-app/src/components/Footer.jsx'
Write-Host 'Updated: App.jsx imports/Footer and index.html language/title'
Write-Host "Backups were created with suffix .backup-lab4-$stamp"
Write-Host 'Next: in react-app run npm run dev and check widths 375, 768, and 1280 px.'
