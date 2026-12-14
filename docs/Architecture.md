# Paynexa — System Architecture & Data Flow

## Overview
**Paynexa** is a non-custodial Web3 subscription payment gateway built on **Next.js 16**, **Base (Mainnet & Sepolia)**, **MongoDB**, and **Solidity**. Customers pay in **USDT** through a split-payment smart contract, while the Next.js backend manages subscriptions, renewal reminders, and merchant webhooks.

## System Architecture Diagram

```mermaid
flowchart LR
    %% Users
    Merchant["Merchant\n(Dashboard)"]
    Customer["Customer\n(Checkout Page)"]

    %% Smart Contract
    Contract["PaynexaGateway.sol\n(Base Network)"]

    %% Backend & Data
    API["Next.js Backend\n(/api/plans & /api/subscriptions)"]
    DB[("MongoDB & Supabase")]
    Cron["Daily Cron Job"]

    %% Outputs
    Wallets["Merchant Wallet (98.5%)\n+ Platform Wallet (1.5%)"]
    Alerts["Resend Emails &\nMerchant Webhooks"]

    %% Flow
    Merchant -->|"1. Sign in (Privy/NextAuth)\n& create USDT plan"| API
    API <-->|"Save plans, logos\n& referral data"| DB

    Customer -->|"2. Approve USDT &\ncall payMerchant()"| Contract
    Contract -->|"3. Instant split payout"| Wallets
    Customer -->|"4. Send txHash"| API

    Cron -->|"5. Check expiring\n& expired plans"| DB
    Cron -->|"6. Send reminders\n& webhook updates"| Alerts
    API -->|"Trigger payment\nwebhook"| Alerts
```

## How It Works (Detailed Step-by-Step)

### 1. Merchant Onboarding & Wallet Connection
* **Account Creation:** A business owner signs up or logs into the Merchant Dashboard using **NextAuth** (Google OAuth or Email/Password) or **Privy** (social login or direct wallet login).
* **Referral Attribution Lock:** If the merchant signed up via a partner link, `/api/privy-sync` or the NextAuth callback permanently locks their referral attribution (`referredBy` and `referrerId`) in the **MongoDB** `Business` collection.
* **Payout Wallet Setup:** Before launching any paid plans, the merchant connects their EVM payout wallet (e.g., MetaMask, Coinbase Wallet, or RainbowKit) or uses their Privy embedded wallet so Paynexa knows which `businessAddress` should receive subscription funds.

### 2. Subscription Plan Creation & Media Storage
* **Plan Configuration:** Inside the dashboard, the merchant creates a subscription tier by specifying the **Plan Title**, **USDT Price**, **Billing Interval** (`hourly`, `daily`, `monthly`, or `yearly`), **Network Mode** (`testnet` for Base Sepolia or `production` for Base Mainnet), and their **SaaS Webhook URL** (`webhookUrl`).
* **Asset & Data Persistence:** When submitted to `POST /api/plans`, the backend uploads the plan's brand logo to **Supabase Storage**, saves the plan metadata and generated checkout link to **MongoDB**, and returns a shareable URL (`/checkout/[id]`).

### 3. Customer Checkout & On-Chain Split Payment
* **Network & Balance Check:** A customer opens the merchant's `/checkout/[id]` link, enters their email address, and connects their Web3 wallet via **RainbowKit / Wagmi**. The frontend automatically checks if they are on the right Base network (prompting a network switch if needed) and verifies they hold enough **USDT**.
* **Step A — ERC-20 Token Approval:** The customer signs an on-chain `approve()` transaction allowing `PaynexaGateway.sol` to spend the exact USDT plan amount.
* **Step B — Atomic Split Settlement:** Once approved, the customer calls `payMerchant(_token, _merchant, _amount)` on **`PaynexaGateway.sol`**. In a single transaction, the smart contract splits the funds non-custodially:
  * **98.5%** transfers directly to the merchant's `businessAddress`.
  * **1.5%** transfers directly to the Paynexa `platformWallet`.
  * Emits a `PaymentProcessed(customer, merchant, totalAmount, fee)` receipt on-chain.

### 4. Subscription Activation & Merchant Webhook Delivery
* **Recording the Subscription:** As soon as the Base blockchain confirms the transaction, the checkout page sends the `userAddress`, `userEmail`, `planId`, and `transactionHash` to `POST /api/subscriptions`.
* **Access Grant & Notification:** The backend saves the active subscription in **MongoDB** with its calculated expiration timestamp (`expiresAt`) and fires a JSON payload to the merchant's configured `webhookUrl` so the merchant's app can immediately unlock the customer's paid features.

### 5. Automated Expiration Monitoring & Renewal Reminders
* **Scheduled Daily Scan:** A bearer-protected **Cron Job** (`CRON_SECRET_KEY`) runs automatically to query **MongoDB** for two groups of subscribers:
  1. **Expiring Soon:** Active subscribers whose `expiresAt` date is within the next **3 days** (and who haven't received a reminder yet via `reminderSent: false`).
  2. **Already Expired:** Subscribers whose `expiresAt` timestamp has passed.
* **Email & Status Updates:** The cron worker sends branded HTML renewal/expiration emails via **Resend** containing a direct link back to `/checkout/[id]` to renew, marks `reminderSent: true` to prevent duplicate emails, and updates expired records to `status: 'expired'`.
