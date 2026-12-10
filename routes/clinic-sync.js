import { pool } from "../database/postgres.js";

export async function syncClinicToPostgres(clinic, specialties = []) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(`
      INSERT INTO clinics
        (id, name, address, type, phone, latitude, longitude)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        address = EXCLUDED.address,
        type = EXCLUDED.type,
        phone = EXCLUDED.phone,
        latitude = EXCLUDED.latitude,
        longitude = EXCLUDED.longitude
    `, [
      clinic.id,
      clinic.name,
      clinic.address,
      clinic.type,
      clinic.phone,
      clinic.latitude,
      clinic.longitude
    ]);

    await client.query(
      "DELETE FROM clinic_specialties WHERE clinic_id = $1",
      [clinic.id]
    );

    for (const specialty of specialties) {
      await client.query(`
        INSERT INTO clinic_specialties (clinic_id, specialty)
        VALUES ($1, $2)
      `, [clinic.id, specialty]);
    }

    await client.query("COMMIT");

    console.log(
      `PostgreSQL синхрондалды: ${clinic.name}`
    );

  } catch (error) {
    await client.query("ROLLBACK");
    console.error("PostgreSQL синхрондау қатесі:", error.message);
    throw error;
  } finally {
    client.release();
  }
}
