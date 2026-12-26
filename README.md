# Paynexa — Crypto Subscription & Recurring Billing SaaS Boilerplate

Full-stack, self-hosted Web3 subscription payment infrastructure on **Base**. Accept recurring USDT payments via a non-custodial split-payment smart contract (`PaynexaGateway.sol`), shareable payment links, real-time on-chain event listeners, signed webhooks, a merchant dashboard, and a developer REST API.

🔗 **Live Testnet Demo:** [paynexxa](https://paynexxaget.store/)

---

## 🛠️ Tech Stack

- **Framework:** Next.js (App Router) + TypeScript
- **Web3 & Auth:** Wagmi, RainbowKit, Privy, NextAuth (Google OAuth)
- **Database & Storage:** MongoDB + Supabase
- **Smart Contracts:** Solidity (`PaynexaGateway.sol` on Base)
- **Notifications:** Nodemailer (SMTP) / Resend
- **Monitoring:** Sentry (`sentry.client`, `sentry.server`, `sentry.edge`)

---

## ✨ Core Features

- **Multi-Method Signup and Onboarding:**Email, Privy, or Google OAuth.
- **Subscription Plans & Split-Fee Smart Contract:** Create recurring USDT billing tiers backed by `PaynexaGateway.sol` with built-in protocol fee splitting (`FEE_PERCENT`).
- **Crypto Payment Links & Checkout:** Generate unique, shareable checkout URLs and QR codes with ERC-20 `approve` + `payMerchant` flow.
- **On-Chain Event Listeners & Cron Billing Engine:** Automated tracking for `PaymentProcessed` events, upcoming renewals, expired plans, and failed/late payments.
- **Signed Webhooks:** Real-time HTTP POST notifications (`payment.succeeded`, `payment.failed`, `subscription.renewed`, `subscription.canceled`).
- **Merchant Dashboard:** Track MRR, active subscribers, fee splits, and customer payment history.
- **Email Reminders:** Provider-agnostic SMTP notifications via Nodemailer for upcoming renewals and failed payments.
- **Developer API:** Authenticated REST endpoints with rate limiting to manage plans, subscriptions, and payment statuses programmatically.

---

## 🏗️ System Architecture Diagram

```mermaid
flowchart LR
    %% Users
    Merchant["Merchant<br/>(Dashboard & REST API)"]
    Customer["Customer<br/>(Checkout Page & QR)"]

    %% Smart Contract & Wallets
    Contract["PaynexaGateway.sol<br/>(Base Network)"]
    Wallets["Merchant Wallet<br/>+ Platform Wallet (1.5% Fee)"]

    %% Backend & Data
    API["Next.js Backend API<br/>(/api/plans & /api/subscriptions)"]
    DB[("MongoDB & Supabase")]
    Cron["Recurring Billing<br/>& Reminder Worker"]

    %% Outputs
    Alerts["Nodemailer SMTP &<br/>Merchant Webhooks"]

    %% Flow
    Merchant -->|"1. Sign in & create USDT plan or link"| API
    API <-->|"Save plans, logos & subscriber state"| DB

    Customer -->|"2. Approve USDT & call payMerchant()"| Contract
    Contract -->|"3. Instant split payout & emit event"| Wallets
    Customer -->|"4. Submit txHash"| API

    Cron <-->|"5. Check expiring & expired plans"| DB
    Cron -->|"6. Send reminders & webhook updates"| Alerts
    API -->|"Verify on-chain tx & trigger webhook"| Alerts
```

## 🌐 Supported Networks & Tokens

Configured in `constants/contracts.ts` via `getActiveConfig('testnet' | 'production')`:

| Environment | Network | Chain ID | Supported Token | Decimals | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Testnet** | Base Sepolia | `84532` | USDT (`0x036c...cf7e`) | `6` | Ready |
| **Production** | Base Mainnet | `8453` | USDT (`0xfb91...13ed`) | `6` | Ready |

> **Note for Buyers:** Update `GATEWAY_ADDRESS` in `constants/contracts.ts` after deploying your own instance of `PaynexaGateway.sol` so your `platformWallet` receives the protocol fee (`FEE_PERCENT`).

---

## ⚙️ Environment Variables Configuration

Copy `.env.example` to `.env` in the project root and populate the variables below before starting the server:

```bash
cp .env.example .env
```

### 1. App & Security

| Variable | Required | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_APP_URL` | Yes | Base URL of your app (e.g., `http://localhost:3000` for local dev). |
| `NEXTAUTH_URL` | Yes | Canonical URL for NextAuth callbacks (matches `NEXT_PUBLIC_APP_URL`). |
| `NEXTAUTH_SECRET` | Yes | Random 32-byte secret (`openssl rand -base64 32`) used to sign sessions. |
| `CRON_SECRET_KEY` | Yes | Secret bearer token protecting your `/api/cron/*` billing & reminder endpoints. |

### 2. Authentication (Privy, WalletConnect & Google OAuth)

| Variable | Required | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | Yes | Project ID from WalletConnect Cloud for RainbowKit. |
| `NEXT_PUBLIC_PRIVY_APP_ID` | Yes | App ID from the Privy Dashboard for embedded/social wallet login. |
| `GOOGLE_CLIENT_ID` | Optional | Google Cloud OAuth Client ID (if enabling Google sign-in via NextAuth). |
| `GOOGLE_CLIENT_SECRET` | Optional | Google Cloud OAuth Client Secret. |

### 3. Blockchain, RPC & Smart Contracts

| Variable | Required | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_ALCHEMY_KEY` | Yes | Alchemy API key for Base RPC & on-chain transaction verification. |
| `ALCHEMY_SEPOLIA_URL` | Yes | Full Base Sepolia RPC endpoint URL (used by deployment scripts & listeners). |
| `NEXT_PUBLIC_PLATFORM_FEE_ADDRESS` | Yes | Treasury wallet address that receives the protocol fee (`FEE_PERCENT`). |
| `PRIVATE_KEY` | Deploy only | Deployer wallet private key for Hardhat/Foundry scripts (**never expose client-side**). |
| `NEXT_PUBLIC_DEFAULT_SAAS_WEBHOOK` | Optional | Default fallback webhook URL for testing subscription events. |

### 4. Databases (MongoDB & Supabase)

| Variable | Required | Description |
| :--- | :--- | :--- |
| `MONGODB_URI` | Yes | MongoDB connection string for plans, subscriptions, and merchant records. |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Your Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase public anon key. |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase admin service role key for server-side operations (**keep private**). |

### 5. Email Notifications (Nodemailer SMTP / Resend)

| Variable | Required | Description |
| :--- | :--- | :--- |
| `SMTP_HOST` | Yes | SMTP server host (e.g., `https://resend.com`, `https://gmail.com`, or Postmark/SES). |
| `SMTP_PORT` | Yes | SMTP port (`465` for SSL/TLS or `587` for STARTTLS). |
| `SMTP_SECURE` | Yes | Set to `true` when using port `465`, or `false` for port `587`. |
| `SMTP_USER` | Yes | SMTP username (use `resend` if routing Nodemailer through Resend). |
| `SMTP_PASS` | Yes | SMTP password or provider API key. |
| `SMTP_FROM` | Yes | Sender address shown on emails (e.g., `"Paynexa Billing <billing@yourdomain.com>"`). |
| `RESEND_API_KEY` | Optional | Direct Resend API key (if using Resend SDK alongside/instead of raw SMTP). |

---

## 🚀 5-Step Local Setup Guide

### Prerequisites
- Node.js `v18+` (or `v20+`)
- MongoDB database (`MONGODB_URI`) & Supabase project
- Base Sepolia / Base Mainnet RPC URL from Alchemy
- WalletConnect Project ID & Privy App ID

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/Bishopukpai/Paynexa.git
cd Paynexa
npm install
```

### 2. Configure Environment Variables
```bash
cp .env.example .env
```
Fill in all required keys in `.env` using the configuration guide above.

### 3. Deploy Your Own Gateway Contract
In your separate smart contract project:
1. Create a `.env` file in the root of the smart contract project and add your deployer private key, platform fee wallet address (which receives the `1.5%` protocol fee), and Alchemy Base RPC endpoints:
```env
PRIVATE_KEY=
PLATFORM_FEE_ADDRESS=

# Alchemy App JSON-RPC Transport Endpoints
ALCHEMY_BASE_SEPOLIA_URL=
ALCHEMY_BASE_MAINNET_URL=
```
2. Run the Hardhat deploy script—it reads `PLATFORM_FEE_ADDRESS`, deploys `PaynexaGateway.sol`, **and** automatically calls `setSupportedToken(tokenAddress, true)` to whitelist USDC/USDT on the target network so payments work immediately:
   ```bash
   npx hardhat run scripts/deploy.ts --network baseSepolia
   ```
3. Paste your new deployed contract address into `constants/contracts.ts`:
```ts
export const TESTNET_CONFIG: NetworkConfig = {
  CHAIN_ID: 84532,
  GATEWAY_ADDRESS: "0xYOUR_DEPLOYED_GATEWAY_ADDRESS",
  USDT_ADDRESS: "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
  TOKEN_DECIMALS: 6,
};
```


### 4. Start the Development Server
```bash
npm run dev
```
Open `http://localhost:3000`, sign in with your wallet or Privy, and create your first USDT subscription plan.

### 5. Trigger / Schedule the Billing Cron

Your `/api/cron` endpoint checks for expiring/expired subscriptions, sends automated email reminders via Nodemailer, and fires merchant webhooks. It is protected by `CRON_SECRET_KEY` so unauthorized users cannot trigger it.

#### Option A: Local Development (Manual Trigger)
While developing locally, run the `curl` command below in a second terminal window (with your dev server running on port `3000`):

```bash
curl -X GET http://localhost:3000/api/cron \
  -H "Authorization: Bearer YOUR_CRON_SECRET_KEY"
```
*Replace `YOUR_CRON_SECRET_KEY` with the exact value from your `.env` file.*

#### Option B: Production (Automated Daily Schedule via cron-job.org)
Once your app is deployed to a public HTTPS domain (e.g., `https://yourdomain.com`), set up a free automated job on **[cron-job.org](https://cron-job.org)**:

1. Create a free account on [cron-job.org](https://cron-job.org) and click **Create cronjob**.
2. **Title:** `Paynexa Daily Billing & Reminders`
3. **URL:** `https://yourdomain.com`
4. **Execution schedule:** Select **Every day** at `00:00` UTC (or hourly if testing short billing cycles).
5. Open the **Advanced** tab and add a custom request header:
   - **Key:** `Authorization`
   - **Value:** `Bearer YOUR_CRON_SECRET_KEY`
6. Set **Request method** to `GET` and click **Create**.

*(Alternative: If deploying on Vercel Pro, you can also trigger `/api/cron` using Vercel Cron Jobs or a daily GitHub Actions workflow with the same `Authorization: Bearer` header.)*

---

## 🔔 Webhook Payload Examples

All webhooks are sent as `POST` requests with an `X-Webhook-Signature` header (HMAC-SHA256) so merchants can verify authenticity.

### `payment.succeeded`
```json
{
  "id": "evt_01J9X8K2M4N6P8Q0R2S4T6",
  "type": "payment.succeeded",
  "created_at": "2026-12-26T10:00:00Z",
  "data": {
    "subscription_id": "sub_987654321",
    "plan_id": "plan_pro_monthly",
    "customer_wallet": "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
    "merchant_wallet": "0xA17F5ad4056e531E2E0F51485FF8fabf7602592A",
    "total_amount": "29.00",
    "platform_fee": "0.435",
    "token": "USDT",
    "chain_id": 8453,
    "tx_hash": "0x4a8f9b2c1d3e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a",
    "next_billing_date": "2027-01-26T10:00:00Z"
  }
}
```

### `payment.failed`
```json
{
  "id": "evt_01J9X8K9Z1X3C5V7B9N1M3",
  "type": "payment.failed",
  "created_at": "2026-12-26T10:05:00Z",
  "data": {
    "subscription_id": "sub_987654321",
    "plan_id": "plan_pro_monthly",
    "customer_wallet": "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
    "reason": "transaction_reverted_or_expired",
    "retry_at": "2026-12-27T10:05:00Z"
  }
}
```

---

## 🚢 Switching to Base Mainnet (Production)

1. Deploy `PaynexaGateway.sol` to **Base Mainnet (`Chain ID: 8453`)** with your production `platformWallet`.
2. Update `MAINNET_CONFIG.GATEWAY_ADDRESS` in `constants/contracts.ts`.
3. Verify the contract on Basescan so customers can inspect `payMerchant()` and `FEE_PERCENT`.
4. Switch `getActiveConfig` to `'production'` and update `NEXT_PUBLIC_APP_URL`, `NEXTAUTH_URL`, and `SMTP_*` keys for production.

---

## 📄 License
Commercial use is governed by the license tier purchased (Solo Founder or Agency / Unlimited Client). See LICENSE.md for full terms. Redistribution or resale of the raw source code is strictly prohibited.
