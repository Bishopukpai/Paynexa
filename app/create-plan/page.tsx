'use client'

import { useState, useEffect } from 'react'
import { useAccount } from 'wagmi'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'

export default function CreatePlan() {
  const { address, isConnected } = useAccount()
  const { data: session, status } = useSession()
  const router = useRouter()

  // Backend type kept as 'testnet' | 'production'; UI is locked to 'testnet' until mainnet launch
  const [billingMode] = useState<'testnet' | 'production'>('testnet')

  const [formData, setFormData] = useState({
    title: '',
    price: '',
    interval: 'monthly',
    webhookUrl: '',
  })

  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreview, setLogoPreview] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [generatedLink, setGeneratedLink] = useState('')
  const [copied, setCopied] = useState(false)

  // Redirect to login if Google session is missing
  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login')
    }
  }, [status, router])

  // Cleanup object URL preview to avoid browser memory leaks
  useEffect(() => {
    return () => {
      if (logoPreview) URL.revokeObjectURL(logoPreview)
    }
  }, [logoPreview])

  // Validation Logic
  const priceNumber = Number(formData.price)
  const isFormValid =
    formData.title.trim() !== '' &&
    priceNumber > 0 &&
    formData.webhookUrl.trim().startsWith('http')

  const canDeploy = isFormValid && isConnected && !loading

  // Fee Breakdown Calculations
  const platformFee = priceNumber > 0 ? priceNumber * 0.015 : 0
  const netEarnings = priceNumber > 0 ? priceNumber * 0.985 : 0

  // Handle Logo Input Changes
  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0]
      setLogoFile(file)
      if (logoPreview) URL.revokeObjectURL(logoPreview)
      setLogoPreview(URL.createObjectURL(file))
    }
  }

  const handleCopyLink = () => {
    navigator.clipboard.writeText(generatedLink)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canDeploy) return

    setLoading(true)
    try {
      const submitData = new FormData()
      submitData.append('title', formData.title)
      submitData.append('price', formData.price)
      submitData.append('interval', formData.interval)
      submitData.append('webhookUrl', formData.webhookUrl)
      submitData.append('businessAddress', address as string)
      submitData.append('currency', 'USDT')
      submitData.append('mode', billingMode) // Always sends 'testnet' while mainnet UI is hidden

      if (logoFile) {
        submitData.append('logo', logoFile)
      }

      const res = await fetch('/api/plans', {
        method: 'POST',
        body: submitData,
      })

      if (res.ok) {
        const result = await res.json()
        const planId = result.data._id
        const link = `${window.location.origin}/checkout/${planId}`
        setGeneratedLink(link)
      } else {
        const errorData = await res.json()
        alert(`Error: ${errorData.message || 'Failed to create plan'}`)
      }
    } catch (err) {
      console.error(err)
      alert('An error occurred while deploying the plan.')
    } finally {
      setLoading(false)
    }
  }

  if (status === 'loading') {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-slate-50 px-4">
        <div className="w-10 h-10 border-4 border-blue-600/20 border-t-blue-600 rounded-full animate-spin mb-4" />
        <p className="text-sm font-semibold text-slate-600">Verifying session...</p>
      </div>
    )
  }

  if (!session) return null

  return (
    <main className="min-h-dvh bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6 lg:p-10 font-sans relative overflow-hidden">
      {/* Subtle Ambient Background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-blue-200/40 blur-3xl" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-indigo-200/40 blur-3xl" />
      </div>

      {/* Top Bar */}
      <div className="relative z-10 w-full max-w-5xl mb-5 flex items-center justify-between px-1">
        <Link href="/dashboard" className="flex items-center gap-2.5 group">
          <div className="w-8 h-8 rounded-xl bg-slate-900 flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
            <span className="text-white font-black text-sm">P</span>
          </div>
          <span className="font-extrabold text-slate-900 tracking-tight text-base">Paynexa</span>
        </Link>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            Test Mode · Base Sepolia
          </div>
          <Link
            href="/dashboard"
            className="hidden sm:inline-flex items-center text-xs font-bold text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded-full bg-white border border-slate-200 transition-colors"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>

      {/* Main Split Card */}
      <div className="relative z-10 w-full max-w-5xl bg-white rounded-[2rem] shadow-[0_20px_60px_-15px_rgba(15,23,42,0.12)] border border-slate-200/80 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* LEFT PANEL: Live Plan Preview & Earnings Breakdown */}
        <section className="lg:col-span-5 bg-slate-900 text-white p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(59,130,246,0.22),transparent_55%)]" />

          <div className="relative z-10">
            <p className="text-xs font-bold uppercase tracking-widest text-blue-300 mb-6">
              Live Checkout Preview
            </p>

            {/* Preview Header */}
            <div className="flex items-center gap-4 mb-8">
              <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center overflow-hidden flex-shrink-0">
                {logoPreview ? (
                  <img src={logoPreview} alt="Plan logo preview" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-white font-black text-2xl uppercase">
                    {formData.title.trim() ? formData.title.trim().charAt(0) : 'P'}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-400">Subscription Plan</p>
                <h2 className="text-xl font-extrabold tracking-tight text-white truncate">
                  {formData.title.trim() || 'Untitled Plan'}
                </h2>
              </div>
            </div>

            {/* Price Callout */}
            <div className="pb-8 border-b border-white/10">
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-2">
                Customer Price
              </p>
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-5xl font-black tracking-tight text-white">
                  {priceNumber > 0 ? formData.price : '0.00'}
                </span>
                <span className="text-xl font-bold text-blue-400">USDT</span>
                <span className="text-sm font-medium text-slate-400">/ {formData.interval}</span>
              </div>
            </div>

            {/* Fee Breakdown */}
            <div className="py-6 space-y-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Customer pays</span>
                <span className="font-semibold text-white">
                  ${priceNumber > 0 ? priceNumber.toFixed(2) : '0.00'} USDT
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Platform fee (1.5%)</span>
                <span className="font-semibold text-rose-400">
                  -${platformFee.toFixed(2)} USDT
                </span>
              </div>
              <div className="pt-4 border-t border-white/10 flex items-center justify-between">
                <span className="font-semibold text-slate-200">Your net earnings</span>
                <span className="font-black text-emerald-400 text-xl">
                  ${netEarnings.toFixed(2)} USDT
                </span>
              </div>
            </div>
          </div>

          {/* Merchant Wallet Status Footer */}
          <div className="relative z-10 mt-8 pt-6 border-t border-white/10 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Payout Wallet
            </span>
            <div className="flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-full border border-white/10">
              <span
                className={`w-2 h-2 rounded-full ${
                  address ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                }`}
              />
              <span className="text-xs font-mono text-slate-200 font-semibold">
                {address ? `${address.slice(0, 6)}...${address.slice(-4)}` : 'Not Connected'}
              </span>
            </div>
          </div>
        </section>

        {/* RIGHT PANEL: Plan Creation Form */}
        <section className="lg:col-span-7 p-8 sm:p-10 lg:p-12 bg-white">
          <div className="mb-8">
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Create USDT Plan
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Configure your subscription tier on Base Sepolia testnet.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Brand Logo Upload */}
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                Brand Logo (Optional)
              </label>
              <div className="flex items-center gap-4 bg-slate-50 p-4 border border-slate-200/80 rounded-2xl">
                <div className="relative w-14 h-14 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden flex-shrink-0">
                  {logoPreview ? (
                    <img src={logoPreview} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <svg className="w-6 h-6 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  )}
                </div>
                <div className="flex-1">
                  <label
                    htmlFor="logo-file"
                    className="inline-block bg-white border border-slate-200 hover:border-blue-500 hover:text-blue-600 rounded-xl px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer transition-all shadow-sm"
                  >
                    {logoFile ? 'Change Image' : 'Upload Image'}
                  </label>
                  <input
                    id="logo-file"
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleLogoChange}
                  />
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    {logoFile ? logoFile.name : 'Square PNG or JPEG, max 2MB'}
                  </p>
                </div>
              </div>
            </div>

            {/* Plan Name */}
            <div className="space-y-2">
              <label htmlFor="plan-title" className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                Plan Name
              </label>
              <input
                id="plan-title"
                required
                className="w-full px-4 py-3.5 bg-white border border-slate-200 rounded-xl focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all text-sm font-medium text-slate-900 placeholder:text-slate-400"
                placeholder="e.g. Premium SaaS Access"
                value={formData.title}
                onChange={e => setFormData({ ...formData, title: e.target.value })}
              />
            </div>

            {/* Price & Billing Cycle Side-by-Side */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label htmlFor="plan-price" className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                  Pricing (USDT)
                </label>
                <div className="relative">
                  <input
                    id="plan-price"
                    required
                    type="number"
                    step="0.01"
                    min="0.01"
                    className="w-full pl-9 pr-4 py-3.5 bg-white border border-slate-200 rounded-xl focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all text-sm font-bold text-slate-900 placeholder:text-slate-400"
                    placeholder="29.99"
                    value={formData.price}
                    onChange={e => setFormData({ ...formData, price: e.target.value })}
                  />
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-bold">$</span>
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="plan-interval" className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                  Billing Cycle
                </label>
                <div className="relative">
                  <select
                    id="plan-interval"
                    className="w-full px-4 py-3.5 bg-white border border-slate-200 rounded-xl focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all text-sm font-medium text-slate-900 appearance-none cursor-pointer"
                    value={formData.interval}
                    onChange={e => setFormData({ ...formData, interval: e.target.value })}
                  >
                    <option value="hourly">Hourly (Dev Testing)</option>
                    <option value="daily">Daily Billing</option>
                    <option value="monthly">Monthly Billing</option>
                    <option value="yearly">Yearly Billing</option>
                  </select>
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </div>
              </div>
            </div>

            {/* Webhook URL */}
            <div className="space-y-2">
              <label htmlFor="plan-webhook" className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                Webhook Notification URL
              </label>
              <input
                id="plan-webhook"
                required
                type="url"
                className="w-full px-4 py-3.5 bg-white border border-slate-200 rounded-xl focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all text-sm font-medium text-slate-900 placeholder:text-slate-400"
                placeholder="https://your-api.com/webhooks"
                value={formData.webhookUrl}
                onChange={e => setFormData({ ...formData, webhookUrl: e.target.value })}
              />
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={!canDeploy}
              className={`w-full py-4 px-6 rounded-xl font-bold text-base transition-all active:scale-[0.99] shadow-lg text-white flex items-center justify-center gap-2 ${
                canDeploy
                  ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-600/25 cursor-pointer'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
              }`}
            >
              {loading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Deploying Test Plan...
                </>
              ) : (
                'Deploy Test USDT Plan'
              )}
            </button>

            {!isConnected && (
              <p className="text-center text-xs font-medium text-rose-500">
                Connect your merchant wallet to deploy this plan.
              </p>
            )}

            {/* Generated Checkout Link */}
            {generatedLink && (
              <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 space-y-2.5">
                <p className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
                  Test Checkout Link Generated
                </p>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={generatedLink}
                    className="flex-1 bg-white px-3 py-2.5 text-xs font-mono border border-emerald-200 rounded-lg text-slate-700 outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="px-3.5 py-2.5 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700 transition-colors flex-shrink-0"
                  >
                    {copied ? 'Copied!' : 'Copy'}
                  </button>
                </div>
              </div>
            )}
          </form>
        </section>
      </div>
    </main>
  )
}