-- AlterTable
ALTER TABLE `cash_loans` ADD COLUMN `isExisting` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `penaltyFrom` DATE NULL;

-- AlterTable
ALTER TABLE `company_memberships` ADD COLUMN `canAddExistingLoans` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `payments` ADD COLUMN `isOpening` BOOLEAN NOT NULL DEFAULT false;

