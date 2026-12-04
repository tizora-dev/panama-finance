-- AlterTable
ALTER TABLE `notifications` ADD COLUMN `userId` VARCHAR(36) NULL,
    MODIFY `type` ENUM('PAYMENT_DUE', 'PAYMENT_OVERDUE', 'MULTIPLE_MISSED', 'LOAN_MATURITY', 'PENDING_APPROVAL', 'FOLLOW_UP', 'PAYMENT_CONFIRMED', 'PAYMENT_REJECTED') NOT NULL;

-- CreateTable
CREATE TABLE `follow_ups` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `customerId` VARCHAR(36) NOT NULL,
    `assignedToId` VARCHAR(36) NOT NULL,
    `dueDate` DATE NOT NULL,
    `note` VARCHAR(500) NOT NULL,
    `status` ENUM('OPEN', 'DONE', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
    `outcome` VARCHAR(500) NULL,
    `createdById` VARCHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completedAt` DATETIME(3) NULL,
    `completedById` VARCHAR(36) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `follow_ups_companyId_status_dueDate_idx`(`companyId`, `status`, `dueDate`),
    INDEX `follow_ups_customerId_idx`(`customerId`),
    INDEX `follow_ups_assignedToId_idx`(`assignedToId`),
    INDEX `follow_ups_createdById_idx`(`createdById`),
    INDEX `follow_ups_completedById_idx`(`completedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_settings` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `dueDaysAhead` INTEGER NOT NULL DEFAULT 3,
    `missedThreshold` INTEGER NOT NULL DEFAULT 2,
    `maturityDaysAhead` INTEGER NOT NULL DEFAULT 7,
    `dueEnabled` BOOLEAN NOT NULL DEFAULT true,
    `overdueEnabled` BOOLEAN NOT NULL DEFAULT true,
    `missedEnabled` BOOLEAN NOT NULL DEFAULT true,
    `maturityEnabled` BOOLEAN NOT NULL DEFAULT true,
    `pendingEnabled` BOOLEAN NOT NULL DEFAULT true,
    `followUpEnabled` BOOLEAN NOT NULL DEFAULT true,
    `decisionEnabled` BOOLEAN NOT NULL DEFAULT true,
    `updatedById` VARCHAR(36) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `notification_settings_companyId_key`(`companyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `notifications_userId_idx` ON `notifications`(`userId`);

-- AddForeignKey
ALTER TABLE `follow_ups` ADD CONSTRAINT `follow_ups_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `follow_ups` ADD CONSTRAINT `follow_ups_companyId_customerId_fkey` FOREIGN KEY (`companyId`, `customerId`) REFERENCES `customers`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `follow_ups` ADD CONSTRAINT `follow_ups_assignedToId_fkey` FOREIGN KEY (`assignedToId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `follow_ups` ADD CONSTRAINT `follow_ups_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `follow_ups` ADD CONSTRAINT `follow_ups_completedById_fkey` FOREIGN KEY (`completedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notification_settings` ADD CONSTRAINT `notification_settings_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

