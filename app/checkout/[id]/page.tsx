'use client'

import { useParams } from 'next/navigation'
import { useEffect, useState, useCallback } from 'react'
import { usePostHog } from 'posthog-js/react'
import {
  useAccount,
  useWriteContract,
  useReadContract,
  useSwitchChain,
  useConfig,
} from 'wagmi'
import { parseUnits, formatUnits } from 'viem'
import { ConnectButton } from '@rainbow-me/rainbowkit'
import { getActiveConfig, GATEWAY_ABI, USDT_ABI } from '@/app/constants/contracts'

export default function CheckoutPage() {
  const { id } = useParams()
  const posthog = usePostHog()
  const wagmiConfig = useConfig()
  const { address: userAddress, isConnected, chainId: currentWalletChainId } = useAccount()
  const { switchChainAsync, chains: switchableChains } = useSwitchChain()

  const [plan, setPlan] = useState<any>(null)
  const [isInitialLoading, setIsInitialLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isSuccessComplete, setIsSuccessComplete] = useState(false)
  const [email, setEmail] = useState('')
  const [subStatus, setSubStatus] = useState<'active' | 'expired' | 'cancelled' | null>(null)
  const [expiryDate, setExpiryDate] = useState<string | null>(null)

  // Pipeline Stage Flags
  const [checkoutStep, setCheckoutStep] = useState<'idle' | 'approving' | 'paying' | 'saving'>('idle')

  // Backend type kept as 'production' | 'testnet'; UI is locked to 'testnet' until mainnet launch
  const activeMode: 'production' | 'testnet' | null = 'testnet'

  // Safely extract configuration blocks only if a valid mode is matched
  const config = activeMode ? getActiveConfig(activeMode) : null
  const GATEWAY_ADDRESS = config?.GATEWAY_ADDRESS
  const USDT_ADDRESS = config?.USDT_ADDRESS
  const CHAIN_ID = config?.CHAIN_ID
  const TOKEN_DECIMALS = config?.TOKEN_DECIMALS || 6

  // Contract Write Pipeline
  const { writeContractAsync: tokenApprove } = useWriteContract()
  const { writeContractAsync: payMerchantContract } = useWriteContract()

  // Read Balance
  const { data: usdtBalance } = useReadContract({
    address: USDT_ADDRESS,
    abi: [{
      inputs: [{ name: 'account', type: 'address' }],
      name: 'balanceOf',
      outputs: [{ name: '', type: 'uint256' }],
      stateMutability: 'view',
      type: 'function',
    }],
    functionName: 'balanceOf',
    args: [userAddress || '0x0'],
    chainId: CHAIN_ID,
    query: {
      enabled: !!USDT_ADDRESS && !!userAddress && !!CHAIN_ID,
    },
  })

  // Fetch plan layout
  useEffect(() => {
    const fetchPlan = async () => {
      try {
        const res = await fetch(`/api/plans?id=${id}`)
        const json = await res.json()
        if (json.success) {
          setPlan(json.data)
          // Production validation kept for reference while UI runs in testnet mode:
          // if (json.data && !['production', 'testnet'].includes(json.data.mode)) {
          //   setErrorMessage("Critical Error: Invalid or missing billing mode configuration in database.")
          // }
        } else {
          setErrorMessage('Subscription plan configuration not found.')
        }
      } catch (err) {
        setErrorMessage('Failed to acquire payment channel data.')
      }
    }
    if (id) fetchPlan()
  }, [id])

  // Track page view
  useEffect(() => {
    if (id) posthog.capture('checkout_viewed', { planId: id })
  }, [id, posthog])

  // Verify DB Status
  useEffect(() => {
    const checkExistingSub = async () => {
      if (!userAddress || !id) return
      try {
        const res = await fetch(`/api/subscriptions/check?address=${userAddress}&planId=${id}`)
        const json = await res.json()
        setSubStatus(json.status)
        setExpiryDate(json.expiryDate)
        if (json.active) setIsSuccessComplete(true)
      } catch (err) {
        console.error(err)
      } finally {
        setIsInitialLoading(false)
      }
    }
    if (isConnected && plan) checkExistingSub()
    else if (!isConnected) setIsInitialLoading(false)
  }, [userAddress, id, isConnected, plan])

  // Process subscription deployment
  const activateSubscription = useCallback(async (txHash: string) => {
    setCheckoutStep('saving')
    setErrorMessage(null)
    try {
      const response = await fetch('/api/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userAddress,
          userEmail: email,
          planId: id,
          transactionHash: txHash,
          currency: 'USDT',
        }),
      })
      const result = await response.json()
      if (response.ok) {
        setIsSuccessComplete(true)
        setSubStatus('active')
        posthog.capture('payment_success', { planId: id, userAddress, userEmail: email, transactionHash: txHash })
      } else {
        setErrorMessage(result.error || 'Failed to update database.')
      }
    } catch (err: any) {
      setErrorMessage('Network error: Could not reach backend server.')
    } finally {
      setCheckoutStep('idle')
    }
  }, [id, userAddress, email, posthog])

  const switchToTargetChain = async (targetChainId: number) => {
    const chainRegistered = wagmiConfig.chains.some((c) => c.id === targetChainId)
    const switchSupported = switchableChains.some((c) => c.id === targetChainId)

    if (!chainRegistered || !switchSupported) {
      setErrorMessage(
        `Chain ${targetChainId} is not available in the active wallet switcher. Check Wagmi/RainbowKit chain config.`
      )
      return false
    }

    try {
      await switchChainAsync({ chainId: targetChainId })
      return true
    } catch (switchErr: any) {
      console.error('Switch chain full error:', {
        name: switchErr?.name,
        message: switchErr?.message,
        shortMessage: switchErr?.shortMessage,
        code: switchErr?.code,
        cause: switchErr?.cause,
      })

      const reason =
        switchErr?.cause?.shortMessage ||
        switchErr?.shortMessage ||
        switchErr?.message ||
        'Wallet could not switch to Base Sepolia automatically.'

      setErrorMessage(
        `${reason} Open the network selector on your wallet button above and pick Base Sepolia (${targetChainId}).`
      )
      return false
    }
  }

  // THE ACTION PIPELINE
  const handlePayment = async () => {
    if (!plan || !userAddress || !activeMode || !CHAIN_ID || !USDT_ADDRESS || !GATEWAY_ADDRESS) {
      setErrorMessage('Missing critical contract architecture setup configuration.')
      return
    }
    if (!email || !email.includes('@')) {
      setErrorMessage('Please enter a valid email address.')
      return
    }

    setErrorMessage(null)
    let failedTxHash: string | undefined

    try {
      // Phase 1: Chain Switch Protection with detailed error surfacing
      if (currentWalletChainId && currentWalletChainId !== CHAIN_ID) {
        setErrorMessage(`Switching wallet network to Base Sepolia (${CHAIN_ID})...`)
        const switched = await switchToTargetChain(CHAIN_ID)
        if (!switched) return
      }

      const amount = parseUnits(plan.price.toString(), TOKEN_DECIMALS)

      if (usdtBalance !== undefined && (usdtBalance as bigint) < amount) {
        setErrorMessage('Insufficient stablecoin balance to fulfill checkout configurations.')
        return
      }

      // Phase 2: Sign ERC20 Spending Allowance
      setCheckoutStep('approving')
      await tokenApprove({
        chainId: CHAIN_ID,
        address: USDT_ADDRESS,
        abi: USDT_ABI,
        functionName: 'approve',
        args: [GATEWAY_ADDRESS, amount],
      })

      // Phase 3: Execute Final Gateway Payment immediately after approval signature
      setCheckoutStep('paying')
      const livePaymentHash = await payMerchantContract({
        chainId: CHAIN_ID,
        address: GATEWAY_ADDRESS,
        abi: GATEWAY_ABI,
        functionName: 'payMerchant',
        args: [
          USDT_ADDRESS,
          plan.businessAddress as `0x${string}`,
          amount,
        ],
      })
      failedTxHash = livePaymentHash

      // Phase 4: Sync to DB using the payment hash
      await activateSubscription(livePaymentHash)
    } catch (err: any) {
      console.error('Payment failure:', err)
      setCheckoutStep('idle')
      const reason =
        err?.shortMessage ||
        err?.cause?.shortMessage ||
        err?.message ||
        'Transaction rejected or canceled.'
      setErrorMessage(reason)

      // Best-effort failed payment attempt recording (never blocks or masks the UI error)
      fetch('/api/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userAddress,
          userEmail: email,
          planId: id,
          transactionHash: failedTxHash,
          currency: 'USDT',
          mode: activeMode,
          status: 'failed',
          failureReason: reason,
        }),
      }).catch(() => {})
    }
  }

  // Derive scannable UI state messages
  const isProcessing = checkoutStep !== 'idle'
  const isWrongChain = Boolean(isConnected && currentWalletChainId && CHAIN_ID && currentWalletChainId !== CHAIN_ID)
  const formattedBalance =
    usdtBalance !== undefined
      ? Number(formatUnits(usdtBalance as bigint, TOKEN_DECIMALS)).toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })
      : null

  let displayStatusMessage = ''
  if (checkoutStep === 'approving') displayStatusMessage = 'Step 1/3: Approving USDT allowance...'
  else if (checkoutStep === 'paying') displayStatusMessage = 'Step 2/3: Confirming payment...'
  else if (checkoutStep === 'saving') displayStatusMessage = 'Step 3/3: Activating subscription...'

  if (!plan || isInitialLoading) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-slate-50 px-4">
        <div className="w-10 h-10 border-4 border-blue-600/20 border-t-blue-600 rounded-full animate-spin mb-4" />
        <p className="font-semibold text-slate-600 text-sm">Verifying core contract channels...</p>
        <p className="text-slate-400 text-xs mt-1">Preparing secure checkout session</p>
      </div>
    )
  }

  return (
    <main className="min-h-dvh bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6 lg:p-10 font-sans relative overflow-hidden">
      {/* Subtle Ambient Background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-blue-200/40 blur-3xl" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-indigo-200/40 blur-3xl" />
      </div>

      {/* Top Environment Bar */}
      <div className="relative z-10 w-full max-w-5xl mb-5 flex items-center justify-between px-1">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-slate-900 flex items-center justify-center shadow-sm">
            <span className="text-white font-black text-sm">P</span>
          </div>
          <span className="font-extrabold text-slate-900 tracking-tight text-base">Paynexa</span>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
          Test Mode · Base Sepolia
        </div>
      </div>

      {/* Main Split Card */}
      <div className="relative z-10 w-full max-w-5xl bg-white rounded-[2rem] shadow-[0_20px_60px_-15px_rgba(15,23,42,0.12)] border border-slate-200/80 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* LEFT PANEL: Order & Plan Summary */}
        <section className="lg:col-span-5 bg-slate-900 text-white p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(59,130,246,0.22),transparent_55%)]" />

          <div className="relative z-10">
            {/* Merchant Brand */}
            <div className="flex items-center gap-4 mb-8">
              {plan?.logoUrl ? (
                <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/15 p-1 flex-shrink-0">
                  <img
                    src={plan.logoUrl}
                    alt={`${plan.title} logo`}
                    className="w-full h-full object-cover rounded-xl"
                  />
                </div>
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-500 to-indigo-500 flex items-center justify-center shadow-lg flex-shrink-0">
                  <span className="text-white font-black text-2xl uppercase">
                    {plan?.title?.charAt(0) || 'P'}
                  </span>
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-widest text-blue-300">
                  Subscription Checkout
                </p>
                <h1 className="text-xl font-extrabold tracking-tight text-white truncate">
                  {plan.title}
                </h1>
              </div>
            </div>

            {/* Price Callout */}
            <div className="pb-8 border-b border-white/10">
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">
                Amount Due
              </p>
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-5xl font-black tracking-tight text-white">
                  {plan.price}
                </span>
                <span className="text-xl font-bold text-blue-400">USDT</span>
                <span className="text-sm font-medium text-slate-400">/ {plan.interval}</span>
              </div>
            </div>

            {/* Breakdown */}
            <div className="py-6 space-y-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Billing Cycle</span>
                <span className="font-semibold text-white capitalize">{plan.interval}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Network</span>
                <span className="font-semibold text-white">Base Sepolia</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Payment Asset</span>
                <span className="font-semibold text-white">USDT (ERC-20)</span>
              </div>
              {plan?.businessAddress && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Merchant</span>
                  <span className="font-mono text-xs text-slate-200 bg-white/10 px-2.5 py-1 rounded-lg">
                    {plan.businessAddress.slice(0, 6)}...{plan.businessAddress.slice(-4)}
                  </span>
                </div>
              )}
            </div>

            {/* Existing Subscription Status */}
            {subStatus && (
              <div className="mt-2 p-4 rounded-2xl bg-white/5 border border-white/10">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Current Status
                  </span>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                      subStatus === 'active'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                    }`}
                  >
                    {subStatus.toUpperCase()}
                  </span>
                </div>
                {expiryDate && (
                  <p className="text-xs text-slate-300 mt-2">
                    {subStatus === 'active' ? 'Valid until ' : 'Expired on '}
                    <span className="font-semibold text-white">
                      {new Date(expiryDate).toLocaleDateString()}
                    </span>
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Trust Footer */}
          <div className="relative z-10 mt-8 pt-6 border-t border-white/10 flex items-center gap-3 text-xs text-slate-400">
            <svg className="w-4 h-4 text-emerald-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
            </svg>
            <span>Non-custodial on-chain settlement secured by Paynexa Gateway.</span>
          </div>
        </section>

        {/* RIGHT PANEL: Payment Form & Actions */}
        <section className="lg:col-span-7 p-8 sm:p-10 lg:p-12 flex flex-col justify-between bg-white">
          <div className="space-y-7">
            <div>
              <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                Complete your payment
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Connect your wallet, enter your receipt email, and confirm the transaction.
              </p>
            </div>

            {/* Step 1: Wallet Connection */}
            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
1. Connect Wallet
                </label>
                {isConnected && formattedBalance !== null && (
                  <span className="text-xs font-semibold text-slate-600">
                    Balance: <span className="text-slate-900 font-bold">{formattedBalance} USDT</span>
                  </span>
                )}
              </div>
              <div className="flex justify-start">
                <ConnectButton label="Connect Wallet" />
              </div>
            </div>

            {/* Network Mismatch Notice */}
            {isWrongChain && (
              <div className="p-4 bg-amber-50 text-amber-900 rounded-xl text-xs font-semibold border border-amber-200 flex items-center justify-between gap-3">
                <span>
                  Wallet is on chain {currentWalletChainId}. Switch to Base Sepolia ({CHAIN_ID}) to pay.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (CHAIN_ID) void switchToTargetChain(CHAIN_ID)
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700 transition-colors flex-shrink-0"
                >
                  Switch Network
                </button>
              </div>
            )}

            {/* Step 2: Email Input */}
            <div className="space-y-2">
              <label
                htmlFor="checkout-email"
                className="block text-xs font-bold uppercase tracking-wider text-slate-500"
              >
2. Email for Receipt & Notifications
              </label>
              <input
                id="checkout-email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-3.5 rounded-xl border border-slate-200 bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all text-slate-900 font-medium placeholder:text-slate-400"
                required
              />
            </div>

            {/* Live Progress Steps when Processing */}
            {isProcessing && (
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-100 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-blue-900">
                  <span>{displayStatusMessage}</span>
                  <span className="w-4 h-4 border-2 border-blue-600/30 border-t-blue-600 rounded-full animate-spin" />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className={`h-1.5 rounded-full transition-colors ${
                    ['approving', 'paying', 'saving'].includes(checkoutStep) ? 'bg-blue-600' : 'bg-blue-200'
                  }`} />
                  <div className={`h-1.5 rounded-full transition-colors ${
                    ['paying', 'saving'].includes(checkoutStep) ? 'bg-blue-600' : 'bg-blue-200'
                  }`} />
                  <div className={`h-1.5 rounded-full transition-colors ${
                    checkoutStep === 'saving' ? 'bg-blue-600' : 'bg-blue-200'
                  }`} />
                </div>
              </div>
            )}

            {/* Error Alert */}
            {errorMessage && (
              <div className="p-4 bg-red-50 text-red-700 rounded-xl text-xs font-semibold border border-red-200 flex items-start gap-2.5">
                <svg className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
                </svg>
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Success Banner */}
            {isSuccessComplete && (
              <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 flex items-start gap-3">
                <div className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center flex-shrink-0 text-xs font-bold">
                  ✓
                </div>
                <div>
                  <p className="text-emerald-900 font-bold text-sm">Access Granted</p>
                  <p className="text-emerald-700 text-xs mt-0.5">
                    Your subscription is active and your receipt has been dispatched to your email.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* CTA Button */}
          <div className="mt-8 space-y-3">
            <button
              onClick={handlePayment}
              disabled={!isConnected || isProcessing || isSuccessComplete || !activeMode}
              className={`w-full py-4 px-6 rounded-xl font-bold text-base shadow-lg transition-all text-white flex items-center justify-center gap-2 ${
                isProcessing
                  ? 'bg-amber-500 shadow-amber-200 cursor-wait'
                  : isSuccessComplete
                  ? 'bg-emerald-600 shadow-emerald-200'
                  : !isConnected || !activeMode
                  ? 'bg-slate-300 shadow-none cursor-not-allowed text-slate-500'
                  : 'bg-blue-600 hover:bg-blue-700 active:scale-[0.99] shadow-blue-600/25'
              }`}
            >
              {isProcessing ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  {displayStatusMessage}
                </>
              ) : isSuccessComplete ? (
                'Subscription Active ✓'
              ) : subStatus === 'expired' ? (
                `Renew for ${plan.price} USDT`
              ) : (
                `Pay ${plan.price} USDT`
              )}
            </button>

            <p className="text-center text-xs text-slate-400 font-medium">
              Requires two wallet signatures: USDT approval and merchant payment.
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}