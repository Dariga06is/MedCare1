import db from "./database/db.js";
import { pool } from "./database/postgres.js";
import { syncClinicToPostgres } from "./routes/clinic-sync.js";

try {
  const clinics = db.prepare(
    "SELECT * FROM clinics ORDER BY id"
  ).all();

  for (const clinic of clinics) {
    const specialties = db.prepare(`
      SELECT specialty
      FROM clinic_specialties
      WHERE clinic_id = ?
    `).all(clinic.id).map(row => row.specialty);

    await syncClinicToPostgres(clinic, specialties);
  }

  console.log("Барлық емханалар синхрондалды!");

} catch (error) {
  console.error("ҚАТЕ:", error.message);
} finally {
  await pool.end();
}
