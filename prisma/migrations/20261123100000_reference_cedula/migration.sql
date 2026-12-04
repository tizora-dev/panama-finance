-- The Cédula (national ID) number of the person who referred the customer, so an existing customer can be looked up.
ALTER TABLE `customers` ADD COLUMN `referenceIdentification` VARCHAR(200) NULL;
