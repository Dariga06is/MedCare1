import { HttpException } from '@nestjs/common';
import { book, lockSchedule } from '../src/schedule.js';
import { prisma } from '../database/db.js';

import express from "express";
import db from "../database/db.js";
import jwt from "jsonwebtoken";


const router = express.Router();

// 1. Список врачей
router.get("/doctors", async (req, res) => {
    try {
        const doctors = await db.prepare(`
            SELECT
                d.id,
                u.full_name,
                d.specialty,
                d.experience,
                d.description,
                d.clinic_id
            FROM doctors d
            JOIN users u ON u.id = d.user_id
            ORDER BY u.full_name
        `).all();

        res.json({
            success: true,
            doctors
        });
    } catch (err) {
        console.error("Ошибка загрузки врачей:", err);

        res.status(500).json({
            success: false,
            message: "Не удалось загрузить список врачей"
        });
    }
});


// 2. Создание записи на приём

router.post("/appointments", async (req, res) => {
    const {
        doctorId,
        appointmentDate,
        appointmentTime,
        fullName,
        phone,
        email,
        comment
    } = req.body;

    const doctor = Number(doctorId);

    if (!Number.isInteger(doctor) || doctor <= 0 ||
        !appointmentDate || !appointmentTime) {
        return res.status(400).json({
            success: false,
            message: "Дәрігерді, күнді және уақытты таңдаңыз"
        });
    }

    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "Пациент аккаунтына қайта кіріңіз."
            });
        }

        const token = authHeader.split(" ")[1];
        const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });

        if (decoded.role !== "patient" || !decoded.patientId) {
            return res.status(403).json({
                success: false,
                message: "Бұл әрекет пациент аккаунтына арналған."
            });
        }

        const patient = Number(decoded.patientId);

        const doctorExists = await db.prepare("SELECT id FROM doctors WHERE id = ?").get(doctor);

        if (!doctorExists) {
            return res.status(404).json({
                success: false,
                message: "Дәрігер табылмады."
            });
        }

        const patientExists = await db.prepare("SELECT id FROM patients WHERE id = ?").get(patient);

        if (!patientExists) {
            return res.status(404).json({
                success: false,
                message: "Пациент табылмады."
            });
        }

        if (comment != null && (typeof comment !== "string" || comment.length > 2000)) {
            return res.status(400).json({ success: false, message: "Пікір 2000 таңбадан аспауы керек." });
        }
        const result = await book(prisma, patient, doctor, appointmentDate, appointmentTime, comment?.trim() || null);

        return res.status(201).json({
            success: true,
            message: "Жазылу сәтті орындалды!",
            appointment: {
                id: result.id,
                patientId: patient,
                doctorId: doctor,
                appointmentDate,
                appointmentTime,
                fullName: fullName || "",
                phone: phone || "",
                email: email || "",
                comment: comment || "",
                status: "pending"
            }
        });
    } catch (err) {
        if (err instanceof HttpException) {
            return res.status(err.getStatus()).json({ success: false, message: err.message });
        }
        if (err.name === "JsonWebTokenError" ||
            err.name === "TokenExpiredError") {
            return res.status(401).json({
                success: false,
                message: "Сессия аяқталды. Қайта кіріңіз."
            });
        }

        console.error("Appointment error:", err);

        return res.status(500).json({
            success: false,
            message: "Жазылуды сақтау мүмкін болмады."
        });
    }
});

// 4. Пациенттің өз жазылуынан бас тартуы
router.patch("/appointments/:id/cancel", async (req, res) => {
    try {
        const authHeader = req.headers.authorization || "";
        const token = authHeader.startsWith("Bearer ")
            ? authHeader.slice(7)
            : "";

        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Пациент аккаунтына кіріңіз."
            });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });

        if (decoded.role !== "patient" || !decoded.patientId) {
            return res.status(403).json({
                success: false,
                message: "Қолжетімділік жоқ."
            });
        }

        const id = Number(req.params.id);
        const patientId = Number(decoded.patientId);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                success: false,
                message: "Жазылу ID дұрыс емес."
            });
        }

        const appointment = await prisma.appointments.findFirst({
            where: { id, patient_id: patientId }, select: { doctor_id: true },
        });
        if (!appointment) return res.status(404).json({ success: false, message: "Жазылу табылмады." });

        const result = await prisma.$transaction(async tx => {
            await lockSchedule(tx, appointment.doctor_id);
            return tx.appointments.updateMany({
                where: { id, patient_id: patientId, status: { in: ["pending", "confirmed"] } },
                data: { status: "cancelled" },
            });
        });

        if (result.count === 0) {
            return res.status(409).json({
                success: false,
                message: "Жазылудан бас тартуға болмайды."
            });
        }

        return res.json({
            success: true,
            id,
            status: "cancelled"
        });
    } catch (error) {
        if (
            error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError"
        ) {
            return res.status(401).json({
                success: false,
                message: "Сессия аяқталды. Қайта кіріңіз."
            });
        }

        console.error("Бас тарту қатесі:", error);
        return res.status(500).json({
            success: false,
            message: "Қабылдаудан бас тарту мүмкін болмады."
        });
    }
});
// Пациенттің өз жазылуларын алу
router.get("/appointments", async (req, res) => {
    try {
        const authHeader = req.headers.authorization || "";
        const token = authHeader.startsWith("Bearer ")
            ? authHeader.slice(7)
            : "";

        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Пациент аккаунтына кіріңіз."
            });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });

        if (decoded.role !== "patient" || !decoded.patientId) {
            return res.status(403).json({
                success: false,
                message: "Қолжетімділік жоқ."
            });
        }

        const appointments = await db.prepare(`
            SELECT
                a.id,
                a.appointment_date,
                a.appointment_time,
                a.status,
                a.note,
                u.full_name AS doctor_name,
                d.specialty AS specialty,
                c.name AS clinic_name
            FROM appointments a
            JOIN doctors d ON d.id = a.doctor_id
            JOIN users u ON u.id = d.user_id
            LEFT JOIN clinics c ON c.id = d.clinic_id
            WHERE a.patient_id = ?
            ORDER BY a.appointment_date DESC, a.appointment_time DESC
        `).all(Number(decoded.patientId));

        return res.json({
            success: true,
            appointments
        });
    } catch (error) {
        if (error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError") {
            return res.status(401).json({
                success: false,
                message: "Сессия аяқталды. Қайта кіріңіз."
            });
        }

        console.error("Жазылуларды алу қатесі:", error);

        return res.status(500).json({
            success: false,
            message: "Жазылуларды жүктеу мүмкін болмады."
        });
    }
});

export default router;


