import { DatabaseSync } from 'node:sqlite';
import { prisma } from '../database/db.js';

const source = process.argv[2];
const catalogOnly = process.argv.includes('--catalog-only');
if (!source || source.startsWith('--')) {
  throw new Error('Қолдану: npm run import:sqlite -- ./legacy/database/medcare.db [--catalog-only]');
}

const tables = catalogOnly ? ['clinics', 'clinic_specialties'] :
  ['users', 'clinics', 'doctors', 'patients', 'appointments', 'reviews', 'clinic_specialties'];
const sqlite = new DatabaseSync(source, { readOnly: true });
try {
  const data = Object.fromEntries(tables.map(table => [table, sqlite.prepare('SELECT * FROM ' + table).all()]));
  const violations = sqlite.prepare('PRAGMA foreign_key_check').all();
  if (violations.length) throw new Error('SQLite байланыстарында қате бар. Бастапқы базаны тексеріңіз.');
  await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(92312::bigint)`;
    for (const table of tables) {
      if (await tx[table].count()) {
        throw new Error(`PostgreSQL кестесінде дерек бар: ${table}. Импорт үшін бос база қажет.`);
      }
      if (data[table].length) await tx[table].createMany({ data: data[table] });
      if (table !== 'clinic_specialties') {
        await tx.$queryRawUnsafe(
          `SELECT setval(pg_get_serial_sequence($1, 'id'), GREATEST(COALESCE(MAX(id),0), 1), COUNT(*) > 0) FROM "${table}"`,
          table,
        );
      }
    }
  }, { timeout: 60000 });
  for (const table of tables) console.log(table, data[table].length);
} finally {
  sqlite.close();
  await prisma.$disconnect();
}
