-- How the person who referred the customer is related to them (father, friend, aunt's son ...).
ALTER TABLE `customers` ADD COLUMN `referenceRelation` VARCHAR(100) NULL;
