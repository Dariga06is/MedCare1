import db from "./database/db.js";
import { pool } from "./database/postgres.js";

try {
  const sqlite = db.prepare(
    "SELECT id, name FROM clinics ORDER BY id"
  ).all();

  const postgres = await pool.query(
    "SELECT id, name FROM clinics ORDER BY id"
  );

  console.log("\n=== SQLITE ===");
  console.table(sqlite);

  console.log("\n=== POSTGRESQL ===");
  console.table(postgres.rows);

  const pgIds = new Set(
    postgres.rows.map(c => Number(c.id))
  );

  console.log("\n=== POSTGRESQL-ДЕ ЖОҚ ЕМХАНАЛАР ===");
  console.table(
    sqlite.filter(c => !pgIds.has(Number(c.id)))
  );
} catch (error) {
  console.error("Қате:", error.message);
} finally {
  await pool.end();
}
