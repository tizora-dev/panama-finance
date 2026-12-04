-- AlterTable
ALTER TABLE `payments` ADD COLUMN `carryForward` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `decidedAt` DATETIME(3) NULL,
    ADD COLUMN `decidedById` VARCHAR(36) NULL,
    ADD COLUMN `decisionNote` VARCHAR(500) NULL,
    ADD COLUMN `firstInstalment` INTEGER NULL,
    MODIFY `status` ENUM('PENDING', 'CONFIRMED', 'REVERSED', 'BOUNCED') NOT NULL DEFAULT 'CONFIRMED';

-- CreateIndex
CREATE INDEX `payments_decidedById_idx` ON `payments`(`decidedById`);

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_decidedById_fkey` FOREIGN KEY (`decidedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

