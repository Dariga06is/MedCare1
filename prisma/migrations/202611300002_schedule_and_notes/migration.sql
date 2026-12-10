ALTER TABLE "doctors" ADD COLUMN "schedule_configured" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "appointments" ADD COLUMN "note" TEXT;
UPDATE "doctors" SET "schedule_configured" = true
WHERE EXISTS (SELECT 1 FROM "work_slots" WHERE "work_slots"."doctor_id" = "doctors"."id");
