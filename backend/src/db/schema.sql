-- CodeGama Digital Wallet Schema (MySQL 8.0+ / InnoDB)
-- Default currency: INR | Supported: INR, USD, EUR, GBP

CREATE DATABASE IF NOT EXISTS codegama_wallet
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE codegama_wallet;

-- 1. Users
CREATE TABLE IF NOT EXISTS users (
  id BIGINT NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL,
  wallet_id VARCHAR(150) NULL,
  country CHAR(2) NOT NULL DEFAULT 'IN',
  password_hash VARCHAR(255) NOT NULL,
  pin_hash VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_wallet_id (wallet_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Wallets (1:1 with users, balance guaranteed non-negative at DB layer)
CREATE TABLE IF NOT EXISTS wallets (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id BIGINT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  balance DECIMAL(18, 4) NOT NULL DEFAULT 0.0000,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wallets_user_id (user_id),
  CONSTRAINT fk_wallets_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_wallets_balance_non_negative CHECK (balance >= 0),
  CONSTRAINT chk_wallets_currency CHECK (currency IN ('INR', 'USD', 'EUR', 'GBP'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Transactions Ledger
CREATE TABLE IF NOT EXISTS transactions (
  id BIGINT NOT NULL AUTO_INCREMENT,
  wallet_id BIGINT NOT NULL,
  counterparty_wallet_id BIGINT NULL,
  tx_type ENUM('DEPOSIT', 'WITHDRAWAL', 'TRANSFER_IN', 'TRANSFER_OUT') NOT NULL,
  amount DECIMAL(18, 4) NOT NULL,
  currency CHAR(3) NOT NULL,
  inr_equivalent DECIMAL(18, 4) NOT NULL,
  fx_rate_to_inr DECIMAL(18, 6) NOT NULL DEFAULT 1.000000,
  reference_key VARCHAR(100) NULL,
  status ENUM('COMPLETED', 'FLAGGED', 'FAILED') NOT NULL DEFAULT 'COMPLETED',
  note VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_wallet_created (wallet_id, created_at),
  KEY idx_wallet_fraud_window (wallet_id, tx_type, status, created_at),
  KEY idx_reference_key (reference_key),
  UNIQUE KEY uq_wallet_tx_reference (wallet_id, tx_type, reference_key),
  CONSTRAINT fk_transactions_wallet FOREIGN KEY (wallet_id) REFERENCES wallets (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_transactions_counterparty_wallet FOREIGN KEY (counterparty_wallet_id) REFERENCES wallets (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT chk_transactions_amount_positive CHECK (amount > 0),
  CONSTRAINT chk_transactions_inr_positive CHECK (inr_equivalent > 0),
  CONSTRAINT chk_transactions_fx_positive CHECK (fx_rate_to_inr > 0),
  CONSTRAINT chk_transactions_currency CHECK (currency IN ('INR', 'USD', 'EUR', 'GBP'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
