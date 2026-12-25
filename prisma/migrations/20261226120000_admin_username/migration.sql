-- What an admin logs in with instead of an email. Adds one empty column: no existing row changes.
ALTER TABLE "User" ADD COLUMN "adminUsername" VARCHAR(32);
CREATE UNIQUE INDEX "User_adminUsername_key" ON "User"("adminUsername");

-- Only an admin can have one. It has no @, so it can never be taken for an email address.
ALTER TABLE "User" ADD CONSTRAINT "User_adminUsername_valid"
  CHECK ("adminUsername" IS NULL OR ("role" = 'ADMIN' AND "adminUsername" ~ '^[a-z][a-z0-9._-]{3,31}$'));
