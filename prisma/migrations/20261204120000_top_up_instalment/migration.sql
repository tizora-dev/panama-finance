-- A top-up can change the instalment amount from then on. Empty: the instalment did not change.
ALTER TABLE `loan_top_ups`
  ADD COLUMN `instalmentAmount` DECIMAL(14, 2) NULL;
