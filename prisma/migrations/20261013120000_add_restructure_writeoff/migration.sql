
-- AlterTable
ALTER TABLE `cash_loans` ADD COLUMN `additionalToLoanId` VARCHAR(36) NULL,
    ADD COLUMN `restructuredAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `loan_instalments` ADD COLUMN `supersededAt` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `loan_restructures` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `loanId` VARCHAR(36) NOT NULL,
    `restructuredOn` DATE NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `notes` TEXT NULL,
    `outstandingPrincipal` DECIMAL(14, 2) NOT NULL,
    `outstandingInterest` DECIMAL(14, 2) NOT NULL,
    `outstandingPenalty` DECIMAL(14, 2) NOT NULL,
    `carriedInterest` BOOLEAN NOT NULL,
    `waivedPenalty` DECIMAL(14, 2) NOT NULL,
    `newInterest` DECIMAL(14, 2) NOT NULL,
    `newInstalments` INTEGER NOT NULL,
    `previousSchedule` LONGTEXT NOT NULL,
    `authorisedById` VARCHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `loan_restructures_companyId_loanId_idx`(`companyId`, `loanId`),
    INDEX `loan_restructures_authorisedById_idx`(`authorisedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `loan_write_offs` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `loanId` VARCHAR(36) NOT NULL,
    `writtenOffOn` DATE NOT NULL,
    `outstandingPrincipal` DECIMAL(14, 2) NOT NULL,
    `outstandingInterest` DECIMAL(14, 2) NOT NULL,
    `outstandingPenalty` DECIMAL(14, 2) NOT NULL,
    `totalWrittenOff` DECIMAL(14, 2) NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `notes` TEXT NULL,
    `authorisedById` VARCHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reversedAt` DATETIME(3) NULL,
    `reversedById` VARCHAR(36) NULL,
    `reversalReason` VARCHAR(500) NULL,

    UNIQUE INDEX `loan_write_offs_loanId_key`(`loanId`),
    INDEX `loan_write_offs_authorisedById_idx`(`authorisedById`),
    INDEX `loan_write_offs_reversedById_idx`(`reversedById`),
    UNIQUE INDEX `loan_write_offs_companyId_loanId_key`(`companyId`, `loanId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `cash_loans_companyId_additionalToLoanId_idx` ON `cash_loans`(`companyId`, `additionalToLoanId`);

-- AddForeignKey
ALTER TABLE `cash_loans` ADD CONSTRAINT `cash_loans_companyId_additionalToLoanId_fkey` FOREIGN KEY (`companyId`, `additionalToLoanId`) REFERENCES `cash_loans`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `loan_restructures` ADD CONSTRAINT `loan_restructures_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `loan_restructures` ADD CONSTRAINT `loan_restructures_companyId_loanId_fkey` FOREIGN KEY (`companyId`, `loanId`) REFERENCES `cash_loans`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `loan_restructures` ADD CONSTRAINT `loan_restructures_authorisedById_fkey` FOREIGN KEY (`authorisedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `loan_write_offs` ADD CONSTRAINT `loan_write_offs_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `loan_write_offs` ADD CONSTRAINT `loan_write_offs_companyId_loanId_fkey` FOREIGN KEY (`companyId`, `loanId`) REFERENCES `cash_loans`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `loan_write_offs` ADD CONSTRAINT `loan_write_offs_authorisedById_fkey` FOREIGN KEY (`authorisedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `loan_write_offs` ADD CONSTRAINT `loan_write_offs_reversedById_fkey` FOREIGN KEY (`reversedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

