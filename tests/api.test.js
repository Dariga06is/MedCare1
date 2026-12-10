import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../database/db.js';

const base = process.env.MEDCARE_TEST_URL;
const code = process.env.DOCTOR_REGISTRATION_CODE;
const marker = randomUUID();
const password = 'MedcareTest_2026!';
let doctorToken;
let patientToken;
let otherToken;
let adminToken;
let clinicId;
let doctorId;
let doctorUserId;
let firstPatientId;
let otherPatientId;
let appointmentId;
let bookedSlot;
let freeSlot;
let date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

async function call(path, { method = 'GET', token, body, headers = {} } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...headers,
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return {
    status: response.status,
    headers: response.headers,
    data: response.headers.get('content-type')?.includes('json')
      ? await response.json() : Buffer.from(await response.arrayBuffer()),
  };
}

function expected(result, status) {
  assert.equal(result.status, status,
    Buffer.isBuffer(result.data) ? result.data.toString('utf8').slice(0, 200) : JSON.stringify(result.data));
  return result.data;
}

test('MedCare API through HTTP', { skip: !base || !code, timeout: 60000 }, async t => {
  const emails = ['admin', 'doctor', 'patient', 'other'].map(role => `${role}-${marker}@example.test`);
  t.after(async () => {
    try {
      if (doctorId) {
        await prisma.medical_records.deleteMany({ where: { appointment: { doctor_id: doctorId } } });
        await prisma.appointments.deleteMany({ where: { doctor_id: doctorId } });
        await prisma.work_slots.deleteMany({ where: { doctor_id: doctorId } });
        await prisma.doctors.deleteMany({ where: { id: doctorId } });
      }
      await prisma.patients.deleteMany({ where: { user: { email: { in: emails } } } });
      if (clinicId) await prisma.clinics.deleteMany({ where: { id: clinicId } });
      await prisma.users.deleteMany({ where: { email: { in: emails } } });
    } finally {
      await prisma.$disconnect();
    }
  });

  await t.test('pages, Swagger, legacy public APIs and dependency health', async () => {
    expected(await call('/api/status'), 200);
    const spec = expected(await call('/docs-json'), 200);
    assert.ok(spec.paths['/api/doctor/schedule']);
    assert.ok(spec.paths['/api/appointments']);
    assert.ok(spec.paths['/api/medical-records/{id}/pdf']);
    for (const path of ['/', '/welcome/', '/doctor/', '/doctor/schedule', '/booking.html',
      '/map.html', '/clinic.html', '/support.html', '/ai-assistant.html', '/admin-panel.html']) {
      expected(await call(path), 200);
    }
    expected(await call('/api/clinics'), 200);
    expected(await call('/api/doctors'), 200);
    expected(await call('/api/lab/clinics'), 200);
    for (const path of ['/.env', '/package.json', '/server.js', '/database/medcare.db']) {
      expected(await call(path), 404);
    }
  });

  await t.test('admin authentication, clinic CRUD and public specialty filter', async () => {
    const name = 'Клиника ' + marker;
    await prisma.users.create({ data: { full_name: 'Әкімші', email: emails[0],
      role: 'admin', password_hash: await bcrypt.hash(password, 12) } });
    const mutation = { name, type: 'private', latitude: 51.15, longitude: 71.43, specialties: ['Терапевт'] };
    expected(await call('/api/lab/clinics', { method: 'POST', body: mutation }), 401);
    adminToken = expected(await call('/api/admin/login', { method: 'POST', body: { email: emails[0], password } }), 200).token;
    clinicId = expected(await call('/api/admin/clinics', { method: 'POST', token: adminToken, body: mutation }), 201).clinic.id;
    const publicList = expected(await call('/api/public/clinics?type=private&specialty=' + encodeURIComponent('Терапевт')), 200);
    assert.ok(publicList.clinics.some(clinic => clinic.id === clinicId && clinic.name === name));
    expected(await call('/api/admin/clinics/' + clinicId, { method: 'PATCH', token: adminToken, body: { address: 'Астана' } }), 200);
    const stats = expected(await call('/api/admin/stats', { token: adminToken }), 200);
    assert.equal(typeof stats.clinics, 'number');
  });

  await t.test('doctor and patient sessions, role checks and one-time handoff', async () => {
    const doctor = { fullName: 'Дәрігер Сынақ', email: emails[1], password, clinicId, specialty: 'Терапевт', experience: 2 };
    expected(await call('/api/doctor/register', { method: 'POST', body: doctor }), 403);
    const registration = expected(await call('/api/doctor/register', { method: 'POST', body: { ...doctor, registrationCode: code } }), 201);
    doctorToken = registration.token;
    doctorId = registration.doctor.id;
    doctorUserId = (await prisma.doctors.findUnique({ where: { id: doctorId } })).user_id;
    expected(await call('/api/doctor/login', { method: 'POST', body: { email: doctor.email, password } }), 200);
    const profile = expected(await call('/api/doctor/profile', { token: doctorToken }), 200);
    assert.equal(profile.doctor.fullName, doctor.fullName);
    const handoff = expected(await call('/api/doctor/handoff', { method: 'POST', token: doctorToken, body: {} }), 200);
    const redeem = () => call('/api/doctor/handoff/redeem', { method: 'POST', body: { code: handoff.code } });
    const responses = await Promise.all([redeem(), redeem()]);
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 401]);
    for (const [index, name] of [[2, 'Пациент Сынақ'], [3, 'Екінші Пациент']]) {
      const register = expected(await call('/api/patient/register', { method: 'POST',
        body: { fullName: name, email: emails[index], password, phone: '+77000000000' } }), 201);
      const login = expected(await call('/api/patient/login', { method: 'POST', body: { email: emails[index], password } }), 200);
      const profile = expected(await call('/api/patient/me', { token: login.token }), 200);
      if (index === 2) {
        patientToken = register.token;
        firstPatientId = profile.patient.id;
      } else {
        otherToken = login.token;
        otherPatientId = profile.patient.id;
      }
    }
    assert.ok(firstPatientId && otherPatientId && doctorUserId);
    expected(await call('/api/doctor/schedule', { token: patientToken }), 403);
    expected(await call('/api/admin/stats', { token: doctorToken }), 403);
    expected(await call('/api/medical-records'), 401);
  });

  await t.test('schedule, concurrent booking, cancellation and reopening slots', async () => {
    for (const time of ['10:00', '11:00']) {
      const result = expected(await call('/api/doctor/schedule', { method: 'POST', token: doctorToken, body: { date, time } }), 201);
      if (time === '10:00') bookedSlot = result.id;
      else freeSlot = result.id;
    }
    const publicSlots = () => call(`/api/doctors/${doctorId}/slots?date=${date}`);
    assert.equal(expected(await publicSlots(), 200).slots.length, 2);
    expected(await call('/api/doctor/schedule', { method: 'POST', token: doctorToken, body: { date: '2027-02-30', time: '10:00' } }), 400);
    const book = (token, time) => call('/api/appointments', { method: 'POST', token, body: {
      doctorId, appointmentDate: date, appointmentTime: time,
    } });
    expected(await book(patientToken, '13:00'), 409);
    const competing = await Promise.all([book(patientToken, '10:00'), book(otherToken, '10:00')]);
    assert.deepEqual(competing.map(result => result.status).sort(), [201, 409]);
    const winner = competing.findIndex(result => result.status === 201);
    const tokens = [patientToken, otherToken];
    const booked = competing[winner].data.appointment.id;
    expected(await call('/api/doctor/schedule/' + bookedSlot, { method: 'DELETE', token: doctorToken }), 409);
    expected(await call(`/api/appointments/${booked}/cancel`, { method: 'PATCH', token: tokens[1 - winner] }), 404);
    expected(await call(`/api/appointments/${booked}/cancel`, { method: 'PATCH', token: tokens[winner] }), 200);
    assert.equal(expected(await publicSlots(), 200).slots.length, 2);
    appointmentId = expected(await book(patientToken, '10:00'), 201).appointment.id;
    expected(await call('/api/doctor/schedule/' + freeSlot, { method: 'DELETE', token: doctorToken }), 200);
    assert.equal(expected(await publicSlots(), 200).slots.length, 0);
    assert.ok(expected(await call('/api/appointments', { token: patientToken }), 200).appointments
      .some(appointment => appointment.id === appointmentId));
    assert.ok(expected(await call('/api/doctor/appointments', { token: doctorToken }), 200).appointments
      .some(appointment => appointment.id === appointmentId && appointment.patientName === 'Пациент Сынақ'));
    assert.ok(expected(await call('/api/doctor/patients', { token: doctorToken }), 200).patients
      .some(patient => patient.id === firstPatientId));
  });

  await t.test('record lifecycle, privacy and PDF export', async () => {
    const route = `/api/doctor/appointments/${appointmentId}`;
    const body = { diagnosis: 'Сынақ диагнозы', treatment: 'Сынақ емдеу жоспары', conclusion: 'Сынақ қорытындысы' };
    expected(await call(route + '/record', { method: 'PUT', token: doctorToken, body }), 409);
    expected(await call(route + '/status', { method: 'PATCH', token: doctorToken, body: { status: 'completed' } }), 200);
    expected(await call(route + '/record', { method: 'PUT', token: patientToken, body }), 403);
    const saved = expected(await call(route + '/record', { method: 'PUT', token: doctorToken, body }), 200);
    assert.equal(saved.diagnosis, body.diagnosis);
    const records = expected(await call('/api/medical-records', { token: patientToken }), 200);
    assert.equal(records[0].appointment_id, appointmentId);
    assert.deepEqual(expected(await call('/api/medical-records', { token: otherToken }), 200), []);
    const pdfPath = `/api/medical-records/${appointmentId}/pdf`;
    expected(await call(pdfPath, { token: otherToken }), 404);
    const pdf = await call(pdfPath, { token: patientToken });
    const bytes = expected(pdf, 200);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    assert.ok(bytes.length > 1500);
    expected(await call(route + '/status', { method: 'PATCH', token: doctorToken, body: { status: 'cancelled' } }), 409);
  });

  await t.test('integrations respond safely without provider credentials', async () => {
    expected(await call('/api/map-config'), 200);
    expected(await call('/api/support/replies'), 400);
    const session = 'a'.repeat(64);
    const replies = expected(await call('/api/support/replies', { headers: { 'X-Support-Session': session } }), 200);
    assert.deepEqual(replies.replies, []);
    if (!process.env.GEMINI_API_KEY) {
      expected(await call('/api/gemini/chat', { method: 'POST', body: { message: 'MedCare' } }), 503);
    }
    if (!process.env.TELEGRAM_BOT_TOKEN) {
      expected(await call('/api/support/telegram', { method: 'POST', headers: { 'X-Support-Session': session },
        body: { message: 'MedCare' } }), 503);
    }
  });
});
