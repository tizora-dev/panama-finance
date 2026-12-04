-- CreateTable
CREATE TABLE `attachments` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `kind` ENUM('LOAN_DOCUMENT', 'PAYMENT_PROOF') NOT NULL,
    `loanId` VARCHAR(36) NULL,
    `paymentId` VARCHAR(36) NULL,
    `label` VARCHAR(60) NOT NULL,
    `fileName` VARCHAR(200) NOT NULL,
    `storedName` VARCHAR(120) NOT NULL,
    `mimeType` VARCHAR(60) NOT NULL,
    `sizeBytes` INTEGER NOT NULL,
    `note` VARCHAR(300) NULL,
    `uploadedById` VARCHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `removedAt` DATETIME(3) NULL,
    `removedById` VARCHAR(36) NULL,

    UNIQUE INDEX `attachments_storedName_key`(`storedName`),
    INDEX `attachments_loanId_idx`(`loanId`),
    INDEX `attachments_paymentId_idx`(`paymentId`),
    INDEX `attachments_companyId_kind_idx`(`companyId`, `kind`),
    INDEX `attachments_uploadedById_idx`(`uploadedById`),
    INDEX `attachments_removedById_idx`(`removedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `attachments` ADD CONSTRAINT `attachments_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attachments` ADD CONSTRAINT `attachments_loanId_fkey` FOREIGN KEY (`loanId`) REFERENCES `cash_loans`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attachments` ADD CONSTRAINT `attachments_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `payments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attachments` ADD CONSTRAINT `attachments_uploadedById_fkey` FOREIGN KEY (`uploadedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attachments` ADD CONSTRAINT `attachments_removedById_fkey` FOREIGN KEY (`removedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

