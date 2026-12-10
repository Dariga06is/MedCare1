import { readFile } from 'node:fs/promises';
import { prisma } from '../database/db.js';

const catalog = JSON.parse(await readFile(new URL('../data/catalog.json', import.meta.url), 'utf8'));
try {
  await prisma.$transaction(async tx => {
    if (await tx.clinics.count()) throw new Error('Клиникалар кестесінде дерек бар.');
    for (const { specialties, ...clinic } of catalog) {
      await tx.clinics.create({ data: { ...clinic, specialties: {
        create: specialties.map(specialty => ({ specialty })),
      } } });
    }
  });
  console.log('Клиникалар каталогы жүктелді.');
} finally {
  await prisma.$disconnect();
}
