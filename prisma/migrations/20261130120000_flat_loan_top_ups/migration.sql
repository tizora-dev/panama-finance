-- AlterTable
ALTER TABLE `loan_top_ups`
    ADD COLUMN `interestType` ENUM('FIXED_AMOUNT', 'PERCENT_OF_LOAN') NULL,
    ADD COLUMN `interestAmount` DECIMAL(14, 2) NULL,
    ADD COLUMN `balanceBefore` DECIMAL(14, 2) NULL,
    ADD COLUMN `instalmentsLeft` INTEGER NULL;
