-- CodeGama Digital Wallet Seed Data
-- Default demo password for both seeded users: Password@123
-- Password hash generated with bcryptjs (10 salt rounds).

USE codegama_wallet;

-- 1. Seed Users (idempotent)
INSERT INTO users (name, email, country, password_hash)
VALUES
  ('Alice Sharma', 'alice@codegama.test', 'IN', '$2a$10$yvbq0JVjx4Wk2.wb2xlNYOgxNaRPyo.r9Sg/d8mfDujT7ZLHbImMy'),
  ('Bob Verma',    'bob@codegama.test',   'IN', '$2a$10$yvbq0JVjx4Wk2.wb2xlNYOgxNaRPyo.r9Sg/d8mfDujT7ZLHbImMy')
ON DUPLICATE KEY UPDATE
  name = VALUES(name);

-- 2. Seed INR Wallets (idempotent; preserves existing balance if re-run)
INSERT IGNORE INTO wallets (user_id, currency, balance)
SELECT id, 'INR', 150000.0000 FROM users WHERE email = 'alice@codegama.test';

INSERT IGNORE INTO wallets (user_id, currency, balance)
SELECT id, 'INR', 75000.0000 FROM users WHERE email = 'bob@codegama.test';

-- 3. Seed Opening DEPOSIT Ledger Entries matching initial balances (idempotent via reference_key)
INSERT INTO transactions
  (wallet_id, counterparty_wallet_id, tx_type, amount, currency, inr_equivalent, fx_rate_to_inr, reference_key, status, note)
SELECT w.id, NULL, 'DEPOSIT', 150000.0000, 'INR', 150000.0000, 1.000000, 'seed-alice-opening-inr', 'COMPLETED', 'Initial seeded INR wallet balance'
FROM wallets w
INNER JOIN users u ON u.id = w.user_id
WHERE u.email = 'alice@codegama.test'
  AND NOT EXISTS (SELECT 1 FROM transactions WHERE reference_key = 'seed-alice-opening-inr');

INSERT INTO transactions
  (wallet_id, counterparty_wallet_id, tx_type, amount, currency, inr_equivalent, fx_rate_to_inr, reference_key, status, note)
SELECT w.id, NULL, 'DEPOSIT', 75000.0000, 'INR', 75000.0000, 1.000000, 'seed-bob-opening-inr', 'COMPLETED', 'Initial seeded INR wallet balance'
FROM wallets w
INNER JOIN users u ON u.id = w.user_id
WHERE u.email = 'bob@codegama.test'
  AND NOT EXISTS (SELECT 1 FROM transactions WHERE reference_key = 'seed-bob-opening-inr');
