-- Adds one empty column. No existing row changes.
ALTER TABLE "Invoice" ADD COLUMN "paidAt" TIMESTAMP(3);
