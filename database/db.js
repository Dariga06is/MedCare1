import 'dotenv/config';
import { AsyncLocalStorage } from 'node:async_hooks';
import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();
const transaction = new AsyncLocalStorage();
const client = () => transaction.getStore() ?? prisma;

export default {
  prepare(statement) {
    let parameter = 0;
    const sql = statement.replace(/\?/g, () => '$' + ++parameter);
    const rows = (...values) => client().$queryRawUnsafe(sql, ...values);
    return {
      all: rows,
      async get(...values) { return (await rows(...values))[0]; },
      async run(...values) {
        if (/^\s*INSERT\s+INTO\s+(users|patients|doctors|appointments|clinics)\b/i.test(sql)) {
          const [row] = await client().$queryRawUnsafe(sql + ' RETURNING id', ...values);
          return { changes: 1, lastInsertRowid: row.id };
        }
        return { changes: await client().$executeRawUnsafe(sql, ...values) };
      },
    };
  },
  transaction(callback) {
    return () => prisma.$transaction(tx => transaction.run(tx, callback));
  },
};
