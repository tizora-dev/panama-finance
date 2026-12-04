
-- CreateTable
CREATE TABLE `customer_assignments` (
    `id` VARCHAR(36) NOT NULL,
    `companyId` VARCHAR(36) NOT NULL,
    `customerId` VARCHAR(36) NOT NULL,
    `agentId` VARCHAR(36) NOT NULL,
    `assignedById` VARCHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `endedAt` DATETIME(3) NULL,

    INDEX `customer_assignments_companyId_customerId_idx`(`companyId`, `customerId`),
    INDEX `customer_assignments_agentId_companyId_endedAt_idx`(`agentId`, `companyId`, `endedAt`),
    INDEX `customer_assignments_assignedById_idx`(`assignedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `customer_assignments` ADD CONSTRAINT `customer_assignments_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_assignments` ADD CONSTRAINT `customer_assignments_companyId_customerId_fkey` FOREIGN KEY (`companyId`, `customerId`) REFERENCES `customers`(`companyId`, `id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_assignments` ADD CONSTRAINT `customer_assignments_agentId_companyId_fkey` FOREIGN KEY (`agentId`, `companyId`) REFERENCES `company_memberships`(`userId`, `companyId`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_assignments` ADD CONSTRAINT `customer_assignments_assignedById_fkey` FOREIGN KEY (`assignedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

