-- Undoes this migration. Prisma never runs this file by itself:
--   npx prisma db execute --file prisma/migrations/20261226120000_admin_username/down.sql
-- Only the usernames are lost. The accounts, passwords, roles and audit log stay, and admins log in by email again
-- with the code from before this change. An admin who was made with only a username has no email to log in with.
BEGIN;
ALTER TABLE "User" DROP COLUMN "adminUsername";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261226120000_admin_username';
COMMIT;
