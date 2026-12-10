import { prisma } from './db.js';

export const pool = {
  async query(sql, values = []) {
    return { rows: await prisma.$queryRawUnsafe(sql, ...values) };
  },
};
