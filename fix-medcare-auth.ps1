$ErrorActionPreference = 'Stop'

if (-not (Test-Path '.\server.js') -or -not (Test-Path '.\routes\patient-appointments.js')) {
    Write-Host 'Қате: PowerShell-ді MedCare жобасының негізгі папкасында іске қосыңыз.' -ForegroundColor Red
    Write-Host 'Мысалы: C:\Users\darig\Desktop\MedCare'
    exit 1
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$filesToBackup = @('.\landing-app\src\App.jsx', '.\routes\patient-appointments.js', '.\booking.html', '.\landing-app\public\booking.html')
foreach ($file in $filesToBackup) {
    if (Test-Path $file) {
        Copy-Item -LiteralPath $file -Destination "$file.backup-$stamp" -Force
    }
}

# 1. Login/register UI stays the existing React UI. Share the patient token with localhost:3000
# through a host-scoped cookie because localStorage is isolated by port.
$appPath = '.\landing-app\src\App.jsx'
if (Test-Path $appPath) {
    $appText = [System.IO.File]::ReadAllText((Resolve-Path $appPath), [System.Text.Encoding]::UTF8)
    if ($appText -match 'localStorage\.setItem\("medcare_patient_token",\s*token\);' -and
        $appText -notmatch 'document\.cookie\s*=.*medcare_patient_token') {
        $cookieLine = '        document.cookie = "medcare_patient_token=" + encodeURIComponent(token) + "; Path=/; SameSite=Lax";'
        $cookieRegex = [regex]::new('(localStorage\.setItem\("medcare_patient_token",\s*token\);)')
        $appText = $cookieRegex.Replace(
            $appText,
            [System.Text.RegularExpressions.MatchEvaluator]{ param($m) $m.Value + "`r`n" + $cookieLine },
            1
        )
        [System.IO.File]::WriteAllText((Resolve-Path $appPath), $appText, [System.Text.UTF8Encoding]::new($false))
        Write-Host 'OK: App.jsx токенді cookie арқылы да сақтайды.'
    } else {
        Write-Host 'Ескерту: App.jsx ішіндегі токен жолы басқа болуы мүмкін; автоматты өзгеріс енгізілмеді.' -ForegroundColor Yellow
    }
}

# 2. Make appointment API consistently trust the signed token, not a user-supplied patientId.
$routePath = '.\routes\patient-appointments.js'
$routeText = [System.IO.File]::ReadAllText((Resolve-Path $routePath), [System.Text.Encoding]::UTF8)
if ($routeText -notmatch 'import\s+jwt\s+from\s+["'']jsonwebtoken["''];') {
    $routeText = 'import jwt from "jsonwebtoken";' + "`r`n" + $routeText
}

$postStart = $routeText.IndexOf('router.post("/appointments"')
$postEnd = if ($postStart -ge 0) { $routeText.IndexOf('router.get("/appointments"', $postStart) } else { -1 }
if ($postStart -ge 0 -and $postEnd -gt $postStart) {
    $newPostRoute = @'
router.post("/appointments", (req, res) => {
    const {
        doctorId,
        appointmentDate,
        appointmentTime,
        date,
        time,
        fullName,
        phone,
        email,
        comment
    } = req.body || {};

    const doctor = Number(doctorId);
    const bookedDate = String(appointmentDate || date || "").trim();
    const bookedTime = String(appointmentTime || time || "").trim();

    if (!Number.isInteger(doctor) || doctor <= 0 || !bookedDate || !bookedTime) {
        return res.status(400).json({
            success: false,
            message: "Дәрігерді, күнді және уақытты таңдаңыз"
        });
    }

    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Пациент аккаунтына қайта кіріңіз."
        });
    }

    let auth;
    try {
        auth = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Сессия аяқталған немесе жарамсыз. Қайта кіріңіз."
        });
    }

    const patient = Number(auth.patientId);
    if (auth.role !== "patient" || !Number.isInteger(patient) || patient <= 0) {
        return res.status(403).json({
            success: false,
            message: "Қабылдауға тек пациент аккаунтымен жазылуға болады."
        });
    }

    try {
        const doctorExists = db.prepare(
            "SELECT id FROM doctors WHERE id = ?"
        ).get(doctor);
        if (!doctorExists) {
            return res.status(404).json({ success: false, message: "Дәрігер табылмады." });
        }

        const patientExists = db.prepare(
            "SELECT id FROM patients WHERE id = ?"
        ).get(patient);
        if (!patientExists) {
            return res.status(404).json({ success: false, message: "Пациент табылмады. Қайта кіріңіз." });
        }

        const result = db.prepare(`
            INSERT INTO appointments (
                patient_id, doctor_id, appointment_date, appointment_time, status
            ) VALUES (?, ?, ?, ?, 'pending')
        `).run(patient, doctor, bookedDate, bookedTime);

        return res.status(201).json({
            success: true,
            message: "Қабылдауға жазылу сәтті орындалды!",
            appointment: {
                id: Number(result.lastInsertRowid),
                patientId: patient,
                doctorId: doctor,
                appointmentDate: bookedDate,
                appointmentTime: bookedTime,
                fullName: fullName || "",
                phone: phone || "",
                email: email || "",
                comment: comment || "",
                status: "pending"
            }
        });
    } catch (error) {
        console.error("Appointment creation error:", error);
        return res.status(500).json({
            success: false,
            message: "Қабылдауды сақтау мүмкін болмады. Сервер журналын тексеріңіз."
        });
    }
});

'@
    $routeText = $routeText.Substring(0, $postStart) + $newPostRoute + $routeText.Substring($postEnd)
    [System.IO.File]::WriteAllText((Resolve-Path $routePath), $routeText, [System.Text.UTF8Encoding]::new($false))
    Write-Host 'OK: patient-appointments.js токенді тексеріп, patientId-ді токеннен алады.'
} else {
    Write-Host 'Ескерту: POST /appointments пен GET /appointments шекарасы анықталмады; маршрут автоматты ауыстырылмады.' -ForegroundColor Yellow
}

# 3. Patch both root booking.html and the Vite public copy (if present).
$bookingFiles = @('.\booking.html', '.\landing-app\public\booking.html')
$helper = @'
function getPatientAuthToken() {
    const fromStorage = ["patientToken", "medcare_patient_token", "token"]
        .map((key) => localStorage.getItem(key))
        .find(Boolean);
    if (fromStorage) return fromStorage;
    const match = document.cookie.match(/(?:^|;\s*)medcare_patient_token=([^;]*)/);
    if (!match) return "";
    try { return decodeURIComponent(match[1]); } catch { return match[1]; }
}
'@

foreach ($bookingPath in $bookingFiles) {
    if (-not (Test-Path $bookingPath)) { continue }
    $bookingText = [System.IO.File]::ReadAllText((Resolve-Path $bookingPath), [System.Text.Encoding]::UTF8)

    if ($bookingText -notmatch 'function\s+getPatientAuthToken\s*\(') {
        $scriptTag = [regex]::Match($bookingText, '<script(?:\s[^>]*)?>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
        if ($scriptTag.Success -and $scriptTag.Value -notmatch '\bsrc\s*=') {
            $bookingText = $bookingText.Insert($scriptTag.Index + $scriptTag.Length, "`r`n$helper`r`n")
        }
    }

    $tokenChainPattern = 'localStorage\.getItem\("patientToken"\)\s*\|\|\s*(?:localStorage\.getItem\("medcare_patient_token"\)\s*\|\|\s*)?localStorage\.getItem\("token"\)'
    $bookingText = [regex]::Replace($bookingText, $tokenChainPattern, 'getPatientAuthToken()')

    # Support the older form of booking.html present in the uploaded archive.
    $legacyFetchPattern = '(?s)const response = await fetch\("http://localhost:3000/api/appointments",\s*\{\s*method:\s*"POST",\s*headers:\s*\{\s*"Content-Type":\s*"application/json"\s*\},\s*body:\s*JSON\.stringify\(\{\s*doctorId,\s*date,\s*time:\s*selectedTime,\s*fullName,\s*phone,\s*email,\s*comment\s*\}\)\s*\}\);'
    $newLegacyFetch = @'
const authToken = getPatientAuthToken();
            if (!authToken) {
                throw new Error("Пациент аккаунтына кіріңіз.");
            }

            const response = await fetch("http://localhost:3000/api/appointments", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${authToken}`
                },
                body: JSON.stringify({
                    doctorId,
                    appointmentDate: date,
                    appointmentTime: selectedTime,
                    fullName,
                    phone,
                    email,
                    comment
                })
            });
'@
    $legacyRegex = [regex]::new($legacyFetchPattern)
    if ($legacyRegex.IsMatch($bookingText)) {
        $bookingText = $legacyRegex.Replace(
            $bookingText,
            [System.Text.RegularExpressions.MatchEvaluator]{ param($m) $newLegacyFetch.TrimEnd() },
            1
        )
    }

    # Direct navigation should return to the existing React login/register screen, not create a second login.
    $bookingText = $bookingText.Replace('window.location.href = "login.html";', 'window.location.href = "http://localhost:5173/";')

    [System.IO.File]::WriteAllText((Resolve-Path $bookingPath), $bookingText, [System.Text.UTF8Encoding]::new($false))
    Write-Host "OK: $bookingPath жаңартылды."
}

Write-Host "`nДайын. Бастапқы файлдардың backup-$stamp көшірмелері жасалды." -ForegroundColor Green
Write-Host 'Серверді тоқтатып, қайта қосыңыз (Ctrl+C, кейін npm start немесе node server.js).'
Write-Host 'Тіркелу/кіру үшін бұрынғы landing-app бетіңізді қолданыңыз; жаңа login беті қажет емес.'
