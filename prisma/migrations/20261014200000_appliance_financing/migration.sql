-- AlterTable
ALTER TABLE `cash_loans` ADD COLUMN `applianceCategory` VARCHAR(100) NULL,
    ADD COLUMN `applianceName` VARCHAR(150) NULL,
    ADD COLUMN `deliveryDate` DATE NULL,
    ADD COLUMN `deliveryNotes` VARCHAR(500) NULL,
    ADD COLUMN `downPayment` DECIMAL(14, 2) NULL,
    ADD COLUMN `kind` ENUM('CASH', 'APPLIANCE') NOT NULL DEFAULT 'CASH',
    ADD COLUMN `salePrice` DECIMAL(14, 2) NULL,
    ADD COLUMN `serialNumber` VARCHAR(100) NULL;

