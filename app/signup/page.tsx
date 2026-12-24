"use client"

import { usePrivy, useLogin, User } from "@privy-io/react-auth"
import { signIn } from "next-auth/react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useState, Suspense } from "react"

const STEPS = [
  { id: 1, title: "Business", subtitle: "Brand & category" },
  { id: 2, title: "Locale", subtitle: "Region, time & language" },
  { id: 3, title: "Security", subtitle: "Email & password" },
  { id: 4, title: "Review", subtitle: "Confirm & launch" },
] as const

const BUSINESS_CATEGORIES = [
  "SaaS & Software",
  "Creator & Media",
  "E-Commerce",
  "Agency & Consulting",
  "EdTech & Courses",
  "Web3 & Gaming",
] as const

const COMMON_TIMEZONES = [
  "Africa/Lagos",
  "Africa/Accra",
  "Africa/Nairobi",
  "Africa/Johannesburg",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Asia/Dubai",
  "Asia/Singapore",
  "UTC",
] as const

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "fr", label: "French (Français)" },
  { code: "pt", label: "Portuguese (Português)" },
  { code: "es", label: "Spanish (Español)" },
  { code: "ar", label: "Arabic (العربية)" },
  { code: "de", label: "German (Deutsch)" },
] as const

const CURRENCIES = ["USDT", "USDC", "USD", "EUR", "NGN", "GBP"] as const

function getCookie(name: string): string | null {
  if (typeof window === "undefined") return null

  const value = `; ${document.cookie}`
  const parts = value.split(`; ${name}=`)

  if (parts.length === 2) {
    return parts.pop()?.split(";").shift() || null
  }

  return null
}

function SignupForm() {
  const router = useRouter()
  const searchParams = useSearchParams()

  const { authenticated, user, ready } = usePrivy()

  const [step, setStep] = useState<number>(1)

  // Step 1: Business info
  const [businessName, setBusinessName] = useState("")
  const [businessCategory, setBusinessCategory] = useState<string>(BUSINESS_CATEGORIES[0])

  // Step 2: Location, timezone, language & billing defaults
  const [country, setCountry] = useState("")
  const [city, setCity] = useState("")
  const [timezone, setTimezone] = useState("UTC")
  const [language, setLanguage] = useState("en")
  const [defaultCurrency, setDefaultCurrency] = useState<string>("USDT")
  const [refCode, setRefCode] = useState<string | null>(null)
  const [manualRefInput, setManualRefInput] = useState("")

  // Step 3: Account & security
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  // Step 4: Terms confirmation
  const [acceptedTerms, setAcceptedTerms] = useState(false)

  // Submission & feedback states
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const [passwordFeedback, setPasswordFeedback] = useState({
    score: 0,
    label: "Empty",
    barColor: "bg-slate-200",
    textColor: "text-slate-400",
  })

  // Auto-detect browser timezone & language + referral code
  useEffect(() => {
    try {
      const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone
      if (detectedTz) {
        setTimezone(detectedTz)
        if (!city && detectedTz.includes("/")) {
          const inferredCity = detectedTz.split("/").pop()?.replace(/_/g, " ")
          if (inferredCity) setCity(inferredCity)
        }
      }
    } catch {
      // Fallback stays UTC
    }

    const browserLang = navigator.language?.split("-")[0]?.toLowerCase()
    if (browserLang && LANGUAGES.some((l) => l.code === browserLang)) {
      setLanguage(browserLang)
    }

    const queryRef = searchParams.get("ref")
    const cookieRef = getCookie("paynexa_ref")
    const activeRef = (queryRef || cookieRef)?.trim().toUpperCase() || null

    if (activeRef) {
      setRefCode(activeRef)
      setManualRefInput(activeRef)
    }
  }, [searchParams])

  const activeReferral = (manualRefInput || refCode || "").trim().toUpperCase() || null

  const buildLocalePayload = () => ({
    country: country.trim() || undefined,
    city: city.trim() || undefined,
    timezone: timezone.trim() || "UTC",
    language,
    defaultCurrency,
  })

  const handlePrivySync = async (privyUser: User | null) => {
    if (!privyUser) return

    try {
      setIsSubmitting(true)
      setErrorMessage(null)

      const userEmail =
        privyUser?.email?.address ||
        privyUser?.google?.email ||
        privyUser?.apple?.email

      const res = await fetch("/api/auth/privy-sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          privyId: privyUser?.id,
          email: userEmail,
          businessName: businessName.trim() || undefined,
          category: businessCategory,
          referredBy: activeReferral,
          ...buildLocalePayload(),
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || "Social authentication sync failed.")
      }

      router.push("/dashboard")
      router.refresh()
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to finalize social registration.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const { login } = useLogin({
    onComplete: ({ user }) => {
      handlePrivySync(user)
    },
    onError: (error) => {
      console.error("Privy login cancelled or errored:", error)
    },
  })

  useEffect(() => {
    if (ready && authenticated && user) {
      handlePrivySync(user)
    }
  }, [ready, authenticated, user])

  useEffect(() => {
    if (!password) {
      setPasswordFeedback({
        score: 0,
        label: "Empty",
        barColor: "bg-slate-200",
        textColor: "text-slate-400",
      })
      return
    }

    let score = 0
    if (password.length >= 8) score++
    if (/[A-Z]/.test(password)) score++
    if (/[0-9]/.test(password)) score++
    if (/[^A-Za-z0-9]/.test(password)) score++

    if (password.length < 6 || score <= 1) {
      setPasswordFeedback({
        score: 1,
        label: password.length < 6 ? "Weak (Too Short)" : "Weak",
        barColor: "bg-rose-500",
        textColor: "text-rose-600",
      })
    } else if (score === 2) {
      setPasswordFeedback({
        score: 2,
        label: "Fair",
        barColor: "bg-amber-400",
        textColor: "text-amber-600",
      })
    } else if (score === 3) {
      setPasswordFeedback({
        score: 3,
        label: "Good",
        barColor: "bg-blue-600",
        textColor: "text-blue-600",
      })
    } else {
      setPasswordFeedback({
        score: 4,
        label: "Strong",
        barColor: "bg-emerald-500",
        textColor: "text-emerald-600",
      })
    }
  }, [password])

  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword

  const validateStep = (targetStep: number): string | null => {
    if (targetStep === 1) {
      if (!businessName.trim()) return "Please enter your business name."
      if (!businessCategory.trim()) return "Please select a business category."
    }
    if (targetStep === 2) {
      if (!country.trim()) return "Please enter your country."
      if (!timezone.trim()) return "Please select or enter a timezone."
      if (!language) return "Please select your preferred language."
    }
    if (targetStep === 3) {
      const trimmedEmail = email.trim()
      if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        return "Please enter a valid email address."
      }
      if (password.length < 8) return "Password must be at least 8 characters."
      if (password !== confirmPassword) return "Passwords do not match."
      if (passwordFeedback.score < 2) return "Please choose a stronger password."
    }
    return null
  }

  const handleNextStep = () => {
    setErrorMessage(null)
    const validationError = validateStep(step)
    if (validationError) {
      setErrorMessage(validationError)
      return
    }
    setStep((prev) => Math.min(4, prev + 1))
  }

  const handlePrevStep = () => {
    setErrorMessage(null)
    setStep((prev) => Math.max(1, prev - 1))
  }

  const handleJumpToStep = (target: number) => {
    if (target <= step) {
      setErrorMessage(null)
      setStep(target)
    }
  }

  const handleCredentialsSignup = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    setErrorMessage(null)
    setSuccessMessage(null)

    for (const s of [1, 2, 3]) {
      const err = validateStep(s)
      if (err) {
        setStep(s)
        setErrorMessage(err)
        return
      }
    }

    if (!acceptedTerms) {
      setErrorMessage("Please accept the Terms and Privacy Policy to continue.")
      return
    }

    setIsSubmitting(true)

    try {
      const signupRes = await fetch("/api/auth/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          businessName: businessName.trim(),
          category: businessCategory,
          email: email.toLowerCase().trim(),
          password,
          referredBy: activeReferral,
          ...buildLocalePayload(),
        }),
      })

      const signupData = await signupRes.json()

      if (!signupRes.ok) {
        throw new Error(signupData.error || "Something went wrong during registration.")
      }

      const loginResult = await signIn("credentials", {
        email: email.toLowerCase().trim(),
        password,
        redirect: false,
      })

      if (!loginResult) {
        throw new Error(
          "Account created successfully, but automatic login could not be completed."
        )
      }

      if (loginResult.error) {
        console.error("Automatic credentials login failed:", loginResult.error)
        throw new Error(
          "Account created successfully, but automatic login failed. Please log in manually."
        )
      }

      setSuccessMessage("Account created. Redirecting to your workspace...")
      router.push("/dashboard")
      router.refresh()
    } catch (err: any) {
      console.error("Credentials signup error:", err)
      setErrorMessage(err.message || "Failed to create account.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const languageLabel =
    LANGUAGES.find((l) => l.code === language)?.label || language

  return (
    <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-[2.25rem] overflow-hidden border border-slate-200/80 bg-white shadow-2xl">
      {/* Left Brand & Stepper Panel */}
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
                On-Chain Billing OS
              </span>
            </div>
          </Link>

          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-widest text-blue-300">
              4-Step Onboarding
            </p>
            <h2 className="text-2xl font-black tracking-tight leading-snug">
              Set up your merchant workspace.
            </h2>
          </div>

          <ol className="space-y-3">
            {STEPS.map((item) => {
              const isCurrent = step === item.id
              const isCompleted = step > item.id
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleJumpToStep(item.id)}
                    disabled={item.id > step || isSubmitting}
                    className={`w-full flex items-center gap-3.5 p-3 rounded-2xl border text-left transition-all ${
                      isCurrent
                        ? "bg-white/12 border-blue-400/60 text-white"
                        : isCompleted
                        ? "bg-white/5 border-white/10 text-slate-200 hover:bg-white/10 cursor-pointer"
                        : "bg-transparent border-white/5 text-slate-500 cursor-default"
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black flex-shrink-0 ${
                        isCurrent
                          ? "bg-blue-600 text-white"
                          : isCompleted
                          ? "bg-emerald-500 text-slate-950"
                          : "bg-white/10 text-slate-400"
                      }`}
                    >
                      {isCompleted ? "✓" : item.id}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-tight">{item.title}</p>
                      <p className="text-[11px] text-slate-400 truncate">{item.subtitle}</p>
                    </div>
                  </button>
                </li>
              )
            })}
          </ol>
        </div>

        <div className="relative z-10 space-y-2 pt-8 border-t border-white/10 text-xs text-slate-300">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-400">Detected Locale</span>
            <span className="font-extrabold text-white">
              {language.toUpperCase()} · {defaultCurrency}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-400">Timezone</span>
            <span className="font-extrabold text-emerald-400 truncate max-w-[180px]">
              {timezone}
            </span>
          </div>
        </div>
      </aside>

      {/* Right Multi-Step Form Panel */}
      <div className="lg:col-span-7 p-7 sm:p-10 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="mb-7">
            <div className="flex lg:hidden items-center justify-between mb-4">
              <Link href="/" className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-900 flex items-center justify-center">
                  <span className="text-base font-black text-white">P</span>
                </div>
                <span className="text-lg font-black tracking-tight text-slate-900">
                  Paynexa
                </span>
              </Link>
              <span className="text-xs font-extrabold text-blue-600">
                Step {step} of 4
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5 mb-5">
              {STEPS.map((item) => (
                <div
                  key={item.id}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    step >= item.id ? "bg-blue-600" : "bg-slate-100"
                  }`}
                />
              ))}
            </div>

            <p className="text-[11px] font-bold uppercase tracking-widest text-blue-600">
              Step {step} of 4 · {STEPS[step - 1].title}
            </p>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
              {step === 1 && "Tell us about your business"}
              {step === 2 && "Location, timezone & language"}
              {step === 3 && "Account & security"}
              {step === 4 && "Review & create account"}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {step === 1 && "Choose your merchant brand name and primary category."}
              {step === 2 && "Auto-detected from your browser—adjust anything before continuing."}
              {step === 3 && "Enter your login email and create a strong password."}
              {step === 4 && "Verify your profile details before launching your dashboard."}
            </p>
          </div>

          <form onSubmit={handleCredentialsSignup} className="space-y-5">
            {/* STEP 1: BUSINESS */}
            {step === 1 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Business Name
                  </label>
                  <input
                    type="text"
                    placeholder="Paynexa Studio"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="w-full px-4 py-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 outline-none transition-all text-sm font-medium text-slate-900"
                    disabled={isSubmitting}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Business Category
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {BUSINESS_CATEGORIES.map((category) => {
                      const selected = businessCategory === category
                      return (
                        <button
                          key={category}
                          type="button"
                          onClick={() => setBusinessCategory(category)}
                          className={`p-3.5 rounded-2xl border text-left transition-all ${
                            selected
                              ? "border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/15"
                              : "border-slate-200 bg-slate-50 hover:bg-white"
                          }`}
                        >
                          <p className="text-xs font-black text-slate-900">{category}</p>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: LOCATION, TIMEZONE, LANGUAGE & CURRENCY */}
            {step === 2 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Country
                    </label>
                    <input
                      type="text"
                      placeholder="Nigeria"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full px-4 py-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 outline-none transition-all text-sm font-medium text-slate-900"
                      disabled={isSubmitting}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      City / State
                    </label>
                    <input
                      type="text"
                      placeholder="Lagos"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-4 py-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 outline-none transition-all text-sm font-medium text-slate-900"
                      disabled={isSubmitting}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Timezone
                    </label>
                    <input
                      type="text"
                      list="paynexa-timezones"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      placeholder="Africa/Lagos"
                      className="w-full px-4 py-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 outline-none transition-all text-sm font-medium text-slate-900"
                      disabled={isSubmitting}
                    />
                    <datalist id="paynexa-timezones">
                      {COMMON_TIMEZONES.map((tz) => (
                        <option key={tz} value={tz} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Preferred Language
                    </label>
                    <select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      className="w-full px-4 py-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 outline-none transition-all text-sm font-medium text-slate-900"
                      disabled={isSubmitting}
                    >
                      {LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Billing Currency
                    </label>
                    <select
                      value={defaultCurrency}
                      onChange={(e) => setDefaultCurrency(e.target.value)}
                      className="w-full px-4 py-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 outline-none transition-all text-sm font-medium text-slate-900"
                      disabled={isSubmitting}
                    >
                      {CURRENCIES.map((curr) => (
                        <option key={curr} value={curr}>
                          {curr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Referral Code (Optional)
                      </label>
                      {activeReferral && (
                        <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold uppercase">
                          Applied
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      placeholder="PARTNER2026"
                      value={manualRefInput}
                      onChange={(e) => setManualRefInput(e.target.value.toUpperCase())}
                      className="w-full px-4 py-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 outline-none transition-all text-sm font-semibold uppercase text-slate-900"
                      disabled={isSubmitting}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: ACCOUNT & SECURITY */}
            {step === 3 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    placeholder="merchant@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-4 py-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 outline-none transition-all text-sm font-medium text-slate-900"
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
                      placeholder="At least 8 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-4 py-3.5 pr-16 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 outline-none transition-all text-sm font-medium text-slate-900"
                      disabled={isSubmitting}
                      minLength={8}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      disabled={isSubmitting}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-blue-600 transition-colors"
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>

                  {password && (
                    <div className="mt-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="text-slate-400 uppercase tracking-wider">Strength</span>
                        <span className={passwordFeedback.textColor}>{passwordFeedback.label}</span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 h-1.5">
                        {[1, 2, 3, 4].map((bar) => (
                          <div
                            key={bar}
                            className={`rounded-full transition-all duration-300 ${
                              passwordFeedback.score >= bar
                                ? passwordFeedback.barColor
                                : "bg-slate-100"
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Confirm Password
                    </label>
                    {confirmPassword.length > 0 && (
                      <span
                        className={`text-[11px] font-bold ${
                          passwordsMatch ? "text-emerald-600" : "text-rose-600"
                        }`}
                      >
                        {passwordsMatch ? "Matches" : "Does not match"}
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      placeholder="Re-enter password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className={`w-full px-4 py-3.5 pr-16 rounded-xl border bg-slate-50 focus:bg-white focus:ring-4 outline-none transition-all text-sm font-medium text-slate-900 ${
                        confirmPassword
                          ? passwordsMatch
                            ? "border-emerald-300 focus:border-emerald-500 focus:ring-emerald-500/10"
                            : "border-rose-300 focus:border-rose-500 focus:ring-rose-500/10"
                          : "border-slate-200 focus:border-blue-600 focus:ring-blue-600/10"
                      }`}
                      disabled={isSubmitting}
                      minLength={8}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      disabled={isSubmitting}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-blue-600 transition-colors"
                    >
                      {showConfirmPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 4: REVIEW */}
            {step === 4 && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-5 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-slate-500 font-medium">Business Name</span>
                    <span className="font-bold text-slate-900">{businessName || "—"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-slate-500 font-medium">Category</span>
                    <span className="font-bold text-blue-600 text-xs">{businessCategory}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-slate-500 font-medium">Location</span>
                    <span className="font-bold text-slate-900">
                      {[city, country].filter(Boolean).join(", ") || "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-slate-500 font-medium">Timezone</span>
                    <span className="font-bold text-slate-900">{timezone}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-slate-500 font-medium">Language & Currency</span>
                    <span className="font-bold text-slate-900">
                      {languageLabel} · {defaultCurrency}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-slate-500 font-medium">Email</span>
                    <span className="font-bold text-slate-900">{email || "—"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-slate-500 font-medium">Referral Code</span>
                    <span className="font-bold text-slate-900">{activeReferral || "None"}</span>
                  </div>
                </div>

                <label className="flex items-start gap-3 p-4 rounded-2xl border border-slate-200 bg-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    disabled={isSubmitting}
                    className="mt-0.5 w-4 h-4 accent-blue-600 rounded"
                  />
                  <span className="text-xs text-slate-600 leading-relaxed">
                    I agree to Paynexa&apos;s{" "}
                    <Link href="/terms" className="text-blue-600 font-semibold underline">
                      Terms of Service
                    </Link>{" "}
                    and{" "}
                    <Link href="/privacy" className="text-blue-600 font-semibold underline">
                      Privacy Policy
                    </Link>
                    .
                  </span>
                </label>
              </div>
            )}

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

            <div className="flex items-center gap-3 pt-2">
              {step > 1 && (
                <button
                  type="button"
                  onClick={handlePrevStep}
                  disabled={isSubmitting}
                  className="px-5 py-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold transition-colors disabled:opacity-50"
                >
                  Back
                </button>
              )}

              {step < 4 ? (
                <button
                  type="button"
                  onClick={handleNextStep}
                  disabled={isSubmitting}
                  className="flex-1 py-3.5 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-lg shadow-blue-600/20 transition-all active:scale-[0.99]"
                >
                  Continue to {STEPS[step].title}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isSubmitting || !acceptedTerms}
                  className="flex-1 py-3.5 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-lg shadow-blue-600/20 transition-all active:scale-[0.99] disabled:bg-slate-300 disabled:shadow-none disabled:cursor-not-allowed"
                >
                  {isSubmitting ? "Creating Account..." : "Create Merchant Account"}
                </button>
              )}
            </div>
          </form>
        </div>

        <div className="mt-8 pt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <p>
            Already have an account?{" "}
            <Link href="/login" className="text-blue-600 font-bold hover:underline">
              Log in
            </Link>
          </p>
          <p className="text-[11px] text-slate-400">
            Step-by-step merchant onboarding
          </p>
        </div>
      </div>
    </div>
  )
}

export default function SignupPage() {
  return (
    <main className="min-h-dvh w-full flex items-center justify-center bg-slate-50 px-4 py-10">
      <Suspense
        fallback={
          <div className="max-w-md w-full bg-white rounded-[2rem] p-10 text-center border border-slate-200 shadow-xl">
            <div className="w-9 h-9 border-4 border-blue-600/20 border-t-blue-600 rounded-full animate-spin mx-auto mb-4" />
            <p className="text-sm font-semibold text-slate-500">
              Loading signup portal...
            </p>
          </div>
        }
      >
        <SignupForm />
      </Suspense>
    </main>
  )
}