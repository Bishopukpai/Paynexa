# Paynexa — Developer API & Webhook Reference

## 1. Authentication
All REST API requests require a Bearer token generated from the Merchant Dashboard:
```http
Authorization: Bearer pnx_live_xxxxxxxxxxxxxxxxxxxx
Content-Type: application/json
```

---

## 2. Core REST Endpoints

### Create a Subscription Plan
`POST /api/v1/plans`

**Request Body:**
```json
{
  "name": "Pro Tier",
  "amount": "29.00",
  "currency": "USDC",
  "chainId": 8453,
  "interval": "monthly",
  "webhookUrl": "https://yourapp.com"
}
```

**Response (`201 Created`):**
```json
{
  "planId": "plan_98a7bc65",
  "name": "Pro Tier",
  "amount": "29.00",
  "currency": "USDC",
  "interval": "monthly",
  "checkoutUrl": "https://paynexa.io"
}
```

### Generate a Custom Payment Link
`POST /api/v1/payment-links`

**Request Body:**
```json
{
  "planId": "plan_98a7bc65",
  "customerEmail": "alice@example.com",
  "externalCustomerId": "usr_12345"
}
```

**Response (`200 OK`):**
```json
{
  "linkId": "lnk_44f12e",
  "url": "https://paynexa.io",
  "expiresAt": "2026-12-31T23:59:59Z"
}
```

### Fetch Subscription Status
`GET /api/v1/subscriptions/:subscriptionId`

**Response (`200 OK`):**
```json
{
  "subscriptionId": "sub_7721aa",
  "planId": "plan_98a7bc65",
  "subscriberWallet": "0x71C...89A",
  "status": "active",
  "currentPeriodStart": "2026-12-01T00:00:00Z",
  "nextBillingDate": "2027-01-01T00:00:00Z"
}
```

---

## 3. Webhook Events

Paynexa sends HTTP `POST` requests with a JSON body to your configured webhook URL. Every request includes an `X-Paynexa-Signature` header (HMAC-SHA256 of the raw body using your webhook secret).

### Event: `payment.succeeded` (Initial or Renewal Payment)
```json
{
  "eventId": "evt_01928374",
  "type": "payment.succeeded",
  "createdAt": "2026-12-14T06:00:00Z",
  "data": {
    "subscriptionId": "sub_7721aa",
    "planId": "plan_98a7bc65",
    "externalCustomerId": "usr_12345",
    "subscriberWallet": "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
    "amount": "29.00",
    "feeAmount": "0.435",
    "merchantAmount": "28.565",
    "currency": "USDC",
    "chainId": 8453,
    "txHash": "0x9f8b7c6d5e4a3b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8c",
    "nextBillingDate": "2027-01-14T06:00:00Z"
  }
}
```

### Event: `payment.failed` (Missed Renewal or Insufficient Allowance)
```json
{
  "eventId": "evt_01928375",
  "type": "payment.failed",
  "createdAt": "2027-01-14T06:05:00Z",
  "data": {
    "subscriptionId": "sub_7721aa",
    "planId": "plan_98a7bc65",
    "externalCustomerId": "usr_12345",
    "subscriberWallet": "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
    "amount": "29.00",
    "currency": "USDC",
    "reason": "Renewal window elapsed or ERC20 allowance insufficient",
    "retryCount": 1,
    "nextReminderAt": "2027-01-15T06:05:00Z"
  }
}
```

### Event: `subscription.canceled`
```json
{
  "eventId": "evt_01928376",
  "type": "subscription.canceled",
  "createdAt": "2027-01-16T12:00:00Z",
  "data": {
    "subscriptionId": "sub_7721aa",
    "planId": "plan_98a7bc65",
    "externalCustomerId": "usr_12345",
    "canceledBy": "subscriber"
  }
}
```
