-- Interest the Owner does not charge on an early payment, kept so a reversal can bring it back.
ALTER TABLE `loan_instalments`
  ADD COLUMN `interestWaived` DECIMAL(14,2) NOT NULL DEFAULT 0;

ALTER TABLE `payment_allocations`
  ADD COLUMN `interestWaived` DECIMAL(14,2) NOT NULL DEFAULT 0;
