-- Settlement: an unpaid loan is closed for one agreed figure, which becomes a new loan.
ALTER TABLE `cash_loans` MODIFY `status` ENUM('ACTIVE', 'COMPLETED', 'OVERDUE', 'RESTRUCTURED', 'CLOSED', 'WRITTEN_OFF', 'SETTLED') NOT NULL DEFAULT 'ACTIVE';

CREATE TABLE `loan_settlements` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `oldLoanId` VARCHAR(36) NOT NULL,
    `newLoanId` VARCHAR(36) NOT NULL,
    `settledOn` DATE NOT NULL,
    `outstandingPrincipal` DECIMAL(14, 2) NOT NULL,
    `outstandingInterest` DECIMAL(14, 2) NOT NULL,
    `outstandingPenalty` DECIMAL(14, 2) NOT NULL,
    `agreedAmount` DECIMAL(14, 2) NOT NULL,
    `waivedAmount` DECIMAL(14, 2) NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `authorisedById` VARCHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `loan_settlements_companyId_oldLoanId_key`(`companyId`, `oldLoanId`),
    UNIQUE INDEX `loan_settlements_companyId_newLoanId_key`(`companyId`, `newLoanId`),
    INDEX `loan_settlements_authorisedById_idx`(`authorisedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `loan_settlements` ADD CONSTRAINT `loan_settlements_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `loan_settlements` ADD CONSTRAINT `loan_settlements_companyId_oldLoanId_fkey` FOREIGN KEY (`companyId`, `oldLoanId`) REFERENCES `cash_loans`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `loan_settlements` ADD CONSTRAINT `loan_settlements_companyId_newLoanId_fkey` FOREIGN KEY (`companyId`, `newLoanId`) REFERENCES `cash_loans`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `loan_settlements` ADD CONSTRAINT `loan_settlements_authorisedById_fkey` FOREIGN KEY (`authorisedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
