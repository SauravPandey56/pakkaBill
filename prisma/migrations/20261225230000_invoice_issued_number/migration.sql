-- The number an invoice was last issued under, so that the free limit can tell when it goes out under another.
ALTER TABLE "Invoice" ADD COLUMN "issuedNumber" VARCHAR(16);

-- Invoices that are already out keep the number they have.
UPDATE "Invoice" SET "issuedNumber" = "number" WHERE "status" IN ('ISSUED', 'PAID');
