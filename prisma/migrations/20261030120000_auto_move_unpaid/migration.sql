-- A loan can move the unpaid part of a part-paid instalment to the next instalment by itself once the
-- due date has passed. Such a move has no payment, so carry-forward rows may now have no payment.
ALTER TABLE `cash_loans` ADD COLUMN `autoMoveUnpaid` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `instalment_carry_forwards` MODIFY `paymentId` VARCHAR(36) NULL;
