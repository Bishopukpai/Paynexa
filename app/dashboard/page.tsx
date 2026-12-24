'use client'
import { useSession, signOut } from 'next-auth/react'
import { useAccount, useDisconnect } from 'wagmi'
import { ConnectButton } from '@rainbow-me/rainbowkit'
import { useState, useEffect, useRef, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../lib/supabase'
import { usePrivy } from '@privy-io/react-auth'
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'

interface PlanItem {
  _id: string
  id?: string
  title: string
  price: number
  interval: string
  webhookUrl?: string
  active?: boolean
  businessAddress?: string
  mode?: 'testnet' | 'production'
}

interface CustomerRow {
  id?: string
  _id?: string
  userEmail: string
  userAddress: string
  status: 'active' | 'expired' | 'cancelled' | 'failed' | string
  expiryDate?: string | Date | null
  failureReason?: string | null
  attemptCount?: number
  lastAttemptAt?: string | Date | null
  transactionHash?: string | null
  planId?: {
    _id?: string
    id?: string
    title?: string
    price?: number
  }
}

function KpiCard({
  label,
  value,
  badge,
  accent,
}: {
  label: string
  value: string
  badge: string
  accent: 'blue' | 'emerald' | 'amber' | 'rose'
}) {
  const styles = {
    blue: 'bg-blue-50 text-blue-700 border-blue-200/80',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    amber: 'bg-amber-50 text-amber-800 border-amber-200/80',
    rose: 'bg-rose-50 text-rose-700 border-rose-200/80',
  }
  return (
    <div className="bg-white rounded-[1.75rem] border border-slate-200/80 p-6 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
          {label}
        </p>
        <span
          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${styles[accent]}`}
        >
          {badge}
        </span>
      </div>
      <p className="text-3xl font-black text-slate-900 mt-3 tracking-tight">
        {value}
      </p>
    </div>
  )
}

function resolveEffectiveStatus(
  sub: CustomerRow,
  nowMs: number
): 'active' | 'expired' | 'cancelled' | 'failed' {
  if (sub.status === 'failed') return 'failed'
  if (sub.status === 'cancelled') return 'cancelled'
  if (sub.status === 'expired') return 'expired'
  const expiryMs = sub.expiryDate ? new Date(sub.expiryDate).getTime() : NaN
  if (sub.status === 'active' && !Number.isNaN(expiryMs) && expiryMs <= nowMs) {
    return 'expired'
  }
  return 'active'
}

export default function MerchantDashboard() {
  const { logout: privyLogout } = usePrivy()
  const { data: session, status, update } = useSession()
  const { address, isConnected } = useAccount()
  const { disconnect } = useDisconnect()
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [data, setData] = useState<{
    stats: { active: number; inactive: number; failed: number; revenue: number }
    plans: PlanItem[]
    customers: CustomerRow[]
  }>({
    stats: { active: 0, inactive: 0, failed: 0, revenue: 0 },
    plans: [],
    customers: [],
  })
  const [loading, setLoading] = useState(true)

  // Search, filter, copy & toast states
  const [customerSearch, setCustomerSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expired' | 'failed'>('all')
  const [copiedPlanId, setCopiedPlanId] = useState<string | null>(null)
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Profile Edit Modal States
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editName, setEditName] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [currentAvatarUrl, setCurrentAvatarUrl] = useState<string | null>(null)
  const [isSavingProfile, setIsSavingProfile] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  // Edit Plan Modal States
  const [planToEdit, setPlanToEdit] = useState<PlanItem | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editPrice, setEditPrice] = useState('')
  const [editWebhookUrl, setEditWebhookUrl] = useState('')
  const [editActive, setEditActive] = useState(true)
  const [isSavingPlan, setIsSavingPlan] = useState(false)
  const [editPlanError, setEditPlanError] = useState<string | null>(null)

  // Delete Plan Confirmation Modal States
  const [planToDelete, setPlanToDelete] = useState<PlanItem | null>(null)
  const [deletingPlanId, setDeletingPlanId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const isAffiliate = Boolean(
    (session?.user as any)?.isAffiliate || (session?.user as any)?.role === 'affiliate'
  )

  const showToast = (message: string, tone: 'success' | 'error' = 'success') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ message, tone })
    toastTimerRef.current = setTimeout(() => setToast(null), 3200)
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login')
    }
  }, [status, router])

  useEffect(() => {
    if (session?.user) {
      setEditName(session.user.name || '')
      setPreviewUrl(session.user.image || null)
      setCurrentAvatarUrl(session.user.image || null)
    }
  }, [session])

  useEffect(() => {
    const fetchStats = async () => {
      if (isConnected && address) {
        try {
          const res = await fetch(`/api/merchant/stats?address=${address}`)
          const json = await res.json()
          if (json.success) {
            setData(json)
          }
        } catch (err) {
          console.error('Dashboard fetch error:', err)
        } finally {
          setLoading(false)
        }
      } else {
        setLoading(false)
      }
    }
    if (status === 'authenticated') {
      fetchStats()
    }
  }, [isConnected, address, status])

  const openProfileModal = () => {
    setModalError(null)
    setSelectedFile(null)
    setEditName(session?.user?.name || '')
    setPreviewUrl(currentAvatarUrl || session?.user?.image || null)
    setIsModalOpen(true)
  }

  const closeProfileModal = () => {
    if (isSavingProfile) return
    setModalError(null)
    setSelectedFile(null)
    setPreviewUrl(currentAvatarUrl || session?.user?.image || null)
    setIsModalOpen(false)
  }

  const handleLogout = async () => {
    try {
      if (disconnect) disconnect()
      if (privyLogout) await privyLogout()
      await signOut({ callbackUrl: '/login' })
    } catch (err) {
      console.error('Logout error:', err)
      router.push('/login')
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      if (!file.type.startsWith('image/')) {
        setModalError('Please select a valid image file configuration asset.')
        return
      }
      setModalError(null)
      setSelectedFile(file)
      setPreviewUrl(URL.createObjectURL(file))
    }
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setModalError(null)
    if (!editName.trim()) {
      setModalError('Business name is required.')
      return
    }
    setIsSavingProfile(true)
    try {
      let finalImageUrl = currentAvatarUrl
      if (selectedFile) {
        const fileExtension = selectedFile.name.split('.').pop() || 'png'
        const customFilename = `merchant-${Date.now()}.${fileExtension}`
        const { error: uploadError } = await supabase.storage
          .from('avatars')
          .upload(customFilename, selectedFile, {
            cacheControl: '3600',
            upsert: true,
          })
        if (uploadError) throw uploadError
        const {
          data: { publicUrl },
        } = supabase.storage.from('avatars').getPublicUrl(customFilename)
        finalImageUrl = publicUrl
      }

      const res = await fetch('/api/merchant/update-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName.trim(),
          imageUrl: finalImageUrl,
        }),
      })
      const result = await res.json()
      if (!res.ok) throw new Error(result.error || 'Profile update failed.')
      const updatedImage = result.user?.image || finalImageUrl
      setCurrentAvatarUrl(updatedImage)
      await update({
        user: { name: editName.trim(), image: updatedImage },
      })
      setIsModalOpen(false)
      setSelectedFile(null)
      router.refresh()
      showToast('Merchant profile updated.', 'success')
    } catch (err: any) {
      setModalError(err.message || 'Something went wrong.')
    } finally {
      setIsSavingProfile(false)
    }
  }

  const openEditPlanModal = (plan: PlanItem) => {
    setEditPlanError(null)
    setPlanToEdit(plan)
    setEditTitle(plan.title || '')
    setEditPrice(String(plan.price ?? ''))
    setEditWebhookUrl(plan.webhookUrl || '')
    setEditActive(plan.active !== false)
  }

  const closeEditPlanModal = () => {
    if (isSavingPlan) return
    setEditPlanError(null)
    setPlanToEdit(null)
  }

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!planToEdit) return
    if (!address) {
      setEditPlanError('Connect your merchant wallet to verify plan ownership.')
      return
    }
    const parsedPrice = Number(editPrice)
    if (!editTitle.trim()) {
      setEditPlanError('Plan title is required.')
      return
    }
    if (Number.isNaN(parsedPrice) || parsedPrice <= 0) {
      setEditPlanError('Enter a valid price greater than 0.')
      return
    }
    setIsSavingPlan(true)
    setEditPlanError(null)
    try {
      const res = await fetch('/api/plans', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: planToEdit._id,
          address: address.toLowerCase(),
          title: editTitle.trim(),
          price: parsedPrice,
          webhookUrl: editWebhookUrl.trim(),
          active: editActive,
          mode: planToEdit.mode || 'testnet',
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.message || json.error || 'Failed to update plan.')
      }
      const updated: PlanItem = {
        ...planToEdit,
        title: editTitle.trim(),
        price: parsedPrice,
        ...(json.data || {
          webhookUrl: editWebhookUrl.trim(),
          active: editActive,
        }),
      }
      setData((prev) => ({
        ...prev,
        plans: prev.plans.map((p) => (p._id === planToEdit._id ? updated : p)),
      }))
      setPlanToEdit(null)
      showToast(`Saved changes to "${updated.title}".`, 'success')
    } catch (err: any) {
      setEditPlanError(err.message || 'Could not update plan.')
      showToast(err.message || 'Could not update plan.', 'error')
    } finally {
      setIsSavingPlan(false)
    }
  }

  const openDeleteModal = (plan: PlanItem) => {
    setDeleteError(null)
    setPlanToDelete(plan)
  }

  const closeDeleteModal = () => {
    if (deletingPlanId) return
    setDeleteError(null)
    setPlanToDelete(null)
  }

  const confirmDeletePlan = async () => {
    if (!planToDelete) return
    if (!address) {
      setDeleteError('Connect your merchant wallet to verify plan ownership.')
      return
    }
    const targetId = planToDelete._id
    const targetTitle = planToDelete.title
    setDeletingPlanId(targetId)
    setDeleteError(null)
    try {
      const query = new URLSearchParams({
        id: targetId,
        address: address.toLowerCase(),
      })
      const res = await fetch(`/api/plans?${query.toString()}`, {
        method: 'DELETE',
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.message || json.error || 'Failed to delete plan.')
      }
      setData((prev) => ({
        ...prev,
        plans: prev.plans.filter((p) => p._id !== targetId),
      }))
      setPlanToDelete(null)
      showToast(`Deleted "${targetTitle}".`, 'success')
    } catch (err: any) {
      console.error('Delete plan error:', err)
      setDeleteError(err.message || 'Could not delete plan.')
      showToast(err.message || 'Could not delete plan.', 'error')
    } finally {
      setDeletingPlanId(null)
    }
  }

  const handleCopyCheckout = async (planId: string, planTitle: string) => {
    const url = `${window.location.origin}/checkout/${planId}`
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = url
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
      }
      setCopiedPlanId(planId)
      showToast(`Checkout link for "${planTitle}" copied.`, 'success')
      setTimeout(() => setCopiedPlanId((prev) => (prev === planId ? null : prev)), 1800)
    } catch {
      showToast('Could not copy checkout link.', 'error')
    }
  }

  const handleExportCsv = () => {
    if (!data.customers.length) return
    const nowMs = Date.now()
    const headers = [
      'Email',
      'Wallet Address',
      'Status',
      'Plan',
      'Expiry Date',
      'Failure Reason',
      'Net Amount (USDT)',
    ]
    const rows = data.customers.map((sub) => {
      const effectiveStatus = resolveEffectiveStatus(sub, nowMs)
      return [
        sub.userEmail || '',
        sub.userAddress || '',
        effectiveStatus,
        sub.planId?.title || 'Unknown Plan',
        sub.expiryDate ? new Date(sub.expiryDate).toISOString() : '',
        sub.failureReason || '',
        (Number(sub.planId?.price || 0) * 0.985).toFixed(2),
      ]
    })
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'paynexa-customers.csv'
    link.click()
    showToast('Exported customers CSV.', 'success')
  }

  // Recompute active/expired/failed counts from expiryDate + failed attempts when customers exist
  const computedStats = useMemo(() => {
    if (!data.customers.length) {
      return data.stats
    }
    const nowMs = Date.now()
    let active = 0
    let inactive = 0
    let failed = 0
    let revenue = 0
    for (const sub of data.customers) {
      const effectiveStatus = resolveEffectiveStatus(sub, nowMs)
      if (effectiveStatus === 'active') {
        active += 1
        revenue += Number(sub.planId?.price || 0) * 0.985
      } else if (effectiveStatus === 'failed') {
        failed += 1 + Math.max(0, Number(sub.attemptCount || 1) - 1)
      } else {
        inactive += 1
      }
    }
    return {
      active,
      inactive,
      failed: Math.max(failed, Number(data.stats?.failed || 0)),
      revenue,
    }
  }, [data.customers, data.stats])

  const statusPieData = useMemo(
    () => [
      { name: 'Active', value: computedStats.active, color: '#10b981' },
      { name: 'Inactive', value: computedStats.inactive, color: '#f59e0b' },
      { name: 'Failed', value: computedStats.failed, color: '#f43f5e' },
    ],
    [computedStats.active, computedStats.inactive, computedStats.failed]
  )

  const planBars = useMemo(() => {
    if (!data.plans.length) return []
    return data.plans.slice(0, 6).map((plan) => {
      const subsForPlan = data.customers.filter(
        (c) => c.planId?._id === plan._id || c.planId?.title === plan.title
      ).length
      const netPrice = Number(plan.price || 0) * 0.985
      const netVolume = Number((subsForPlan > 0 ? subsForPlan * netPrice : netPrice).toFixed(2))
      return {
        id: plan._id,
        label: plan.title,
        subs: subsForPlan,
        netVolume,
      }
    })
  }, [data.plans, data.customers])

  const filteredCustomers = useMemo(() => {
    const nowMs = Date.now()
    return data.customers.filter((sub) => {
      const effectiveStatus = resolveEffectiveStatus(sub, nowMs)
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'expired'
          ? effectiveStatus === 'expired' || effectiveStatus === 'cancelled'
          : effectiveStatus === statusFilter)
      const q = customerSearch.trim().toLowerCase()
      const matchesSearch =
        !q ||
        sub.userEmail?.toLowerCase().includes(q) ||
        sub.userAddress?.toLowerCase().includes(q) ||
        sub.planId?.title?.toLowerCase().includes(q) ||
        sub.failureReason?.toLowerCase().includes(q)
      return matchesStatus && matchesSearch
    })
  }, [data.customers, customerSearch, statusFilter])

  const filteredCustomerCount = useMemo(() => {
    const nowMs = Date.now()
    return filteredCustomers.reduce((total, sub) => {
      const effectiveStatus = resolveEffectiveStatus(sub, nowMs)
      if (effectiveStatus === 'failed') {
        return total + Math.max(1, Number(sub.attemptCount || 1))
      }
      return total + 1
    }, 0)
  }, [filteredCustomers])

  if (status === 'loading' || (status === 'authenticated' && loading)) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-slate-50 px-4">
        <div className="w-11 h-11 border-4 border-blue-600/20 border-t-blue-600 rounded-full animate-spin mb-4" />
        <p className="font-bold text-slate-800">Loading Paynexa Workspace...</p>
      </div>
    )
  }

  if (!session) return null

  const getInitial = () =>
    session.user?.name ? session.user.name.charAt(0).toUpperCase() : 'M'

  const totalSubs = computedStats.active + computedStats.inactive + computedStats.failed

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 pb-20 font-sans">
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl text-xs font-bold shadow-lg border ${
            toast.tone === 'error'
              ? 'bg-rose-600 text-white border-rose-700'
              : 'bg-slate-900 text-white border-slate-800'
          }`}
        >
          {toast.message}
        </div>
      )}

      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6 lg:gap-10 min-w-0">
            <Link href="/" className="flex items-center gap-2.5 flex-shrink-0">
              <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center shadow-sm">
                <span className="text-white font-black text-lg">P</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-black tracking-tight text-slate-900">
                  Paynexa
                </span>
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                  Base Sepolia
                </span>
              </div>
            </Link>
            <button
              type="button"
              onClick={openProfileModal}
              className="hidden md:flex items-center gap-3 pl-6 border-l border-slate-200 text-left group"
            >
              {currentAvatarUrl ? (
                <img
                  src={currentAvatarUrl}
                  className="w-10 h-10 rounded-full object-cover ring-2 ring-blue-100"
                  alt="Profile"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center font-black text-sm">
                  {getInitial()}
                </div>
              )}
              <div className="leading-tight">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 group-hover:text-blue-600 transition-colors">
                  Edit Profile
                </p>
                <p className="text-sm font-bold text-slate-900 truncate max-w-[160px]">
                  {session.user?.name || 'Merchant'}
                </p>
              </div>
            </button>
          </div>
          <div className="flex items-center gap-2.5 sm:gap-3 flex-shrink-0">
            {isAffiliate && (
              <Link
                href="/affiliate/dashboard"
                className="hidden xl:inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold border border-emerald-200 transition-colors"
              >
                Affiliate Portal
              </Link>
            )}
            {isConnected && (
              <Link
                href="/create-plan"
                className="inline-flex items-center gap-1.5 px-4 sm:px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold shadow-md shadow-blue-600/20 transition-all"
              >
                + Create Plan
              </Link>
            )}
            <ConnectButton accountStatus="address" showBalance={false} chainStatus="none" />
            <button
              type="button"
              onClick={handleLogout}
              className="hidden sm:inline-flex items-center px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-red-50 hover:text-red-600 text-slate-600 text-xs font-bold transition-colors"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
        <section className="rounded-[2rem] bg-slate-900 text-white p-6 sm:p-8 lg:p-10 relative overflow-hidden shadow-xl">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(59,130,246,0.28),transparent_55%)]" />
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-blue-300 mb-2">
                Merchant Command Center
              </p>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight">
                Business Overview
              </h1>
              <p className="text-slate-300 mt-2 text-sm sm:text-base max-w-2xl">
                Monitor stablecoin revenue, manage subscription tiers, and track subscriber renewals in real time.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={openProfileModal}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white transition-colors"
              >
                Edit Profile
              </button>
              <Link
                href="/create-plan"
                className="px-5 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 text-xs font-bold text-white transition-colors"
              >
                New USDT Plan
              </Link>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          <KpiCard
            label="Monthly Revenue"
            value={`$${computedStats.revenue.toFixed(2)}`}
            badge="Net USDT"
            accent="blue"
          />
          <KpiCard
            label="Active Subscriptions"
            value={String(computedStats.active)}
            badge="Healthy"
            accent="emerald"
          />
          <KpiCard
            label="Inactive / Expired"
            value={String(computedStats.inactive)}
            badge="Needs Renewal"
            accent="amber"
          />
          <KpiCard
            label="Failed Attempts"
            value={String(computedStats.failed)}
            badge="Attention"
            accent="rose"
          />
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white rounded-[1.75rem] border border-slate-200/80 p-6 sm:p-7 shadow-sm flex flex-col justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                Subscriber Health
              </p>
              <h2 className="text-lg font-extrabold text-slate-900 mt-1">
                Subscription Status Mix
              </h2>
            </div>
            <div className="my-4 grid grid-cols-1 sm:grid-cols-12 items-center gap-4">
              <div className="sm:col-span-7 h-52 relative">
                {totalSubs > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={statusPieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={74}
                        paddingAngle={3}
                      >
                        {statusPieData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} stroke="none" />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val: any, name: any) => [`${val} subs`, name]}
                        contentStyle={{
                          borderRadius: '12px',
                          border: '1px solid #e2e8f0',
                          fontSize: '12px',
                          fontWeight: 700,
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 font-medium">
                    No subscription data yet
                  </div>
                )}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-black text-slate-900">{totalSubs}</span>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    Total
                  </span>
                </div>
              </div>
              <div className="sm:col-span-5 space-y-2.5 text-xs">
                {statusPieData.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between py-2 px-3 rounded-xl bg-slate-50 border border-slate-100"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="font-semibold text-slate-700">{item.name}</span>
                    </div>
                    <span className="font-black text-slate-900">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white rounded-[1.75rem] border border-slate-200/80 p-6 sm:p-7 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                  Tier Performance
                </p>
                <h2 className="text-lg font-extrabold text-slate-900 mt-1">
                  Net Volume by Plan (USDT)
                </h2>
              </div>
              <span className="text-[11px] font-semibold text-slate-400">
                After 1.5% fee
              </span>
            </div>
            <div className="h-56 w-full">
              {planBars.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={planBars} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748b', fontWeight: 600 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b', fontWeight: 600 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val: any, _name: any, props: any) => [
                        `${Number(val).toFixed(2)} USDT (${props?.payload?.subs ?? 0} subs)`,
                        'Net Volume',
                      ]}
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #e2e8f0',
                        fontSize: '12px',
                        fontWeight: 700,
                      }}
                    />
                    <Bar dataKey="netVolume" fill="#2563eb" radius={[8, 8, 0, 0]} maxBarSize={48} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full rounded-2xl bg-slate-50 border border-dashed border-slate-200 flex items-center justify-center text-sm text-slate-400">
                  Create a subscription plan to visualize tier volume.
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Your Subscription Plans
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Copy checkout links, edit plan terms, or remove plans.
              </p>
            </div>
            <span className="text-xs font-bold text-slate-500 bg-white border border-slate-200 px-3 py-1.5 rounded-full">
              {data.plans.length} {data.plans.length === 1 ? 'Plan' : 'Plans'}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {data.plans.length > 0 ? (
              data.plans.map((plan) => (
                <div
                  key={plan._id}
                  className="bg-white p-6 rounded-[1.75rem] border border-slate-200/80 shadow-sm hover:shadow-md hover:border-slate-300 transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-extrabold text-lg text-slate-900 leading-snug">
                        {plan.title}
                      </h3>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border flex-shrink-0 ${
                          plan.active === false
                            ? 'bg-slate-100 text-slate-500 border-slate-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {plan.active === false ? 'Paused' : 'Testnet'}
                      </span>
                    </div>
                    <div className="mt-4 flex items-baseline gap-1.5">
                      <span className="text-3xl font-black text-slate-900">${plan.price}</span>
                      <span className="text-xs font-bold uppercase text-blue-600">USDT</span>
                      <span className="text-xs text-slate-400 font-medium">/ {plan.interval}</span>
                    </div>
                  </div>
                  <div className="mt-6 pt-4 border-t border-slate-100 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyCheckout(plan._id, plan.title)}
                      className="flex-1 text-[11px] font-bold uppercase bg-slate-100 hover:bg-slate-200 text-slate-700 py-2.5 rounded-xl transition-colors"
                    >
                      {copiedPlanId === plan._id ? 'Copied!' : 'Copy Link'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditPlanModal(plan)}
                      className="flex-1 text-[11px] font-bold uppercase bg-blue-50 hover:bg-blue-100 text-blue-700 py-2.5 rounded-xl transition-colors"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => openDeleteModal(plan)}
                      disabled={deletingPlanId === plan._id}
                      className="px-3.5 text-[11px] font-bold uppercase bg-red-50 hover:bg-red-100 text-red-600 py-2.5 rounded-xl transition-colors disabled:opacity-50"
                    >
                      {deletingPlanId === plan._id ? '...' : 'Delete'}
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <div className="col-span-full bg-white border-2 border-dashed border-slate-200 rounded-[2rem] py-14 px-6 text-center">
                <p className="text-slate-600 font-bold">No subscription plans yet</p>
                <p className="text-slate-400 text-sm mt-1">
                  Create your first USDT plan to start accepting on-chain subscriptions.
                </p>
                <Link
                  href="/create-plan"
                  className="inline-flex mt-4 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors"
                >
                  Create your first plan
                </Link>
              </div>
            )}
          </div>
        </section>

        <section className="bg-white rounded-[2rem] border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                Recent Customers
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {filteredCustomerCount} matching records
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search email, wallet, plan..."
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 bg-slate-50 focus:bg-white focus:border-blue-500 outline-none w-56"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white outline-none"
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="expired">Expired</option>
                <option value="failed">Failed</option>
              </select>
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
              >
                Export CSV
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50/60">
                  <th className="py-3.5 px-6">Subscriber</th>
                  <th className="py-3.5 px-6">Plan</th>
                  <th className="py-3.5 px-6">Status</th>
                  <th className="py-3.5 px-6 text-right">Net Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredCustomers.length > 0 ? (
                  filteredCustomers.map((sub, idx) => {
                    const effectiveStatus = resolveEffectiveStatus(sub, Date.now())
                    return (
                      <tr
                        key={sub._id || sub.id || `${sub.userAddress}-${idx}`}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-4 px-6">
                          <p className="font-bold text-slate-900">
                            {sub.userEmail || 'Anonymous'}
                          </p>
                          <p className="text-xs font-mono text-slate-400 truncate max-w-[220px]">
                            {sub.userAddress}
                          </p>
                        </td>
                        <td className="py-4 px-6 font-semibold text-slate-700">
                          {sub.planId?.title || 'Subscription Tier'}
                        </td>
                        <td className="py-4 px-6">
                          <span
                            className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border ${
                              effectiveStatus === 'active'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : effectiveStatus === 'failed'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {effectiveStatus}
                          </span>
                          {effectiveStatus === 'failed' && sub.failureReason && (
                            <p className="text-[11px] text-rose-600 mt-1 max-w-[240px] truncate">
                              {sub.failureReason}
                            </p>
                          )}
                        </td>
                        <td className="py-4 px-6 text-right font-extrabold text-slate-900">
                          {(Number(sub.planId?.price || 0) * 0.985).toFixed(2)} USDT
                        </td>
                      </tr>
                    )
                  })
                ) : (
                  <tr>
                    <td colSpan={4} className="py-12 px-6 text-center text-sm text-slate-400">
                      No matching subscribers found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Profile Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-[2rem] border border-slate-200 shadow-2xl p-6 sm:p-8">
            <div className="flex items-center justify-between mb-6">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-blue-600">
                  Merchant Identity
                </p>
                <h3 className="text-xl font-black text-slate-900">Edit Profile</h3>
              </div>
              <button
                type="button"
                onClick={closeProfileModal}
                disabled={isSavingProfile}
                className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-sm"
              >
                X
              </button>
            </div>
            <form onSubmit={handleSaveProfile} className="space-y-5">
              <div className="flex items-center gap-4">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Avatar preview"
                    className="w-16 h-16 rounded-2xl object-cover border border-slate-200"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-black text-xl">
                    {getInitial()}
                  </div>
                )}
                <div className="space-y-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isSavingProfile}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors"
                  >
                    Upload Avatar
                  </button>
                  <p className="text-[11px] text-slate-400">PNG, JPG, or WEBP</p>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Business Name
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  disabled={isSavingProfile}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 outline-none text-sm font-semibold text-slate-900"
                  required
                />
              </div>
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {modalError}
                </div>
              )}
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeProfileModal}
                  disabled={isSavingProfile}
                  className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="flex-1 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {isSavingProfile ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Plan Modal */}
      {planToEdit && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-[2rem] border border-slate-200 shadow-2xl p-6 sm:p-8">
            <div className="flex items-center justify-between mb-6">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-blue-600">
                  Subscription Tier
                </p>
                <h3 className="text-xl font-black text-slate-900">Edit Plan</h3>
              </div>
              <button
                type="button"
                onClick={closeEditPlanModal}
                disabled={isSavingPlan}
                className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-sm"
              >
                X
              </button>
            </div>
            <form onSubmit={handleSavePlan} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Plan Title
                </label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  disabled={isSavingPlan}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 outline-none text-sm font-semibold text-slate-900"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Price (USDT)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  disabled={isSavingPlan}
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 outline-none text-sm font-semibold text-slate-900"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Webhook URL
                </label>
                <input
                  type="url"
                  value={editWebhookUrl}
                  onChange={(e) => setEditWebhookUrl(e.target.value)}
                  disabled={isSavingPlan}
                  placeholder="https://example.com/webhooks/paynexa"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 outline-none text-sm font-medium text-slate-900"
                />
              </div>
              <label className="flex items-center gap-2.5 text-xs font-bold text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                  disabled={isSavingPlan}
                  className="w-4 h-4 accent-blue-600 rounded"
                />
                Plan is active for checkout
              </label>
              {editPlanError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {editPlanError}
                </div>
              )}
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeEditPlanModal}
                  disabled={isSavingPlan}
                  className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingPlan}
                  className="flex-1 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {isSavingPlan ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Plan Confirmation Modal */}
      {planToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-[2rem] border border-slate-200 shadow-2xl p-6 sm:p-8 space-y-5">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-rose-600">
                Destructive Action
              </p>
              <h3 className="text-xl font-black text-slate-900 mt-1">Delete Plan</h3>
              <p className="text-sm text-slate-500 mt-2">
                Are you sure you want to delete{' '}
                <strong className="text-slate-900">{planToDelete.title}</strong>? This cannot be
                undone.
              </p>
            </div>
            {deleteError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {deleteError}
              </div>
            )}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={closeDeleteModal}
                disabled={Boolean(deletingPlanId)}
                className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeletePlan}
                disabled={Boolean(deletingPlanId)}
                className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {deletingPlanId ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}