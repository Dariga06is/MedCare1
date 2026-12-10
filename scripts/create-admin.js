import bcrypt from 'bcryptjs';
import { prisma } from '../database/db.js';

const [emailArg, ...nameParts] = process.argv.slice(2);
const email = (emailArg || '').trim().toLowerCase();
const name = nameParts.join(' ').trim();
const password = process.env.MEDCARE_ADMIN_PASSWORD;
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !password || password.length < 12 || Buffer.byteLength(password) > 72 || !name) {
  throw new Error('MEDCARE_ADMIN_PASSWORD (12+ таңба) орнатыңыз және email мен аты-жөнін беріңіз.');
}
try {
  await prisma.users.create({
    data: { email, full_name: name, password_hash: await bcrypt.hash(password, 12), role: 'admin' },
  });
  console.log('Әкімші аккаунты құрылды.');
} finally {
  await prisma.$disconnect();
}
