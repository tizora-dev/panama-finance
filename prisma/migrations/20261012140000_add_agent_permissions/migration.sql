
-- AlterTable
ALTER TABLE `company_memberships` ADD COLUMN `canAddCustomers` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `canEditCustomers` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `canEnterPayments` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `canUseCollections` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `canViewPayments` BOOLEAN NOT NULL DEFAULT true;

