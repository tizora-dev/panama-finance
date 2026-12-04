-- AlterTable
ALTER TABLE `cash_loans` ADD COLUMN `penaltyCustom` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `penaltyCustomFixed` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `penaltyCustomGrace` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `penaltyCustomMax` DECIMAL(14, 2) NULL,
    ADD COLUMN `penaltyCustomMode` ENUM('ONE_TIME_FIXED', 'ONE_TIME_PERCENT', 'DAILY_FIXED', 'DAILY_PERCENT') NULL,
    ADD COLUMN `penaltyCustomOn` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `penaltyCustomPercent` DECIMAL(7, 3) NOT NULL DEFAULT 0,
    ADD COLUMN `penaltyCustomReason` VARCHAR(500) NULL;

