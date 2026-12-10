import { Router } from "express";
import { pool } from "../database/postgres.js";

import { auth } from './admin.js';

const router = Router();

const validType = (type) =>
  ["private", "public"].includes(type);

// GET - барлық клиникалар
router.get("/", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM clinics ORDER BY id ASC"
    );
    res.status(200).json(result.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Database error" });
  }
});

// POST - жаңа клиника қосу
router.post("/", auth, async (req, res) => {
  const { name, address, type, phone } = req.body;

  if (typeof name !== "string" || !name.trim() ||
      !validType(type)) {
    return res.status(400).json({
      error: "Name және type дұрыс болуы керек"
    });
  }

  try {
    const result = await pool.query(
      `INSERT INTO clinics (name, address, type, phone)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [name.trim(), address ?? null, type, phone ?? null]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Database error" });
  }
});

// PUT - клиниканы өзгерту
router.put("/:id", auth, async (req, res) => {
  const id = Number(req.params.id);
  const { name, address, type, phone } = req.body;

  if (!Number.isSafeInteger(id) || id <= 0 ||
      typeof name !== "string" || !name.trim() ||
      !validType(type)) {
    return res.status(400).json({
      error: "ID, name немесе type дұрыс емес"
    });
  }

  try {
    const result = await pool.query(
      `UPDATE clinics
       SET name=$1, address=$2, type=$3, phone=$4
       WHERE id=$5
       RETURNING *`,
      [name.trim(), address ?? null, type, phone ?? null, id]
    );

    if (!result.rows.length) {
      return res.status(404).json({ error: "Клиника табылмады" });
    }

    res.status(200).json(result.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Database error" });
  }
});

// DELETE - клиниканы жою
router.delete("/:id", auth, async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({ error: "ID дұрыс емес" });
  }

  try {
    const result = await pool.query(
      "DELETE FROM clinics WHERE id=$1 RETURNING id",
      [id]
    );

    if (!result.rows.length) {
      return res.status(404).json({ error: "Клиника табылмады" });
    }

    res.status(204).end();
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Database error" });
  }
});

export default router;
