-- AlterTable
ALTER TABLE `companies` ADD COLUMN `notificationsSyncedAt` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `notifications` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `type` ENUM('PAYMENT_DUE', 'PAYMENT_OVERDUE', 'MULTIPLE_MISSED', 'LOAN_MATURITY', 'PENDING_APPROVAL', 'FOLLOW_UP') NOT NULL,
    `key` VARCHAR(120) NOT NULL,
    `title` VARCHAR(150) NOT NULL,
    `body` VARCHAR(500) NOT NULL,
    `customerId` VARCHAR(36) NULL,
    `loanId` VARCHAR(36) NULL,
    `paymentId` VARCHAR(36) NULL,
    `relatedDate` DATE NULL,
    `resolvedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `notifications_companyId_resolvedAt_createdAt_idx`(`companyId`, `resolvedAt`, `createdAt`),
    INDEX `notifications_customerId_idx`(`customerId`),
    UNIQUE INDEX `notifications_companyId_key_key`(`companyId`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_reads` (
    `id` VARCHAR(36) NOT NULL,
    `notificationId` VARCHAR(36) NOT NULL,
    `userId` VARCHAR(36) NOT NULL,
    `readAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notification_reads_userId_idx`(`userId`),
    UNIQUE INDEX `notification_reads_notificationId_userId_key`(`notificationId`, `userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notification_reads` ADD CONSTRAINT `notification_reads_notificationId_fkey` FOREIGN KEY (`notificationId`) REFERENCES `notifications`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notification_reads` ADD CONSTRAINT `notification_reads_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

