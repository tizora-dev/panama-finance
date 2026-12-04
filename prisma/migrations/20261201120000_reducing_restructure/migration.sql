-- AlterTable
ALTER TABLE `loan_restructures`
    ADD COLUMN `fromInstalment` INTEGER NULL,
    ADD COLUMN `instalmentAmount` DECIMAL(14, 2) NULL,
    ADD COLUMN `frequency` ENUM('MONTHLY', 'TWICE_MONTHLY', 'WEEKLY', 'FORTNIGHTLY', 'CUSTOM') NULL,
    ADD COLUMN `firstDueDate` DATE NULL,
    ADD COLUMN `payDay1` INTEGER NULL,
    ADD COLUMN `payDay2` INTEGER NULL;
