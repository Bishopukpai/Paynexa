# Paynexa — System Architecture & Data Flow

## Overview
Paynexa facilitates recurring cryptocurrency subscriptions by pairing an off-chain billing, reminder, and webhook engine (`paynexa`) with an on-chain non-custodial split-payment router (`PaynexaGateway.sol`).

## System Architecture Diagram

```mermaid
flowchart TD
    subgraph Client_Layer ["1. Client & Auth Layer (Next.js + Privy)"]
        M["Merchant Dashboard"] -->|Privy Auth / WalletConnect| API["Backend API & Billing Engine"]
        S["Subscriber Checkout Page"] -->|1. Approve ERC-20 Allowance| SC["PaynexaGateway.sol"]
        S -->|"2. Call payMerchant(_token, _merchant, _amount)"| SC
    end

    subgraph OnChain_Layer ["2. Blockchain Layer (EVM Testnet / Mainnet)"]
        SC -->|Route 98.5% Merchant Share| MW["Merchant Wallet"]
        SC -->|Route 1.5% Protocol Fee| PW["Platform Treasury Wallet"]
        SC -->|"Emit PaymentProcessed(customer, merchant, totalAmount, fee)"| IDX["On-Chain Event Listener / Indexer"]
    end

    subgraph Core_Backend ["3. Backend, Database & Webhook Engine"]
        API <-->|Read/Write Plans, Subscribers, Logs| DB[("Database")]
        IDX -->|Verify Tx Hash & PaymentProcessed Event| API
        API -->|Update Subscription Status & Next Billing Date| DB
        API -->|Trigger Event Payload| WH["Webhook Dispatcher"]
        API -->|Trigger Renewal / Failure Notice| EM["Email Reminder Service"]
    end

    subgraph External_SaaS ["4. Merchant Infrastructure"]
        WH -->|POST JSON + HMAC Signature| MS["Merchant SaaS Webhook Endpoint"]
    end
```

## Core Component Responsibilities
1. **Frontend & Onboarding (`paynexa`):** Built with TypeScript/React and Privy for external wallet connection (MetaMask, WalletConnect) and embedded wallet onboarding.
2. **Smart Contract Gateway (`PaynexaGateway.sol`):** Executes `payMerchant(_token, _merchant, _amount)` to atomically split ERC-20 payments (98.5% to merchant, 1.5% to `platformWallet`) and emits `PaymentProcessed(customer, merchant, totalAmount, fee)` without taking custody of user funds.
3. **Recurring Billing & Indexer:** Listens for `PaymentProcessed` events on-chain, verifies transaction receipts, updates subscriber billing cycles, and schedules renewal reminders.
4. **Webhook & Notification Engine:** Dispatches real-time JSON events (`payment.succeeded`, `subscription.renewed`, `payment.failed`) to merchant webhook URLs and sends transactional emails to subscribers.
