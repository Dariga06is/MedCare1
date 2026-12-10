$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
$appPath = Join-Path $root 'react-app\src\App.jsx'
$htmlPath = Join-Path $root 'react-app\index.html'
$componentsDir = Join-Path $root 'react-app\src\components'
$layoutPath = Join-Path $root 'react-app\src\layout.css'
$footerPath = Join-Path $componentsDir 'Footer.jsx'

foreach ($path in @($appPath, $htmlPath)) {
    if (-not (Test-Path -LiteralPath $path)) {
        throw "Файл табылмады: $path. PowerShell-ді MedCare негізгі папкасында ашыңыз."
    }
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
Copy-Item -LiteralPath $appPath -Destination "$appPath.backup-lab4-$stamp"
Copy-Item -LiteralPath $htmlPath -Destination "$htmlPath.backup-lab4-$stamp"
if (Test-Path -LiteralPath $layoutPath) {
    Copy-Item -LiteralPath $layoutPath -Destination "$layoutPath.backup-lab4-$stamp"
}

New-Item -ItemType Directory -Force -Path $componentsDir | Out-Null

$css = @'
/* MEDCARE Lab 4: box model, Flexbox, Grid, mobile-first */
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

/* Mobile-first: экран телефона */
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
.appointment-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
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

/* Планшет */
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

/* Үлкен экран */
@media (min-width: 1024px) {
  .app-layout { grid-template-columns: 252px minmax(0, 1fr); }
  .sidebar { padding: 27px 15px; }
  .page-content { padding: 32px 38px; }
  .stats { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .content-grid { grid-template-columns: minmax(0, 1.6fr) minmax(280px, 1fr); gap: 20px; }
  .site-footer { padding: 20px 38px; }
}

/* Өте тар телефон */
@media (max-width: 420px) {
  .navigation { grid-template-columns: minmax(0, 1fr); }
  .welcome { padding: 18px; }
  .welcome h1 { font-size: 20px; }
  .panel { padding: 14px; }
  .top-actions { gap: 8px; }
}
'@
[System.IO.File]::WriteAllText($layoutPath, $css, [System.Text.UTF8Encoding]::new($false))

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
    [System.IO.File]::WriteAllText($footerPath, $footer, [System.Text.UTF8Encoding]::new($false))
}

$appText = [System.IO.File]::ReadAllText($appPath, [System.Text.Encoding]::UTF8)
if ($appText -notmatch 'from ["'']\./components/Footer\.jsx["'']') {
    if ($appText.Contains('import "./doctor.css";')) {
        $appText = $appText.Replace('import "./doctor.css";', 'import "./doctor.css";' + "`r`n" + 'import "./layout.css";' + "`r`n" + 'import Footer from "./components/Footer.jsx";')
    } elseif ($appText.Contains('import ''./doctor.css'';')) {
        $appText = $appText.Replace('import ''./doctor.css'';', 'import ''./doctor.css'';' + "`r`n" + 'import ''./layout.css'';' + "`r`n" + 'import Footer from ''./components/Footer.jsx'';')
    } else {
        throw 'App.jsx ішінде doctor.css импорты табылмады. Өзгеріс тоқтатылды.'
    }
}
if ($appText -notmatch '<Footer\s*/>') {
    $anchor = '(?s)(</Routes>\s*</div>)(\s*</main>)'
    $regex = [regex]::new($anchor)
    if (-not $regex.IsMatch($appText)) {
        throw 'App.jsx ішінен Routes аяқталатын орынды таппадым. Автоматты Footer қоспадым.'
    }
    $appText = $regex.Replace($appText, [System.Text.RegularExpressions.MatchEvaluator]{ param($m) $m.Groups[1].Value + "`r`n          <Footer />" + $m.Groups[2].Value }, 1)
}
[System.IO.File]::WriteAllText($appPath, $appText, [System.Text.UTF8Encoding]::new($false))

$html = [System.IO.File]::ReadAllText($htmlPath, [System.Text.Encoding]::UTF8)
$html = [regex]::Replace($html, '<html\s+lang="[^"]*"', '<html lang="kk"', 1)
$html = [regex]::Replace($html, '<title>.*?</title>', '<title>MEDCARE — Дәрігер кабинеті</title>', 1)
[System.IO.File]::WriteAllText($htmlPath, $html, [System.Text.UTF8Encoding]::new($false))

Write-Host ''
Write-Host 'ДАЙЫН: MEDCARE Lab 4 бастапқы құрылымы орнатылды.' -ForegroundColor Green
Write-Host 'Қосылды: layout.css, Footer.jsx, App.jsx ішіне Footer және CSS импорты.'
Write-Host 'Жаңартылды: index.html (lang=kk, title).'
Write-Host "Сақтық көшірмелер: *.backup-lab4-$stamp"
Write-Host 'Енді react-app терминалында npm run dev іске қосып, 375 / 768 / 1280 px өлшемдерін тексеріңіз.'
