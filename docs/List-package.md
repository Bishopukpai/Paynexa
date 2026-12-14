# Paynexa — Marketplace Listing & Acqui-Hire Package

## 1. Pricing & Deal Structure
* **Primary Asking Price:** **$3,500 USD**
* **Target Close Range:** **$2,500 – $3,000 USD** (gives room to negotiate while anchoring above cheap clone scripts)
* **Acqui-Hire Hybrid Option:** **$2,000 USD upfront** + a paid **30-to-90-day engineering retainer** (or founding engineer role) to take Paynexa from testnet to mainnet.
* **Best Platforms to List:**
  1. **Microns.io** (Best fit for pre-revenue micro-SaaS in the $2k–$5k range)
  2. **Acquire.com** (Great for reaching funded founders/studios looking for Web3 infrastructure)
  3. **Flippa** (High traffic; expect more negotiation)

---

## 2. Marketplace Listing Copy

### Listing Headline
**Paynexa — Pre-Revenue Crypto Subscription & Recurring Payment Facilitator (Full-Stack + Smart Contracts)**

### Tagline / Short Summary
Turnkey Web3 subscription infrastructure with Privy wallet onboarding, non-custodial split-payment Solidity contracts (`PaynexaGateway.sol`), automated billing reminders, and real-time SaaS webhooks.

### Full Description

#### Overview
**Paynexa** is a pre-revenue SaaS payment facilitator built to help online businesses and Web3 apps accept recurring cryptocurrency subscriptions. Instead of spending 150+ hours wiring up wallet authentication, ERC-20 payment splitting, on-chain event indexing, and webhook dispatchers from scratch, an acquiring team gets a complete, working foundation ready for branding and mainnet launch.

#### Key Features Built
* **Flexible Wallet & User Onboarding:** Powered by **Privy**, allowing merchants and customers to connect external wallets (MetaMask, WalletConnect) or generate embedded wallets seamlessly.
* **Non-Custodial Smart Contract Router (`PaynexaGateway.sol`):** Lightweight, gas-efficient Solidity `^0.8.20` contract using OpenZeppelin standards. Executes atomic split payments via `payMerchant()`—routing **98.5%** directly to the merchant and **1.5%** to the platform treasury with zero custodial risk.
* **Subscription Plan & Link Management:** Merchants can create tiered plans, generate shareable crypto payment links/QR codes, and embed hosted checkout pages.
* **On-Chain Indexing & SaaS Webhooks:** Listens for `PaymentProcessed` events on-chain, updates subscription billing cycles, sends automated renewal reminders, and dispatches real-time JSON webhooks (`payment.succeeded`, `payment.failed`, `subscription.canceled`) to merchant backends.
* **Merchant Dashboard & Developer API:** Clean UI for tracking active subscriptions, revenue metrics, and failed renewals, paired with REST API endpoints for programmatic integration.
* **Production-Ready Tooling:** Built with TypeScript, Hardhat, and pre-configured Sentry monitoring.

#### What Is Included in the Sale
1. **Full Application Source Code (`paynexa`):** Frontend UI, merchant dashboard, checkout flow, recurring billing logic, and webhook engine.
2. **Smart Contract Repository (`paynexa-contracts`):** `PaynexaGateway.sol`, Hardhat configuration, and deployment scripts.
3. **Complete Handover Documentation:** `ARCHITECTURE.md`, `README.md`, `SMART_CONTRACT_SPEC.md`, `API_AND_WEBHOOKS.md`, and `IP_TRANSFER_AGREEMENT.md`.
4. **14 Days of Handover Support:** Asynchronous support via Slack/Discord/Email to ensure smooth setup on your infrastructure.

#### Current Status & Audit Note
* **Revenue:** $0 (Pre-revenue MVP)
* **Deployment:** Deployed and tested on EVM testnet.
* **Security Note:** `PaynexaGateway.sol` is clean and concise (~30 lines) but has **not** undergone a third-party audit. Buyers should complete a formal audit and add `SafeERC20` / zero-address checks before routing mainnet volume.

#### Post-Sale Engineering Availability (Open to Acqui-Hire)
As the sole architect of Paynexa, I am available to join the buyer on a **contract, part-time, or full-time basis** after the acquisition. If you have distribution or marketing strength and need a dedicated Web3 engineer to deploy Paynexa to Base/Arbitrum mainnet, integrate automated pull-billing for v2, and manage smart contract security, I am open to structuring a deal that includes ongoing engineering support.

---

## 3. Discovery Call & Acqui-Hire Pitch Script

* **Hook (First 60 Seconds):**
  > *"Thanks for hopping on. I built Paynexa because almost every Web3 SaaS or crypto-native business wants recurring stablecoin billing, yet teams burn two to three months just getting wallet onboarding, split-fee smart contracts, and reliable webhook indexing working together. Paynexa gives you that entire end-to-end pipeline out of the box."*

* **Architectural Highlight:**
  > *"One deliberate choice I made in `PaynexaGateway.sol` is keeping the contract ultra-lean and non-custodial. When a user pays via `payMerchant`, the contract atomically routes 98.5% to the merchant and 1.5% to your platform wallet in a single transaction, then emits `PaymentProcessed` for the webhook engine. There are no pooled funds sitting in the contract waiting to be exploited."*

* **The Hire Close:**
  > *"Right now it’s a clean testnet MVP, which is why I priced it at $3,500 instead of $15k+. Honestly, my ideal outcome isn't just handing over a zip file and walking away—I’d love to work with the buyer to ship v2 to mainnet. If you acquire it, I can hit the ground running on Day 1: wrapping token transfers in `SafeERC20`, prepping the contract for audit, deploying to Base or Arbitrum, and building out automated allowance-based renewals. If you’d prefer $2,000 upfront plus a paid 30-to-60-day engineering retainer so we can launch together, I’m completely open to that."*
