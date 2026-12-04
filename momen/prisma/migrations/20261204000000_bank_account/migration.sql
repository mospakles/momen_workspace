-- Momen Clothings' bank account on invoices. Fills these in only where they are missing or blank,
-- so anything already typed under Business details is kept.
INSERT INTO "Setting" ("key", "value") VALUES
  ('bankName', 'Moniepoint'),
  ('accountName', 'MOMEN CLOTHINGS'),
  ('accountNumber', '8147441749')
ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value" WHERE "Setting"."value" = '';
