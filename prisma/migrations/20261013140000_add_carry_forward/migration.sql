
-- AlterTable
ALTER TABLE `penalty_entries` MODIFY `type` ENUM('ACCRUED', 'WAIVED', 'CARRIED') NOT NULL;

-- CreateTable
CREATE TABLE `instalment_carry_forwards` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `loanId` VARCHAR(36) NOT NULL,
    `paymentId` VARCHAR(36) NOT NULL,
    `fromInstalmentId` VARCHAR(36) NOT NULL,
    `toInstalmentId` VARCHAR(36) NOT NULL,
    `principal` DECIMAL(14, 2) NOT NULL,
    `interest` DECIMAL(14, 2) NOT NULL,
    `penalty` DECIMAL(14, 2) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reversedAt` DATETIME(3) NULL,

    INDEX `instalment_carry_forwards_companyId_loanId_idx`(`companyId`, `loanId`),
    INDEX `instalment_carry_forwards_companyId_paymentId_idx`(`companyId`, `paymentId`),
    INDEX `instalment_carry_forwards_companyId_fromInstalmentId_idx`(`companyId`, `fromInstalmentId`),
    INDEX `instalment_carry_forwards_companyId_toInstalmentId_idx`(`companyId`, `toInstalmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `instalment_carry_forwards` ADD CONSTRAINT `instalment_carry_forwards_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `instalment_carry_forwards` ADD CONSTRAINT `instalment_carry_forwards_companyId_loanId_fkey` FOREIGN KEY (`companyId`, `loanId`) REFERENCES `cash_loans`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `instalment_carry_forwards` ADD CONSTRAINT `instalment_carry_forwards_companyId_paymentId_fkey` FOREIGN KEY (`companyId`, `paymentId`) REFERENCES `payments`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `instalment_carry_forwards` ADD CONSTRAINT `instalment_carry_forwards_companyId_fromInstalmentId_fkey` FOREIGN KEY (`companyId`, `fromInstalmentId`) REFERENCES `loan_instalments`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `instalment_carry_forwards` ADD CONSTRAINT `instalment_carry_forwards_companyId_toInstalmentId_fkey` FOREIGN KEY (`companyId`, `toInstalmentId`) REFERENCES `loan_instalments`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

