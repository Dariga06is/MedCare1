import {
  BadRequestException, ConflictException, ForbiddenException, Injectable,
  NotFoundException, UnauthorizedException,
} from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { prisma } from '../database/db.js';
import { activeStatuses, checkDate, checkFuture, lockSchedule } from './schedule.js';

export function positiveId(input) {
  const id = Number(input);
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
    throw new BadRequestException('ID жарамсыз');
  }
  return id;
}

export async function identify(request, roles) {
  const token = /^Bearer ([^ ]+)$/.exec(request.headers.authorization ?? '')?.[1];
  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw new UnauthorizedException('Аккаунтқа кіріңіз');
  }

  if (!roles.includes(claims.role)) throw new ForbiddenException('Рұқсат жоқ');
  const user = await prisma.users.findUnique({
    where: { id: claims.userId },
    select: { role: true, doctor: { select: { id: true } }, patient: { select: { id: true } } },
  });
  if (!user || user.role !== claims.role ||
      (claims.role === 'doctor' && user.doctor?.id !== claims.doctorId) ||
      (claims.role === 'patient' && user.patient?.id !== claims.patientId)) {
    throw new UnauthorizedException('Сессия жарамсыз');
  }
  return claims;
}

export class MedicalService {
  async slots(doctorId, date, includeBooked = false) {
    if (date !== undefined) checkDate(date);
    const where = { doctor_id: doctorId, date };
    const [slots, bookings, configured] = await prisma.$transaction([
      prisma.work_slots.findMany({ where, orderBy: [{ date: 'asc' }, { time: 'asc' }] }),
      prisma.appointments.findMany({
        where: { doctor_id: doctorId, appointment_date: date, status: { in: activeStatuses } },
        select: { appointment_date: true, appointment_time: true },
      }),
      prisma.doctors.findUnique({ where: { id: doctorId }, select: { schedule_configured: true } }),
    ]);
    if (!configured) throw new NotFoundException('Дәрігер табылмады');
    const busy = new Set(bookings.map(row => `${row.appointment_date}T${row.appointment_time}`));
    const availability = slots.map(slot => ({
      ...slot,
      booked: busy.has(`${slot.date}T${slot.time}`),
      past: Date.parse(`${slot.date}T${slot.time}:00+05:00`) <= Date.now(),
    }));
    return { configured: configured.schedule_configured, slots: includeBooked ? availability :
      availability.filter(slot =>
        !slot.booked &&
        !slot.past &&
        /^([01]\d|2[0-3]):(00|30)$/.test(slot.time) &&
        !bookings.some(row => {
          if (row.appointment_date !== slot.date) return false;
          const minutes = value => {
            const [h, m] = value.split(':').map(Number);
            return h * 60 + m;
          };
          return Math.abs(
            minutes(row.appointment_time) - minutes(slot.time)
          ) < 30;
        })
      ) };
  }

  async addSlot(doctorId, body) {
    const { date, time } = body ?? {};
    checkFuture(date, time);
    if (!/^([01]\d|2[0-3]):(00|30)$/.test(time)) {
      throw new BadRequestException(
        'Уақыт 30 минуттық интервалмен енгізілуі керек'
      );
    }
    return prisma.$transaction(async tx => {
      await lockSchedule(tx, doctorId);
      await tx.doctors.update({ where: { id: doctorId }, data: { schedule_configured: true } });
      return tx.work_slots.upsert({
        where: { doctor_id_date_time: { doctor_id: doctorId, date, time } },
        create: { doctor_id: doctorId, date, time },
        update: {},
      });
    });
  }

  async deleteSlot(doctorId, id) {
    return prisma.$transaction(async tx => {
      await lockSchedule(tx, doctorId);
      const slot = await tx.work_slots.findFirst({ where: { id, doctor_id: doctorId } });
      if (!slot) throw new NotFoundException('Слот табылмады');
      const appointment = await tx.appointments.findFirst({
        where: { doctor_id: doctorId, appointment_date: slot.date, appointment_time: slot.time,
          status: { in: activeStatuses } },
      });
      if (appointment) throw new ConflictException('Брондалған слотты жою мүмкін емес');
      await tx.work_slots.delete({ where: { id } });
      return { success: true };
    });
  }

  async saveRecord(doctorId, id, body = {}) {
    const fields = ['diagnosis', 'treatment', 'conclusion'];
    const data = {};
    for (const field of fields) {
      const value = body?.[field];
      if (typeof value !== 'string' || !value.trim() || value.length > 5000) {
        throw new BadRequestException('Барлық өрісті толтырыңыз және 5000 таңбадан асырмаңыз');
      }
      data[field] = value.trim();
    }
    for (const field of [
      'complaints', 'examination', 'icd_code',
      'recommendations', 'follow_up_date'
    ]) {
      const value = body[field];
      if (value === undefined) continue;

      if (typeof value !== 'string' || value.length > 5000) {
        throw new BadRequestException('Медициналық мәлімет қате');
      }

      if (field === 'follow_up_date' && value.trim()) {
        checkDate(value.trim());
      }

      data[field] = value.trim() || null;
    }

    return prisma.$transaction(async tx => {
      await lockSchedule(tx, doctorId);
      const appointment = await tx.appointments.findFirst({ where: { id, doctor_id: doctorId } });
      if (!appointment) throw new NotFoundException('Қабылдау табылмады');
      if (appointment.status !== 'completed') {
        throw new ConflictException('Қорытындыны аяқталған қабылдауға ғана сақтауға болады');
      }
      return tx.medical_records.upsert({
        where: { appointment_id: id },
        create: { appointment_id: id, ...data },
        update: data,
      });
    });
  }

  async records(claims, id) {
    const appointmentScope = claims.role === 'patient'
      ? { patient_id: claims.patientId } : { doctor_id: claims.doctorId };
    const rows = await prisma.medical_records.findMany({
      where: { appointment_id: id, appointment: appointmentScope },
      include: { appointment: { include: {
        doctor: { select: { user: { select: { full_name: true } }, specialty: true, clinic: { select: { name: true, address: true, phone: true } } } },
        patient: { select: { user: { select: { full_name: true } }, phone: true, birth_date: true, city: true } },
      } } },
      orderBy: { updated_at: 'desc' },
    });
    if (id !== undefined && !rows.length) throw new NotFoundException('Медициналық қорытынды табылмады');
    return rows;
  }
}

Injectable()(MedicalService);
