import { prisma } from '../database/db.js';
import { lockSchedule } from '../src/schedule.js';

import { Router } from "express";
import jwt from "jsonwebtoken";
import db from "../database/db.js";

const router = Router();

function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ")
    ? header.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({
      error: "Жүйеге кіру қажет"
    });
  }

  try {
    req.auth = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });

    if (
      req.auth.role !== "doctor" ||
      !req.auth.doctorId
    ) {
      return res.status(403).json({
        error: "Тек дәрігерге рұқсат"
      });
    }

    next();
  } catch {
    return res.status(401).json({
      error: "Сессия жарамсыз немесе мерзімі аяқталған"
    });
  }
}

// Дәрігердің қабылдаулары
// Дәрігердің жеке профилі
router.get("/profile", authenticate, async (req, res) => {
  try {
    const doctor = await db.prepare(`
      SELECT
        d.id,
        u.full_name AS "fullName",
        u.email,
        d.specialty,
        d.experience,
        d.description,
        c.name AS "clinicName",
        c.address AS "clinicAddress",
        c.phone AS "clinicPhone"
      FROM doctors d
      JOIN users u ON u.id = d.user_id
      LEFT JOIN clinics c ON c.id = d.clinic_id
      WHERE d.id = ?
    `).get(req.auth.doctorId);

    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: "Дәрігер табылмады"
      });
    }

    return res.json({
      success: true,
      doctor
    });
  } catch (error) {
    console.error("Doctor profile error:", error);
    return res.status(500).json({
      success: false,
      message: "Профиль жүктелмеді"
    });
  }
});
router.get("/appointments", authenticate, async (req, res) => {
  try {
    const appointments = await db.prepare(`
      SELECT
        a.id,
        a.appointment_date AS date,
        a.appointment_time AS time,
        a.status,
        a.note,
        u.full_name AS "patientName",
        p.phone AS "patientPhone",
        u.email AS "patientEmail"
      FROM appointments a
      JOIN patients p ON p.id = a.patient_id
      JOIN users u ON u.id = p.user_id
      WHERE a.doctor_id = ?
      ORDER BY a.appointment_date DESC,
               a.appointment_time ASC
    `).all(req.auth.doctorId);

    res.json({ success: true, appointments });
  } catch (error) {
    console.error("APPOINTMENTS ERROR:", error.message);
    res.status(500).json({
      error: "Қабылдауларды жүктеу мүмкін болмады"
    });
  }
});

// Қабылдау статусын өзгерту
router.patch("/appointments/:id/status", authenticate, async (req, res) => {
  const { status } = req.body;
  const allowedStatuses = [
    "pending",
    "confirmed",
    "completed",
    "cancelled"
  ];

  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({
      error: "Қабылдау статусы дұрыс емес"
    });
  }

  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
    return res.status(400).json({ error: 'Қабылдау ID қате' });
  }

  try {
    const outcome = await prisma.$transaction(async tx => {
      await lockSchedule(tx, req.auth.doctorId);
      const row = await tx.appointments.findFirst({ where: { id, doctor_id: req.auth.doctorId }, include: { record: true } });
      if (!row) return 404;
      if (row.record && status !== 'completed') return 409;
      await tx.appointments.update({ where: { id }, data: { status } });
      return 200;
    });
    if (outcome === 404) return res.status(404).json({ error: 'Қабылдау табылмады' });
    if (outcome === 409) return res.status(409).json({ error: 'Қорытындысы бар қабылдау аяқталған күйінде қалады' });

    res.json({
      success: true,
      message: "Қабылдау статусы жаңартылды"
    });
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'Бұл уақытта басқа брондау бар' });
    console.error("STATUS UPDATE ERROR:", error.message);
    res.status(500).json({
      error: "Статусты өзгерту мүмкін болмады"
    });
  }
});

// Осы дәрігер қабылдайтын пациенттер
router.get("/patients", authenticate, async (req, res) => {
  try {
    const patients = await db.prepare(`
      SELECT
        p.id,
        u.full_name AS "fullName",
        u.email,
        p.phone,
        COUNT(a.id)::int AS "appointmentCount",
        MAX(a.appointment_date) AS "lastAppointment"
      FROM appointments a
      JOIN patients p ON p.id = a.patient_id
      JOIN users u ON u.id = p.user_id
      WHERE a.doctor_id = ?
      GROUP BY p.id, u.full_name, u.email, p.phone
      ORDER BY u.full_name ASC
    `).all(req.auth.doctorId);

    res.json({ success: true, patients });
  } catch (error) {
    console.error("PATIENTS ERROR:", error.message);
    res.status(500).json({
      error: "Пациенттерді жүктеу мүмкін болмады"
    });
  }
});

export default router;

