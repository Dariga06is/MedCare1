import { readFile } from 'node:fs/promises';
import { prisma } from '../database/db.js';

const catalog = JSON.parse(
  await readFile(
    new URL('../data/astana-clinics.json', import.meta.url),
    'utf8'
  )
);

let added = 0;
let linked = 0;
let skipped = 0;

try {
  await prisma.$transaction(async tx => {
    for (const item of catalog) {
      const { specialties, ...clinic } = item;

      if (
        !clinic.name ||
        clinic.latitude < 51 ||
        clinic.latitude > 51.30 ||
        clinic.longitude < 71.20 ||
        clinic.longitude > 71.70
      ) {
        skipped++;
        continue;
      }

      let existing = await tx.clinics.findFirst({
        where: {
          name: {
            equals: clinic.name,
            mode: 'insensitive'
          },
          latitude: {
            gte: clinic.latitude - 0.001,
            lte: clinic.latitude + 0.001
          },
          longitude: {
            gte: clinic.longitude - 0.001,
            lte: clinic.longitude + 0.001
          }
        }
      });

      if (!existing) {
        existing = await tx.clinics.create({
          data: clinic
        });
        added++;
      }

      for (const specialty of specialties) {
        const result = await tx.clinic_specialties.createMany({
          data: [{
            clinic_id: existing.id,
            specialty
          }],
          skipDuplicates: true
        });

        linked += result.count;
      }
    }
  }, { timeout: 120000 });

  console.log('Added clinics:', added);
  console.log('Specialty links:', linked);
  console.log('Skipped:', skipped);
  console.log('Total clinics:', await prisma.clinics.count());

} finally {
  await prisma.$disconnect();
}