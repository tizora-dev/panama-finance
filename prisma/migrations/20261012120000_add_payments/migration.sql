
-- AlterTable
ALTER TABLE `loan_instalments` ADD COLUMN `interestPaid` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `penaltyPaid` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `principalPaid` DECIMAL(14, 2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE `payments` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `customerId` VARCHAR(36) NOT NULL,
    `cashLoanId` VARCHAR(36) NOT NULL,
    `receiptNumber` VARCHAR(20) NOT NULL,
    `paidAt` DATETIME(3) NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `method` ENUM('CASH', 'BANK_TRANSFER', 'ONLINE', 'CHEQUE') NOT NULL,
    `reference` VARCHAR(100) NULL,
    `collectedById` VARCHAR(36) NOT NULL,
    `enteredById` VARCHAR(36) NOT NULL,
    `notes` TEXT NULL,
    `status` ENUM('CONFIRMED', 'REVERSED') NOT NULL DEFAULT 'CONFIRMED',
    `reversedAt` DATETIME(3) NULL,
    `reversedById` VARCHAR(36) NULL,
    `reversalReason` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `payments_companyId_paidAt_idx`(`companyId`, `paidAt`),
    INDEX `payments_companyId_cashLoanId_idx`(`companyId`, `cashLoanId`),
    INDEX `payments_companyId_customerId_idx`(`companyId`, `customerId`),
    INDEX `payments_collectedById_idx`(`collectedById`),
    INDEX `payments_enteredById_idx`(`enteredById`),
    INDEX `payments_reversedById_idx`(`reversedById`),
    UNIQUE INDEX `payments_companyId_id_key`(`companyId`, `id`),
    UNIQUE INDEX `payments_companyId_receiptNumber_key`(`companyId`, `receiptNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_allocations` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `paymentId` VARCHAR(36) NOT NULL,
    `instalmentId` VARCHAR(36) NOT NULL,
    `penalty` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `interest` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `principal` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `payment_allocations_companyId_paymentId_idx`(`companyId`, `paymentId`),
    INDEX `payment_allocations_companyId_instalmentId_idx`(`companyId`, `instalmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `loan_instalments_companyId_id_key` ON `loan_instalments`(`companyId`, `id`);

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_companyId_customerId_fkey` FOREIGN KEY (`companyId`, `customerId`) REFERENCES `customers`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_companyId_cashLoanId_fkey` FOREIGN KEY (`companyId`, `cashLoanId`) REFERENCES `cash_loans`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_collectedById_fkey` FOREIGN KEY (`collectedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_enteredById_fkey` FOREIGN KEY (`enteredById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_reversedById_fkey` FOREIGN KEY (`reversedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_allocations` ADD CONSTRAINT `payment_allocations_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_allocations` ADD CONSTRAINT `payment_allocations_companyId_paymentId_fkey` FOREIGN KEY (`companyId`, `paymentId`) REFERENCES `payments`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_allocations` ADD CONSTRAINT `payment_allocations_companyId_instalmentId_fkey` FOREIGN KEY (`companyId`, `instalmentId`) REFERENCES `loan_instalments`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

