import db from "./database/db.js";
import { pool } from "./database/postgres.js";

const id = 35;
const client = await pool.connect();

try {
  const clinic = db.prepare(
    "SELECT * FROM clinics WHERE id = ?"
  ).get(id);

  if (!clinic) {
    throw new Error("SQLite ішінде емхана табылмады");
  }

  const specialties = db.prepare(`
    SELECT specialty
    FROM clinic_specialties
    WHERE clinic_id = ?
  `).all(id);

  await client.query("BEGIN");

  const existing = await client.query(
    "SELECT id FROM clinics WHERE id = $1",
    [id]
  );

  if (existing.rows.length === 0) {
    await client.query(`
      INSERT INTO clinics
      (id, name, address, type, phone, latitude, longitude)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `, [
      clinic.id,
      clinic.name,
      clinic.address,
      clinic.type,
      clinic.phone,
      clinic.latitude,
      clinic.longitude
    ]);

    console.log("Емхана PostgreSQL-ге қосылды:", clinic.name);
  } else {
    console.log("Емхана PostgreSQL-де бұрыннан бар");
  }

  for (const row of specialties) {
    const found = await client.query(`
      SELECT 1 FROM clinic_specialties
      WHERE clinic_id = $1 AND specialty = $2
    `, [id, row.specialty]);

    if (found.rows.length === 0) {
      await client.query(`
        INSERT INTO clinic_specialties (clinic_id, specialty)
        VALUES ($1, $2)
      `, [id, row.specialty]);
    }
  }

  await client.query("COMMIT");

  const result = await client.query(
    "SELECT * FROM clinics WHERE id = $1",
    [id]
  );

  console.table(result.rows);

  console.log("КӨШІРУ СӘТТІ АЯҚТАЛДЫ!");

} catch (error) {
  await client.query("ROLLBACK");
  console.error("ҚАТЕ:", error.message);
} finally {
  client.release();
  await pool.end();
}
