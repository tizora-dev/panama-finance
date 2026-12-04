
-- CreateTable
CREATE TABLE `cash_loans` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `customerId` VARCHAR(36) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `principal` DECIMAL(14, 2) NOT NULL,
    `disbursementDate` DATE NOT NULL,
    `disbursementMethod` ENUM('CASH', 'BANK_TRANSFER', 'ONLINE', 'CHEQUE') NOT NULL,
    `disbursementReference` VARCHAR(100) NULL,
    `interestType` ENUM('FIXED_AMOUNT', 'PERCENT_OF_LOAN') NOT NULL,
    `interestRate` DECIMAL(7, 3) NULL,
    `interestAmount` DECIMAL(14, 2) NOT NULL,
    `totalPayable` DECIMAL(14, 2) NOT NULL,
    `numberOfInstalments` INTEGER NOT NULL,
    `instalmentAmount` DECIMAL(14, 2) NOT NULL,
    `frequency` ENUM('MONTHLY', 'TWICE_MONTHLY', 'CUSTOM') NOT NULL,
    `payDay1` INTEGER NULL,
    `payDay2` INTEGER NULL,
    `firstDueDate` DATE NOT NULL,
    `status` ENUM('ACTIVE', 'COMPLETED', 'OVERDUE', 'RESTRUCTURED', 'CLOSED', 'WRITTEN_OFF') NOT NULL DEFAULT 'ACTIVE',
    `notes` TEXT NULL,
    `closedAt` DATETIME(3) NULL,
    `closeReason` VARCHAR(500) NULL,
    `createdById` VARCHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `cash_loans_companyId_status_idx`(`companyId`, `status`),
    INDEX `cash_loans_companyId_customerId_idx`(`companyId`, `customerId`),
    INDEX `cash_loans_createdById_idx`(`createdById`),
    UNIQUE INDEX `cash_loans_companyId_id_key`(`companyId`, `id`),
    UNIQUE INDEX `cash_loans_companyId_code_key`(`companyId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `loan_instalments` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `loanId` VARCHAR(36) NOT NULL,
    `number` INTEGER NOT NULL,
    `dueDate` DATE NOT NULL,
    `principalDue` DECIMAL(14, 2) NOT NULL,
    `interestDue` DECIMAL(14, 2) NOT NULL,
    `expectedAmount` DECIMAL(14, 2) NOT NULL,
    `amountReceived` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `penalty` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `loan_instalments_companyId_dueDate_idx`(`companyId`, `dueDate`),
    UNIQUE INDEX `loan_instalments_loanId_number_key`(`loanId`, `number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `cash_loans` ADD CONSTRAINT `cash_loans_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cash_loans` ADD CONSTRAINT `cash_loans_companyId_customerId_fkey` FOREIGN KEY (`companyId`, `customerId`) REFERENCES `customers`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cash_loans` ADD CONSTRAINT `cash_loans_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `loan_instalments` ADD CONSTRAINT `loan_instalments_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `loan_instalments` ADD CONSTRAINT `loan_instalments_companyId_loanId_fkey` FOREIGN KEY (`companyId`, `loanId`) REFERENCES `cash_loans`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

