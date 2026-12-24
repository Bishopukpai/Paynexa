'use client'

import { signIn, useSession } from "next-auth/react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useEffect, useState } from "react"

function LoginForm() {
  const { status } = useSession()
  const router = useRouter()
  const searchParams = useSearchParams()

  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  useEffect(() => {
    const verified = searchParams.get("verified")
    const error = searchParams.get("error")

    if (verified === "true") {
      setSuccessMessage(
        "Email verified successfully. You can now log in with your credentials."
      )
    }

    if (error) {
      if (error === "TokenExpiredOrInvalid") {
        setErrorMessage(
          "The verification link has expired or is invalid. Please sign up again."
        )
      } else if (error === "InvalidToken") {
        setErrorMessage("Malformed verification token request.")
      } else {
        setErrorMessage("An unexpected authentication error occurred.")
      }
    }
  }, [searchParams])

  useEffect(() => {
    if (status === "authenticated") {
      router.push("/dashboard")
    }
  }, [status, router])

  const handleCredentialsLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setSuccessMessage(null)
    setIsSubmitting(true)

    try {
      const result = await signIn("credentials", {
        redirect: false,
        email: email.toLowerCase().trim(),
        password,
      })

      if (result?.error) {
        setErrorMessage(result.error)
      } else {
        router.push("/dashboard")
        router.refresh()
      }
    } catch {
      setErrorMessage("System breakdown during verification check.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-[2.25rem] overflow-hidden border border-slate-200/80 bg-white shadow-2xl">
      {/* Left Brand Panel */}
      <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-slate-900 text-white p-10 relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(59,130,246,0.32),transparent_58%)]" />

        <div className="relative z-10 space-y-8">
          <Link href="/" className="inline-flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-blue-600 flex items-center justify-center shadow-lg shadow-blue-600/30">
              <span className="text-xl font-black text-white">P</span>
            </div>
            <div>
              <span className="text-xl font-black tracking-tight block leading-none">
                Paynexa
              </span>
              <span className="text-[11px] font-semibold text-blue-300 tracking-wide">
                Merchant Console
              </span>
            </div>
          </Link>

          <div className="space-y-3">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-blue-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Session Protected
            </span>
            <h2 className="text-3xl font-black tracking-tight leading-tight">
              Welcome back to your payment gateway.
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Review active subscriptions, edit plan pricing, export CSV records, and monitor wallet settlements.
            </p>
          </div>
        </div>

        <div className="relative z-10 pt-8 border-t border-white/10 flex items-center justify-between text-xs text-slate-300">
          <span className="font-semibold text-slate-400">Network</span>
          <span className="font-extrabold text-amber-300">Base Sepolia</span>
        </div>
      </aside>

      {/* Right Form Panel */}
      <div className="lg:col-span-7 p-7 sm:p-10 lg:p-12 flex flex-col justify-center">
        <div className="mb-7">
          <div className="flex lg:hidden items-center gap-2.5 mb-5">
            <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center">
              <span className="text-lg font-black text-white">P</span>
            </div>
            <span className="text-lg font-black tracking-tight text-slate-900">
              Paynexa
            </span>
          </div>

          <p className="text-[11px] font-bold uppercase tracking-widest text-blue-600">
            Account Access
          </p>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
            Welcome back
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Log in to manage your Paynexa gateway systems.
          </p>
        </div>

        <button
          type="button"
          onClick={() => signIn("google", { callbackUrl: "/dashboard" })}
          disabled={isSubmitting}
          className="w-full flex items-center justify-center gap-3 py-3.5 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 text-slate-800 text-sm font-bold shadow-sm transition-all active:scale-[0.99] disabled:opacity-50"
        >
          <img
            src="https://authjs.dev/img/providers/google.svg"
            alt="Google"
            className="w-4 h-4"
          />
          Continue with Google
        </button>

        <div className="flex items-center my-6">
          <div className="flex-1 h-px bg-slate-200" />
          <span className="px-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            Or credentials
          </span>
          <div className="flex-1 h-px bg-slate-200" />
        </div>

        <form onSubmit={handleCredentialsLogin} className="space-y-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Email Address
            </label>
            <input
              type="email"
              placeholder="merchant@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 outline-none transition-all text-sm font-medium text-slate-900"
              required
              disabled={isSubmitting}
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 pr-16 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 outline-none transition-all text-sm font-medium text-slate-900"
                required
                disabled={isSubmitting}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                disabled={isSubmitting}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-blue-600 transition-colors disabled:opacity-50"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold text-center"
            >
              {errorMessage}
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold text-center"
            >
              {successMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full mt-2 py-3.5 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-lg shadow-blue-600/20 transition-all active:scale-[0.99] disabled:bg-slate-300 disabled:shadow-none disabled:cursor-not-allowed"
          >
            {isSubmitting ? "Logging in..." : "Log in to Account"}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-slate-100 text-center text-xs text-slate-500">
          Don&apos;t have an account?{" "}
          <Link
            href="/signup"
            className="text-blue-600 font-bold hover:underline"
          >
            Sign up
          </Link>
        </div>
      </div>
    </div>
  )
}

export default function LoginContent() {
  return (
    <main className="min-h-dvh w-full flex items-center justify-center bg-slate-50 px-4 py-10">
      <Suspense
        fallback={
          <div className="max-w-md w-full bg-white rounded-[2rem] p-10 text-center border border-slate-200 shadow-xl">
            <div className="w-9 h-9 border-4 border-blue-600/20 border-t-blue-600 rounded-full animate-spin mx-auto mb-4" />
            <p className="text-sm font-semibold text-slate-500">
              Loading login portal...
            </p>
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </main>
  )
}