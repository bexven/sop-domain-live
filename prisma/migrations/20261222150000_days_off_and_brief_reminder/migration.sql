-- Days off (Friday to start with) and holidays: automatic due dates skip them.
ALTER TABLE "Settings" ADD COLUMN "weeklyOffDays" INTEGER[] DEFAULT ARRAY[5]::INTEGER[];
ALTER TABLE "Settings" ADD COLUMN "holidays" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- "Write the brief" reminder. Products that already wait count as reminded, so nobody gets a pile of alerts on the day of the update.
ALTER TABLE "Product" ADD COLUMN "briefReminderAt" TIMESTAMP(3);
UPDATE "Product" SET "briefReminderAt" = CURRENT_TIMESTAMP;
