
const SPECIALTY_CONFIG = {
  "dentistry.html": {
    specialty: "Стоматология",
    aliases: ["стоматология", "стоматолог"]
  },
  "therapist.html": {
    specialty: "Терапия",
    aliases: ["терапия", "терапевт"]
  },
  "neurologist.html": {
    specialty: "Неврология",
    aliases: ["неврология", "невропатолог", "невролог"]
  },
  "ophthalmologist.html": {
    specialty: "Офтальмология",
    aliases: ["офтальмология", "офтальмолог"]
  },
  "traumatologist.html": {
    specialty: "Травматология",
    aliases: ["травматология", "травматолог"]
  },
  "gynecologist.html": {
    specialty: "Гинекология",
    aliases: ["гинекология", "гинеколог"]
  },
  "urologist.html": {
    specialty: "Урология",
    aliases: ["урология", "уролог"]
  },
  "cardiologist.html": {
    specialty: "Кардиология",
    aliases: ["кардиология", "кардиолог"]
  }
};

const currentPage = location.pathname.split("/").pop();
const config = SPECIALTY_CONFIG[currentPage];

const clinicsBox = document.getElementById("clinics");
const searchInput = document.getElementById("search");
const emptyBox = document.getElementById("empty");

let allClinics = [];
let clinicsLoadError = false;

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function matchesSpecialty(clinic) {
  const values = Array.isArray(clinic.specialties)
    ? clinic.specialties
    : String(clinic.specialties || "").split(",");

  return values.some(value =>
    config.aliases.includes(String(value).trim().toLowerCase())
  );
}

function renderClinics() {
  if (!clinicsBox || !config || clinicsLoadError) return;

  const query = (searchInput?.value || "").trim().toLowerCase();

  const filtered = allClinics.filter(clinic =>
    matchesSpecialty(clinic) &&
    [clinic.name, clinic.address, clinic.phone]
      .join(" ")
      .toLowerCase()
      .includes(query)
  );

  clinicsBox.replaceChildren();

  for (const clinic of filtered) {
    const card = document.createElement("article");
    card.className = "card searchable";

    const detailsUrl =
      "../clinic.html?id=" + encodeURIComponent(clinic.id);

    const bookingUrl = "../booking.html?" +
      new URLSearchParams({
        specialty: config.specialty,
        clinicName: clinic.name
      });

    card.innerHTML = `
      <h3>${escapeHTML(clinic.name)}</h3>
      <div class="muted">
        📍 ${escapeHTML(clinic.address || "Мекенжай көрсетілмеген")}
        <br>
        🏥 ${clinic.type === "private"
          ? "Жекеменшік"
          : "Мемлекеттік"}
        <br>
        📞 ${escapeHTML(clinic.phone || "Телефон көрсетілмеген")}
      </div>
      <div class="actions">
        <a class="btn" href="${detailsUrl}">Толығырақ</a>
        <a class="btn primary" href="${bookingUrl}">Жазылу</a>
      </div>
    `;

    clinicsBox.appendChild(card);
  }

  filterDoctors();
}

function filterDoctors() {
  const query = (searchInput?.value || "").trim().toLowerCase();

  let visibleDoctors = 0;

  document.querySelectorAll("#doctors .searchable").forEach(card => {
    const visible = card.textContent.toLowerCase().includes(query);
    card.style.display = visible ? "" : "none";
    if (visible) visibleDoctors++;
  });

  if (emptyBox) {
    emptyBox.style.display =
      clinicsBox.querySelectorAll("article").length + visibleDoctors
        ? "none"
        : "block";
  }
}

async function loadSpecialtyClinics() {
  if (!config || !clinicsBox) return;

  clinicsBox.innerHTML =
    '<div class="card">Емханалар жүктелуде...</div>';

  try {
    const response = await fetch("/api/public/clinics", {
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error("HTTP " + response.status);
    }

    const data = await response.json();

    allClinics = Array.isArray(data.clinics)
      ? data.clinics
      : [];

    clinicsLoadError = false;
    renderClinics();

  } catch (error) {
    console.error("Емханаларды жүктеу қатесі:", error);
    clinicsLoadError = true;
    clinicsBox.innerHTML =
      '<div class="card">Емханаларды жүктеу мүмкін болмады.</div>';
  }
}

if (searchInput) {
  searchInput.addEventListener("input", () => {
    if (!clinicsLoadError) renderClinics();
    else filterDoctors();
  });
}

loadSpecialtyClinics();
