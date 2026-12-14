# Paynexa — System Architecture & Data Flow

## Overview
**Paynexa** is a non-custodial Web3 subscription payment gateway built on **Next.js 16 (App Router)**, **Base (Mainnet & Sepolia)**, **MongoDB (Mongoose)**, and **Solidity (`^0.8.20`)**. It enables SaaS businesses to accept recurring **USDT** payments with automated 1.5% protocol fee splitting, affiliate attribution, email renewal alerts, and webhook notifications.

## System Architecture Diagram

```mermaid
flowchart TD
    subgraph Client_Layer ["1. Client, Auth & Analytics (Next.js 16 + React 19)"]
        M["Merchant Dashboard (Privy + NextAuth Google/Credentials)"]
        S["Checkout Page (/checkout/[id] - RainbowKit + Wagmi/Viem)"]
        PH["PostHog Analytics & Sentry Monitoring"]
        M -.-> PH
        S -.-> PH
    end

    subgraph OnChain_Layer ["2. Base Blockchain Layer (Base Mainnet / Base Sepolia)"]
        S -->|"1. USDT.approve(GATEWAY_ADDRESS, amount)"| USDT["ERC-20 Token (USDT)"]
        S -->|"2. payMerchant(_token, _merchant, _amount)"| SC["PaynexaGateway.sol"]
        SC -->|"98.5% Merchant Share"| MW["Merchant Wallet (businessAddress)"]
        SC -->|"1.5% Protocol Fee (FEE_PERCENT = 15)"| PW["Platform Treasury (platformWallet)"]
        SC -.->|"Emit PaymentProcessed(customer, merchant, totalAmount, fee)"| EVT["On-Chain Event Log"]
    end

    subgraph Backend_Layer ["3. Next.js API Routes & Cron Engine"]
        M -->|"POST FormData (Plans + Logo)"| API_PLANS["/api/plans"]
        M -->|"Auth & Referral Sync"| API_AUTH["/api/auth/[...nextauth] & /api/privy-sync"]
        S -->|"GET ?id= & ?address="| API_PLANS
        S -->|"POST { userAddress, userEmail, planId, transactionHash }"| API_SUBS["/api/subscriptions & /check"]
        CRON["Cron Worker (CRON_SECRET_KEY)"] -->|"Scan Expiring (3d) & Expired Subs"| API_SUBS
    end

    subgraph Storage_External ["4. Persistence & External Services"]
        API_PLANS -->|"Upload Plan Logos"| SUPA[("Supabase Storage")]
        API_PLANS <-->|Read/Write| MONGO[("MongoDB (Business, Plan, Subscription, Affiliate)")]
        API_AUTH <-->|Immutable Attribution Lock| MONGO
        API_SUBS <-->|Verify & Activate| MONGO
        CRON -->|"Send 3-Day Warning & Expiration Emails"| RESEND["Resend Email API"]
        API_SUBS -->|"Dispatch Payment/Renewal Events"| WH["Merchant SaaS webhookUrl"]
    end
```

## Core Architecture Layers (Codebase Mapping)

1. **Authentication & Referral Attribution (`models/Business.ts`, `/api/privy-sync`, `/api/auth/[...nextauth]`):**
   * Supports **Privy** (`@privy-io/react-auth`), **Google OAuth**, and **Credentials** (`bcryptjs`).
   * Enforces an **Immutable Attribution Lock** (`attributionLocked`, `referredBy`, `referrerId`) linking merchants to `Business` or `Affiliate` referrers on signup.

2. **Plan Management & Media Storage (`/api/plans`, `models/Plans.ts`, Supabase):**
   * Merchants create `testnet` (Base Sepolia) or `production` (Base Mainnet) plans priced in `USDT` (`hourly`, `daily`, `monthly`, `yearly`) with a required `webhookUrl`.
   * Plan logos are uploaded via `multipart/form-data` to **Supabase Storage**.

3. **Non-Custodial Checkout & Split Settlement (`app/checkout/[id]`, `PaynexaGateway.sol`):**
   * Uses **RainbowKit**, **Wagmi**, and **Viem** to verify the user's chain ID, switch networks if needed, check USDT `balanceOf`, execute `approve()`, and call `PaynexaGateway.payMerchant()`.
   * `PaynexaGateway.sol` atomically transfers **98.5%** to `plan.businessAddress` and **1.5%** (`FEE_PERCENT = 15 / 1000`) to `platformWallet`, emitting `PaymentProcessed`.

4. **Subscription Lifecycle, Cron & Notifications (`models/Subscription.ts`, Cron Route, Resend, Sentry):**
   * Upon transaction confirmation, the frontend posts the unique `transactionHash` to `/api/subscriptions` to activate access.
   * A bearer-protected **Cron Job** scans MongoDB for subscriptions expiring within 3 days (`reminderSent: false` to prevent spam) and already-expired accounts (`status: 'expired'`), dispatching HTML renewal emails via **Resend** and capturing exceptions in **Sentry**.
