import { prisma } from '../database/db.js';
import { lockSchedule, checkDate, checkFuture, activeStatuses } from '../src/schedule.js';


import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import db from '../database/db.js';


const router = Router();

const validEmail = v =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

const positiveId = v =>
  Number.isSafeInteger(Number(v)) && Number(v) > 0;

export async function auth(req, res, next) {
  try {
    const token = (req.headers.authorization || '')
      .replace(/^Bearer /, '');

    if (!token) {
      return res.status(401).json({ error: 'Кіру қажет' });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });

    const user = await db.prepare('SELECT id, role FROM users WHERE id=?').get(payload.userId);

    if (!user || user.role !== 'admin' || payload.role !== 'admin') {
      return res.status(403).json({
        error: 'Тек админге рұқсат'
      });
    }

    req.adminId = user.id;
    next();
  } catch {
    return res.status(401).json({
      error: 'Сессия жарамсыз'
    });
  }
}

// ADMIN LOGIN
router.post('/login', async (req, res) => {
  const email = String(req.body?.email || '')
    .trim().toLowerCase();

  const password = req.body?.password;

  if (!email || typeof password !== 'string') {
    return res.status(400).json({
      error: 'Email және пароль қажет'
    });
  }

  const user = await db.prepare(`
    SELECT id, full_name, email, password_hash
    FROM users
    WHERE email=? AND role='admin'
  `).get(email);

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({
      error: 'Логин немесе пароль қате'
    });
  }

  const token = jwt.sign(
    { userId: user.id, role: 'admin' },
    process.env.JWT_SECRET,
    { expiresIn: '4h' }
  );

  res.json({
    token,
    admin: {
      id: user.id,
      fullName: user.full_name,
      email: user.email
    }
  });
});

router.use(auth);

// STATISTICS
router.get('/stats', async (req, res) => {
  const count = async table =>
    (await db.prepare(`SELECT COUNT(*)::int AS n FROM ${table}`).get()).n;

  res.json({
    clinics: await count('clinics'),
    doctors: await count('doctors'),
    patients: await count('patients'),
    appointments: await count('appointments')
  });
});

// CLINIC HELPERS
function normalizeSpecialties(value) {
  if (!Array.isArray(value)) {
    throw new Error('Мамандықтар тізім түрінде берілуі керек');
  }

  const specialties = [...new Set(
    value.map(s => String(s).trim()).filter(Boolean)
  )];

  if (specialties.length > 20 ||
      specialties.some(s => s.length > 100)) {
    throw new Error('Мамандықтар саны немесе ұзындығы қате');
  }

  return specialties;
}

function coordinate(value, min, max) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const n = Number(value);

  if (!Number.isFinite(n) || n < min || n > max) {
    throw new Error('Координат мәні қате');
  }

  return n;
}

async function getClinic(id) {
  const clinic = await db.prepare('SELECT * FROM clinics WHERE id=?').get(id);

  if (!clinic) return null;

  const rows = await db.prepare(`
    SELECT specialty
    FROM clinic_specialties
    WHERE clinic_id=?
    ORDER BY specialty
  `).all(id);

  return {
    ...clinic,
    specialties: rows.map(row => row.specialty)
  };
}

async function getClinics() {
  const clinics = await db.prepare(`SELECT * FROM clinics ORDER BY id DESC`).all();
  return Promise.all(clinics.map(c => getClinic(c.id)));
}

async function saveSpecialties(clinicId, specialties) {
  await db.prepare('DELETE FROM clinic_specialties WHERE clinic_id=?').run(clinicId);

  const insert = db.prepare(`
    INSERT INTO clinic_specialties (clinic_id, specialty)
    VALUES (?, ?)
  `);

  for (const specialty of specialties) {
    await insert.run(clinicId, specialty);
  }
}

// GET CLINICS
router.get('/clinics', async (req, res) => {
  res.json({ clinics: await getClinics() });
});

// ADD CLINIC
router.post('/clinics', async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const address = String(req.body?.address || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const type = req.body?.type;

    if (!name || !['public', 'private'].includes(type)) {
      return res.status(400).json({
        error: 'Емхана атауы және түрі міндетті'
      });
    }

    const specialties = normalizeSpecialties(
      req.body?.specialties ?? []
    );

    const latitude = coordinate(
      req.body?.latitude, -90, 90
    );

    const longitude = coordinate(
      req.body?.longitude, -180, 180
    );

    if ((latitude === null) !== (longitude === null)) {
      return res.status(400).json({
        error: 'Ендік пен бойлық бірге енгізілуі керек'
      });
    }

    const create = db.transaction(async () => {
      const result = await db.prepare(`
        INSERT INTO clinics
        (name, address, type, phone, latitude, longitude)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        name, address, type, phone, latitude, longitude
      );

      const id = Number(result.lastInsertRowid);
      await saveSpecialties(id, specialties);

      return id;
    });

    const id = await create();
    const clinic = await getClinic(id);



    res.status(201).json({
      clinic
    });

  } catch (error) {
    if (error.code) {
      return res.status(500).json({ error: 'Дерекқор операциясы орындалмады' });
    }
    res.status(400).json({ error: error.message });
  }
});

// EDIT CLINIC
router.patch('/clinics/:id', async (req, res) => {
  if (!positiveId(req.params.id)) {
    return res.status(400).json({ error: 'ID қате' });
  }

  const id = Number(req.params.id);
  const existing = await getClinic(id);

  if (!existing) {
    return res.status(404).json({
      error: 'Емхана табылмады'
    });
  }

  try {
    const name = String(
      req.body?.name ?? existing.name
    ).trim();

    const address = String(
      req.body?.address ?? existing.address ?? ''
    ).trim();

    const phone = String(
      req.body?.phone ?? existing.phone ?? ''
    ).trim();

    const type = req.body?.type ?? existing.type;

    if (!name || !['public', 'private'].includes(type)) {
      return res.status(400).json({
        error: 'Емхана мәліметтері қате'
      });
    }

    const specialties = normalizeSpecialties(
      req.body?.specialties ?? existing.specialties
    );

    const latitude = coordinate(
      req.body?.latitude !== undefined
        ? req.body.latitude : existing.latitude,
      -90, 90
    );

    const longitude = coordinate(
      req.body?.longitude !== undefined
        ? req.body.longitude : existing.longitude,
      -180, 180
    );

    if ((latitude === null) !== (longitude === null)) {
      return res.status(400).json({
        error: 'Ендік пен бойлық бірге енгізілуі керек'
      });
    }

    await db.transaction(async () => {
      await db.prepare(`
        UPDATE clinics
        SET name=?, address=?, type=?, phone=?,
            latitude=?, longitude=?
        WHERE id=?
      `).run(
        name, address, type, phone,
        latitude, longitude, id
      );

      await saveSpecialties(id, specialties);
    })();
     const clinic = await getClinic(id);

    

    res.json({
      clinic
    });

  } catch (error) {
    if (error.code) {
      return res.status(500).json({ error: 'Дерекқор операциясы орындалмады' });
    }
    res.status(400).json({ error: error.message });
  }
});



// GET DOCTORS
router.get('/doctors', async (req, res) => {
  const doctors = await db.prepare(`
    SELECT
      d.id,
      d.clinic_id AS "clinicId",
      d.specialty,
      d.experience,
      d.description,
      u.full_name AS "fullName",
      u.email,
      c.name AS "clinicName"
    FROM doctors d
    JOIN users u ON u.id=d.user_id
    LEFT JOIN clinics c ON c.id=d.clinic_id
    ORDER BY d.id DESC
  `).all();

  res.json({ doctors });
});

// ADD DOCTOR
router.post('/doctors', async (req, res) => {
  const fullName = String(req.body?.fullName || '').trim();
  const email = String(req.body?.email || '')
    .trim().toLowerCase();
  const password = req.body?.password;
  const specialty = String(req.body?.specialty || '').trim();
  const clinicId = req.body?.clinicId;
  const experience = Number(req.body?.experience ?? 0);

  if (
    !fullName ||
    !validEmail(email) ||
    typeof password !== 'string' ||
    password.length < 8 ||
    !specialty ||
    !positiveId(clinicId) ||
    !Number.isInteger(experience) ||
    experience < 0
  ) {
    return res.status(400).json({
      error: 'Дәрігер мәліметтері қате'
    });
  }

  if (!(await db.prepare('SELECT id FROM clinics WHERE id=?').get(clinicId))) {
    return res.status(404).json({
      error: 'Емхана табылмады'
    });
  }

  if (await db.prepare('SELECT id FROM users WHERE email=?').get(email)) {
    return res.status(409).json({
      error: 'Email тіркелген'
    });
  }

  const hash = await bcrypt.hash(password, 12);

  try {
    const create = db.transaction(async () => {
      const user = await db.prepare(`
        INSERT INTO users
        (full_name, email, password_hash, role)
        VALUES (?, ?, ?, 'doctor')
      `).run(fullName, email, hash);

      const doctor = await db.prepare(`
        INSERT INTO doctors
        (user_id, clinic_id, specialty, experience)
        VALUES (?, ?, ?, ?)
      `).run(
        user.lastInsertRowid,
        clinicId,
        specialty,
        experience
      );

      return Number(doctor.lastInsertRowid);
    });

    const id = await create();

    res.status(201).json({
      doctor: {
        id, fullName, email,
        clinicId: Number(clinicId),
        specialty, experience
      }
    });

  } catch {
    res.status(500).json({
      error: 'Дәрігерді сақтау мүмкін болмады'
    });
  }
});

// EDIT DOCTOR
router.patch('/doctors/:id', async (req, res) => {
  if (!positiveId(req.params.id)) {
    return res.status(400).json({ error: 'ID қате' });
  }

  const doctor = await db.prepare('SELECT * FROM doctors WHERE id=?').get(Number(req.params.id));

  if (!doctor) {
    return res.status(404).json({
      error: 'Дәрігер табылмады'
    });
  }

  const specialty = String(
    req.body?.specialty ?? doctor.specialty
  ).trim();

  const clinicId = req.body?.clinicId ?? doctor.clinic_id;
  const experience = Number(
    req.body?.experience ?? doctor.experience
  );

  const description = String(
    req.body?.description ?? doctor.description ?? ''
  ).trim();

  if (
    !specialty ||
    !positiveId(clinicId) ||
    !Number.isInteger(experience) ||
    experience < 0 ||
    !(await db.prepare('SELECT id FROM clinics WHERE id=?').get(clinicId))
  ) {
    return res.status(400).json({
      error: 'Мәліметтер қате'
    });
  }

  await db.prepare(`
    UPDATE doctors
    SET clinic_id=?, specialty=?, experience=?, description=?
    WHERE id=?
  `).run(
    clinicId, specialty, experience,
    description, Number(req.params.id)
  );

  res.json({ success: true });
});


// ADMIN WORK SCHEDULE

router.get('/schedule/:id', async (req, res) => {
  const id = Number(req.params.id);

  if (!positiveId(id) || id > 2147483647) {
    return res.status(400).json({ error: 'Дәрігер ID қате' });
  }

  const doctor = await prisma.doctors.findUnique({
    where: { id }
  });

  if (!doctor) {
    return res.status(404).json({ error: 'Дәрігер табылмады' });
  }

  const today = new Date(Date.now() + 5 * 3600000)
    .toISOString().slice(0, 10);

  const slots = await prisma.work_slots.findMany({
    where: {
      doctor_id: id,
      date: { gte: today }
    },
    orderBy: [{ date: 'asc' }, { time: 'asc' }]
  });

  const appointments = await prisma.appointments.findMany({
    where: {
      doctor_id: id,
      appointment_date: { gte: today },
      status: { in: activeStatuses }
    },
    select: {
      appointment_date: true,
      appointment_time: true
    }
  });

  const busy = new Set(appointments.map(a =>
    a.appointment_date + ' ' + a.appointment_time
  ));

  res.json({
    slots: slots.map(s => ({
      ...s,
      booked: busy.has(s.date + ' ' + s.time)
    }))
  });
});

router.post('/schedule/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { from, to, start, end, days, duration,
    breakStart, breakEnd } = req.body || {};

  if (!positiveId(id) || id > 2147483647) {
    return res.status(400).json({ error: 'Дәрігер ID қате' });
  }

  try {
    checkDate(from);
    checkDate(to);

    const first = Date.parse(from);
    const last = Date.parse(to);
    const dayMs = 86400000;

    if (last < first || last - first > 92 * dayMs) {
      throw new Error('Күн аралығы 93 күннен аспауы керек');
    }

    if (!Array.isArray(days) || !days.length ||
        days.some(d => !Number.isInteger(d) || d < 0 || d > 6)) {
      throw new Error('Жұмыс күндерін таңдаңыз');
    }

    const minutes = value => {
      if (typeof value !== 'string' ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
        throw new Error('Уақыт форматы қате');
      }

      const [h, m] = value.split(':').map(Number);
      return h * 60 + m;
    };

    const a = minutes(start);
    const b = minutes(end);
    const step = Number(duration);

    if (b <= a || step !== 30 || a % 30 !== 0 || b % 30 !== 0) {
      throw new Error('Жұмыс уақыты немесе қабылдау ұзақтығы қате');
    }

    let bs = null;
    let be = null;

    if (breakStart || breakEnd) {
      bs = minutes(breakStart);
      be = minutes(breakEnd);

      if (bs < a || be > b || be <= bs) {
        throw new Error('Түскі үзіліс уақыты қате');
      }
    }

    const slots = [];

    for (let d = first; d <= last; d += dayMs) {
      const day = new Date(d);

      if (!days.includes(day.getUTCDay())) continue;

      const date = day.toISOString().slice(0, 10);

      for (let m = a; m + step <= b; m += step) {
        if (bs !== null && m < be && m + step > bs) continue;

        const time =
          String(Math.floor(m / 60)).padStart(2, '0') +
          ':' + String(m % 60).padStart(2, '0');

        if (Date.parse(date + 'T' + time + ':00+05:00') <= Date.now()) {
          continue;
        }

        slots.push({ doctor_id: id, date, time });
      }
    }

    if (!slots.length) {
      throw new Error('Болашақ қабылдау уақыттары табылмады');
    }

    const result = await prisma.$transaction(async tx => {
      await lockSchedule(tx, id);

      const doctor = await tx.doctors.findUnique({
        where: { id }
      });

      if (!doctor) return null;

      const appointments = await tx.appointments.findMany({
        where: {
          doctor_id: id,
          status: { in: activeStatuses }
        },
        select: {
          appointment_date: true,
          appointment_time: true
        }
      });

      const existing = await tx.work_slots.findMany({
        where: { doctor_id: id }
      });

      const protectedSlots = appointments
        .filter(x => Date.parse(
          x.appointment_date + 'T' +
          x.appointment_time + ':00+05:00'
        ) > Date.now())
        .map(x => ({
          doctor_id: id,
          date: x.appointment_date,
          time: x.appointment_time
        }));

      const busy = new Set(protectedSlots.map(s =>
        s.date + ' ' + s.time
      ));

      const kept = existing.filter(s =>
        s.date < from || s.date > to ||
        Date.parse(s.date + 'T' + s.time + ':00+05:00') <= Date.now() ||
        busy.has(s.date + ' ' + s.time)
      );

      const keepIds = kept.map(s => s.id);

      await tx.work_slots.deleteMany({
        where: {
          doctor_id: id,
          date: { gte: from, lte: to },
          ...(keepIds.length ? { id: { notIn: keepIds } } : {})
        }
      });

      await tx.work_slots.createMany({
        data: [...slots, ...protectedSlots],
        skipDuplicates: true
      });

      await tx.doctors.update({
        where: { id },
        data: { schedule_configured: true }
      });

      return slots.length;
    }, { timeout: 20000 });

    if (result === null) {
      return res.status(404).json({ error: 'Дәрігер табылмады' });
    }

    res.json({
      success: true,
      count: result
    });

  } catch (error) {
    console.error('ADMIN SCHEDULE:', error.message);

    res.status(error.code ? 500 : 400).json({
      error: error.code
        ? 'Кестені сақтау мүмкін болмады'
        : error.message
    });
  }
});

router.delete('/schedule/:doctorId/:slotId', async (req, res) => {
  const doctorId = Number(req.params.doctorId);
  const slotId = Number(req.params.slotId);

  if (!positiveId(doctorId) || !positiveId(slotId) ||
      doctorId > 2147483647 || slotId > 2147483647) {
    return res.status(400).json({ error: 'ID қате' });
  }

  const result = await prisma.$transaction(async tx => {
    await lockSchedule(tx, doctorId);

    const slot = await tx.work_slots.findFirst({
      where: { id: slotId, doctor_id: doctorId }
    });

    if (!slot) return 404;

    const booked = await tx.appointments.findFirst({
      where: {
        doctor_id: doctorId,
        appointment_date: slot.date,
        appointment_time: slot.time,
        status: { in: activeStatuses }
      }
    });

    if (booked) return 409;

    await tx.work_slots.delete({
      where: { id: slotId }
    });

    return 200;
  });

  if (result === 404) {
    return res.status(404).json({ error: 'Уақыт табылмады' });
  }

  if (result === 409) {
    return res.status(409).json({
      error: 'Бұл уақытқа пациент жазылған'
    });
  }

  res.json({ success: true });
});

export default router;


