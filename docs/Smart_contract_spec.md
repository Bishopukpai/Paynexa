# PaynexaGateway.sol — Smart Contract Specification

## 1. Overview
`PaynexaGateway.sol` is an EVM-compatible, non-custodial split-payment gateway smart contract built with Solidity `^0.8.20` and OpenZeppelin `Ownable` / `IERC20` standards. It atomically splits incoming ERC-20 subscription payments between the merchant and the Paynexa platform treasury in a single transaction.

- **Contract Name:** `PaynexaGateway`
- **Compiler Version:** `^0.8.20`
- **Dependencies:** `@openzeppelin/contracts` (`IERC20`, `Ownable`)
- **Platform Fee:** `1.5%` (`FEE_PERCENT = 15` over a `1000` denominator)
- **Deployment Status:** Testnet only (Un-audited MVP)

---

## 2. Payment Execution Flow (Non-Custodial Push Model)
`PaynexaGateway.sol` uses a **customer-initiated push model** rather than storing unlimited token approvals on-chain, eliminating custodial and allowance-drain attack surfaces:
1. **Approval:** On the checkout page, the subscriber approves `PaynexaGateway` to spend the exact subscription amount (`_amount`) for the target ERC-20 token (`_token`).
2. **Atomic Split Payment:** The subscriber calls `payMerchant(_token, _merchant, _amount)`.
3. **Fee & Merchant Settlement:**
   - Calculates `fee = (_amount * 15) / 1000` (1.5%).
   - Calculates `merchantAmount = _amount - fee` (98.5%).
   - Transfers `fee` directly from `msg.sender` to `platformWallet`.
   - Transfers `merchantAmount` directly from `msg.sender` to `_merchant`.
4. **Event Emission:** Emits `PaymentProcessed(msg.sender, _merchant, _amount, fee)` for off-chain webhook indexing and subscription renewal tracking.

---

## 3. State Variables, Events & Functions

### State Variables

| Variable | Type | Visibility | Description |
| :--- | :--- | :--- | :--- |
| `platformWallet` | `address` | `public` | Treasury address receiving the 1.5% platform protocol fee. |
| `FEE_PERCENT` | `uint256` | `public constant` | Fixed fee numerator (`15`, representing `15 / 1000 = 1.5%`). |

### Events

| Event | Indexed Parameters | Other Parameters | Trigger |
| :--- | :--- | :--- | :--- |
| `PaymentProcessed` | `address customer`, `address merchant` | `uint256 totalAmount`, `uint256 fee` | Emitted upon successful split transfer of both platform fee and merchant payout. |

### Functions

| Function | Signature | Access Control | Description |
| :--- | :--- | :--- | :--- |
| **Constructor** | `constructor(address _initialPlatformWallet)` | Public (Deploy) | Sets `msg.sender` as contract `owner` and initializes `platformWallet`. |
| **Update Treasury** | `setPlatformWallet(address _newWallet)` | `external onlyOwner` | Allows the contract owner to rotate the fee-receiving `platformWallet` without redeploying. |
| **Pay Merchant** | `payMerchant(address _token, address _merchant, uint256 _amount)` | `external` | Executes two `transferFrom` calls to split `_amount` between `platformWallet` (1.5%) and `_merchant` (98.5%), then emits `PaymentProcessed`. |

---

## 4. Security Assumptions & Roadmap Considerations for Buyer
Buyers acquiring this MVP should note the following architectural details prior to mainnet launch:

1. **Un-audited Codebase:** While the contract is concise (~30 lines) and relies on standard OpenZeppelin v5 primitives, it has **not** undergone a formal third-party audit.
2. **Input & Zero-Address Validation (v2 Enhancement):**
   - `setPlatformWallet` and `constructor` do not currently revert on `address(0)`. Adding `require(_newWallet != address(0))` is recommended before mainnet deployment.
   - `payMerchant` relies on the underlying ERC-20 `transferFrom` returning `true`. For non-standard tokens (such as mainnet USDT, which does not return a boolean), wrapping calls with OpenZeppelin's `SafeERC20` (`safeTransferFrom`) is recommended.
3. **Recurring Billing Architecture:** Because `payMerchant` pulls from `msg.sender`, recurring cycles currently rely on off-chain reminders/checkout links where the customer signs each renewal. If the buyer wishes to add **automated background pulls** (where a relayer triggers renewals without user interaction), v2 can extend this contract with a `subscribe()` / `chargeSubscriber()` mapping using recurring ERC-20 allowances or Permit2.
4. **Test Coverage:** Replace the template `test/Lock.ts` file with dedicated unit tests covering `payMerchant` fee math, `PaymentProcessed` event emission, and `onlyOwner` restrictions on `setPlatformWallet`.
