-- CreateTable
CREATE TABLE `penalty_rules` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `mode` ENUM('ONE_TIME_FIXED', 'ONE_TIME_PERCENT', 'DAILY_FIXED', 'DAILY_PERCENT') NOT NULL DEFAULT 'ONE_TIME_FIXED',
    `fixedAmount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `percentRate` DECIMAL(7, 3) NOT NULL DEFAULT 0,
    `graceDays` INTEGER NOT NULL DEFAULT 0,
    `maxPerInstalment` DECIMAL(14, 2) NULL,
    `appliesFrom` DATE NOT NULL,
    `lastRunOn` DATE NULL,
    `updatedById` VARCHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `penalty_rules_companyId_key`(`companyId`),
    INDEX `penalty_rules_updatedById_idx`(`updatedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `penalty_entries` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `loanId` VARCHAR(36) NOT NULL,
    `instalmentId` VARCHAR(36) NOT NULL,
    `type` ENUM('ACCRUED', 'WAIVED') NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `reason` VARCHAR(500) NULL,
    `createdById` VARCHAR(36) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `penalty_entries_companyId_loanId_idx`(`companyId`, `loanId`),
    INDEX `penalty_entries_companyId_instalmentId_idx`(`companyId`, `instalmentId`),
    INDEX `penalty_entries_createdById_idx`(`createdById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `penalty_rules` ADD CONSTRAINT `penalty_rules_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `penalty_rules` ADD CONSTRAINT `penalty_rules_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `penalty_entries` ADD CONSTRAINT `penalty_entries_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `penalty_entries` ADD CONSTRAINT `penalty_entries_companyId_loanId_fkey` FOREIGN KEY (`companyId`, `loanId`) REFERENCES `cash_loans`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `penalty_entries` ADD CONSTRAINT `penalty_entries_companyId_instalmentId_fkey` FOREIGN KEY (`companyId`, `instalmentId`) REFERENCES `loan_instalments`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `penalty_entries` ADD CONSTRAINT `penalty_entries_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
