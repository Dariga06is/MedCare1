
const Database = require("better-sqlite3");

const db = new Database("./database/medcare.db");

try {
  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS clinic_specialties (
        clinic_id INTEGER NOT NULL,
        specialty TEXT NOT NULL,
        PRIMARY KEY (clinic_id, specialty),
        FOREIGN KEY (clinic_id)
          REFERENCES clinics(id) ON DELETE CASCADE
      );
    `);

    const columns = db.prepare(
      "PRAGMA table_info(clinics)"
    ).all().map(column => column.name);

    if (!columns.includes("latitude")) {
      db.exec("ALTER TABLE clinics ADD COLUMN latitude REAL");
    }

    if (!columns.includes("longitude")) {
      db.exec("ALTER TABLE clinics ADD COLUMN longitude REAL");
    }
  })();

  console.log("✅ clinic_specialties кестесі дайын");
  console.log("✅ latitude және longitude бағандары дайын");

  const clinics = db.prepare(
    "SELECT COUNT(*) AS total FROM clinics"
  ).get();

  console.log("🏥 Емханалар саны:", clinics.total);

} catch (error) {
  console.error("❌ Қате:", error.message);
  process.exitCode = 1;
} finally {
  db.close();
}
