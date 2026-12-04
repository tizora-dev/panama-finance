-- More money given on a running reducing-balance loan (a top-up). One row per top-up.
CREATE TABLE `loan_top_ups` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `loanId` VARCHAR(36) NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `givenOn` DATE NOT NULL,
    `method` ENUM('CASH', 'BANK_TRANSFER', 'ONLINE', 'CHEQUE') NOT NULL,
    `reference` VARCHAR(100) NULL,
    `note` VARCHAR(500) NULL,
    `fromInstalment` INTEGER NOT NULL,
    `createdById` VARCHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `loan_top_ups_companyId_loanId_idx`(`companyId`, `loanId`),
    INDEX `loan_top_ups_createdById_idx`(`createdById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `loan_top_ups` ADD CONSTRAINT `loan_top_ups_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `loan_top_ups` ADD CONSTRAINT `loan_top_ups_companyId_loanId_fkey` FOREIGN KEY (`companyId`, `loanId`) REFERENCES `cash_loans`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `loan_top_ups` ADD CONSTRAINT `loan_top_ups_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
