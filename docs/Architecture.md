# Paynexa — System Architecture & Data Flow

## Overview
**Paynexa** is a non-custodial Web3 subscription gateway built on **Next.js 16**, **Base (Mainnet & Sepolia)**, **MongoDB**, and **Solidity**. Customers pay in **USDT** through a split-payment smart contract, while the Next.js backend manages subscriptions, renewal reminders, and merchant webhooks.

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

## How It Works (Step-by-Step)
1. **Plan Setup:** Merchants sign in via **Privy** or **NextAuth** (Google/Email) and create a USDT subscription plan. Plans and affiliate attributions save to **MongoDB**, while plan logos upload to **Supabase**.
2. **Checkout & Instant Split:** Customers open `/checkout/[id]`, approve USDT spending via **Wagmi/RainbowKit**, and call `payMerchant()` on **`PaynexaGateway.sol`**. The contract immediately sends **98.5%** to the merchant and **1.5%** to your platform wallet.
3. **Subscription Activation:** Once the Base transaction confirms, the checkout page sends the `transactionHash` to `/api/subscriptions` to activate the user and notify the merchant's `webhookUrl`.
4. **Automated Renewals:** A daily **Cron Job** checks MongoDB for plans expiring within 3 days or already expired, sending renewal alerts via **Resend**.
