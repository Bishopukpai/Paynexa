# Paynexa — Merchant Integration, API & Webhook Reference

## Overview
Paynexa exposes internal REST endpoints powering the merchant dashboard, checkout flow, subscription verification, and scheduled renewal workers, alongside an outbound **Webhook Engine** that notifies merchant SaaS backends in real time whenever a subscription is activated.

---

## 1. Merchant Integration Guide (How to Connect Your SaaS to Paynexa)

### Step 1: Create a Webhook Endpoint in Your Application
In your SaaS backend (Node.js, Python, PHP, etc.), create a public `POST` endpoint (for example, `https://yourapp.com`) that accepts JSON payloads and returns a `200 OK` status.

**Example Receiver (Node.js / Next.js App Router):**
```typescript
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  const eventHeader = req.headers.get('X-Paynexa-Event');
  const payload = await req.json();

  if (eventHeader === 'subscription.activated') {
    const { userEmail, userAddress, planId, expiryDate, transactionHash } = payload.data;

    // 1. Ignore test payments if your app is running in production
    if (payload.mode === 'test') {
      return NextResponse.json({ received: true, mode: 'test' });
    }

    // 2. Look up the user in your database by email or wallet address
    // 3. Grant Pro/Paid access until `expiryDate` and log `transactionHash`
    await unlockUserSubscription({
      email: userEmail,
      wallet: userAddress,
      planId,
      validUntil: new Date(expiryDate),
      txHash: transactionHash,
    });
  }

  return NextResponse.json({ received: true }, { status: 200 });
}
```

### Step 2: Register Your Webhook URL & Create a Plan in Paynexa
1. Log into the **Paynexa Merchant Dashboard** using Privy, Google, or Email, and connect your EVM payout wallet (`businessAddress`).
2. Click **Create Plan** and enter:
   * **Plan Title & Price** (in USDT)
   * **Billing Interval** (`hourly` for 1-minute testing, `daily`, `monthly`, or `yearly`)
   * **Mode** (`testnet` for Base Sepolia testing, or `production` for Base Mainnet)
   * **Webhook URL:** Paste your endpoint URL (`https://yourapp.com`).
3. Copy your generated **Checkout Link** (`/checkout/[planId]`) and place it behind the **"Subscribe"** or **"Upgrade"** button inside your app.

### Step 3: Test the End-to-End Flow
1. Create a plan in **`testnet`** mode (using `hourly` interval for a 1-minute expiration cycle).
2. Open your `/checkout/[planId]` link, connect a wallet with Base Sepolia testnet USDT, and complete the payment.
3. Paynexa will immediately send a `POST` request with `"mode": "test"` to your `webhookUrl` so you can confirm your server receives the event and unlocks access.
4. Once verified, switch to a **`production`** plan on Base Mainnet.

### Step 4: Verify Subscription Access on Login (Optional Fallback)
In addition to listening to webhooks, your app can check if a user's wallet still has an active subscription anytime they log in by querying Paynexa's check endpoint:
```http
GET https://your-paynexa-domain.com
```

---

## 2. Merchant Webhook Events (Outbound)

When a subscriber completes payment on `/checkout/[id]`, Paynexa sends an HTTP `POST` request to the merchant's configured `plan.webhookUrl` (falling back to `NEXT_PUBLIC_DEFAULT_SAAS_WEBHOOK` if unset).

### Request Headers
```http
Content-Type: application/json
X-Paynexa-Event: subscription.activated
```

### Event: `subscription.activated`
Fired immediately after an on-chain `PaynexaGateway.payMerchant()` transaction is recorded in MongoDB.

**Payload Body:**
```json
{
  "event": "subscription.activated",
  "mode": "production",
  "data": {
    "userAddress": "0x71c7656ec7ab88b098defb751b7401b5f6d8976f",
    "userEmail": "alice@example.com",
    "planId": "675f1a2b3c4d5e6f7a8b9c0d",
    "amount": 29,
    "currency": "USDT",
    "expiryDate": "2027-01-14T07:52:00.000Z",
    "transactionHash": "0x9f8b7c6d5e4a3b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8c"
  }
}
```

**Field Reference:**
* `event`: Event identifier (`subscription.activated`).
* `mode`: Distinguishes live payments (`"production"`) from test payments (`"test"` / `"testnet"`).
* `data.userAddress`: Lowercased EVM wallet address of the subscriber.
* `data.userEmail`: Lowercased email address entered at checkout.
* `data.planId`: MongoDB ObjectId of the subscribed plan.
* `data.amount`: Plan price settled on-chain.
* `data.currency`: Settlement token symbol (`"USDT"`).
* `data.expiryDate`: ISO-8601 timestamp when the current billing period expires.
* `data.transactionHash`: Unique Base network transaction hash for on-chain verification.

---

## 3. Core Application REST Endpoints

### A. Subscription Plans (`/api/plans`)

#### Create a Subscription Plan
`POST /api/plans`  
Accepts `multipart/form-data` from the Merchant Dashboard, uploads the optional plan logo to **Supabase Storage**, and stores the plan in **MongoDB**.

**FormData Fields:**

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `businessAddress` | `string` | Yes | Merchant EVM payout wallet address |
| `title` | `string` | Yes | Plan display name (e.g., `"Pro Tier"`) |
| `price` | `number` | Yes | Subscription price in USDT |
| `interval` | `string` | Yes | `"hourly"` (1-min test cycle), `"daily"`, `"monthly"`, or `"yearly"` |
| `webhookUrl` | `string` | Yes | Merchant endpoint URL to receive `subscription.activated` events |
| `mode` | `string` | No | `"testnet"` (Base Sepolia) or `"production"` (Base Mainnet) |
| `logo` | `File` | No | Brand image uploaded to Supabase Storage |

**Response (`201 Created`):**
```json
{
  "success": true,
  "plan": {
    "_id": "675f1a2b3c4d5e6f7a8b9c0d",
    "businessAddress": "0xabc...123",
    "title": "Pro Tier",
    "price": 29,
    "interval": "monthly",
    "webhookUrl": "https://merchantapp.com",
    "mode": "production",
    "logoUrl": "https://supabase.co..."
  }
}
```

#### Fetch Plan(s)
`GET /api/plans?id=<planId>` or `GET /api/plans?address=<businessAddress>`  
Retrieves a single plan by MongoDB ID (used by the `/checkout/[id]` page) or lists all plans belonging to a merchant wallet.

---

### B. Subscriptions (`/api/subscriptions`)

#### Activate a Subscription
`POST /api/subscriptions`  
Called by the checkout frontend after `PaynexaGateway.payMerchant()` confirms on-chain. Creates the subscription record, triggers the merchant webhook (`subscription.activated`), and sends a branded HTML receipt via **Resend**.

**Request Body (`application/json`):**
```json
{
  "userAddress": "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
  "userEmail": "alice@example.com",
  "planId": "675f1a2b3c4d5e6f7a8b9c0d",
  "transactionHash": "0x9f8b7c6d5e4a3b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8c",
  "currency": "USDT",
  "mode": "production"
}
```

**Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Subscription activated successfully",
  "data": {
    "_id": "675f2b3c4d5e6f7a8b9c0e1f",
    "userAddress": "0x71c7656ec7ab88b098defb751b7401b5f6d8976f",
    "userEmail": "alice@example.com",
    "planId": "675f1a2b3c4d5e6f7a8b9c0d",
    "transactionHash": "0x9f8b7c6d5e4a3b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8c",
    "expiryDate": "2027-01-14T07:52:00.000Z",
    "status": "active",
    "mode": "production"
  }
}
```

*(Returns `400 Bad Request` if `transactionHash` already exists in MongoDB (`error.code === 11000`), preventing duplicate replay activations.)*

#### Check Active Subscription Status
`GET /api/subscriptions/check?address=<userAddress>&planId=<planId>`  
Allows merchant apps or checkout screens to verify whether a given wallet address currently holds an active, non-expired subscription for a specific plan.

---

### C. Scheduled Expiration & Renewal Cron (`/api/cron/...`)

`GET /api/cron/<your-cron-route>`  
Protected by a Bearer token header (`Authorization: Bearer <CRON_SECRET_KEY>`). Scans MongoDB for subscriptions expiring within 3 days (`reminderSent: false`) and expired records, sending renewal alert emails via **Resend** and updating expired statuses.

---

## 4. Recommended v2 Enhancements for Buyer
* **Webhook HMAC Signing:** Add an `X-Paynexa-Signature` header (HMAC-SHA256 using a per-merchant secret) inside `POST /api/subscriptions` so merchants can cryptographically verify incoming webhook payloads.
* **Public Merchant API Keys:** Expose `/api/v1/*` endpoints authenticated via merchant-generated API keys for programmatic plan creation and server-to-server subscription checks.
