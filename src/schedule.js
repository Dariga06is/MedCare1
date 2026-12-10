import { BadRequestException, ConflictException } from '@nestjs/common';

export const activeStatuses = ['pending', 'confirmed', 'completed'];

export function checkDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date)) {
    throw new BadRequestException('Күнді YYYY-MM-DD форматында енгізіңіз');
  }
  const parsed = new Date(date);
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== date) {
    throw new BadRequestException('Күн жарамсыз');
  }
}

export function checkFuture(date, time) {
  checkDate(date);
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new BadRequestException('Уақытты HH:MM форматында енгізіңіз');
  }
  if (Date.parse(`${date}T${time}:00+05:00`) <= Date.now()) {
    throw new BadRequestException('Өткен уақытты таңдау мүмкін емес');
  }
}

export async function lockSchedule(tx, doctorId) {
  await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(92311::int, ${doctorId}::int)`;
}

export async function book(prisma, patientId, doctorId, date, time, note) {
  checkFuture(date, time);

  if (!/^([01]\d|2[0-3]):(00|30)$/.test(time)) {
    throw new BadRequestException(
      'Қабылдауға тек 30 минуттық интервалмен жазылуға болады'
    );
  }
  return prisma.$transaction(async tx => {
    await lockSchedule(tx, doctorId);
    const doctor = await tx.doctors.findUniqueOrThrow({ where: { id: doctorId } });
    if (!doctor.schedule_configured) {
      throw new ConflictException(
        'Дәрігердің жұмыс кестесі жарияланбаған'
      );
    }

    if (doctor.schedule_configured) {
      const slot = await tx.work_slots.findUnique({
        where: { doctor_id_date_time: { doctor_id: doctorId, date, time } },
      });
      if (!slot) throw new ConflictException('Дәрігердің бұл уақытта бос слоты жоқ');
    }
    const existing = await tx.appointments.findMany({
      where: {
        doctor_id: doctorId, appointment_date: date,
        status: { in: activeStatuses },
      },
    });
    const minutes = value => {
      const [h, m] = value.split(':').map(Number);
      return h * 60 + m;
    };

    if (existing.some(row =>
      Math.abs(minutes(row.appointment_time) - minutes(time)) < 30
    )) throw new ConflictException('Бұл уақыт бос емес. Басқа уақытты таңдаңыз.');
    return tx.appointments.create({
      data: { doctor_id: doctorId, patient_id: patientId, appointment_date: date, appointment_time: time, note },
    });
  });
}
