import { NextResponse } from "next/server";
import dbConnect from "../../../lib/db";
import Business, {
  BUSINESS_CATEGORIES,
  SUPPORTED_CURRENCIES,
  SUPPORTED_LANGUAGES,
  type BusinessCategory,
  type SupportedCurrency,
  type SupportedLanguage,
} from "../../../models/Business";
import bcrypt from "bcryptjs";
import {
  getStoredReferralCode,
  clearStoredReferralCode,
} from "../../../lib/referral";
import { resolveSignupAttribution } from "../../../lib/attribution";

const DEFAULT_CATEGORY: BusinessCategory =
  (BUSINESS_CATEGORIES as readonly string[]).includes("SaaS & Software")
    ? ("SaaS & Software" as BusinessCategory)
    : BUSINESS_CATEGORIES[0];

const CATEGORY_ALIASES: Record<string, string> = {
  "saas": "SaaS & Software",
  "saas & software": "SaaS & Software",
  "software & saas": "SaaS & Software",
  "creator": "Creator & Media",
  "creator & media": "Creator & Media",
  "media & creators": "Creator & Media",
  "e-commerce": "E-Commerce",
  "ecommerce": "E-Commerce",
  "e-commerce & retail": "E-Commerce",
  "agency": "Agency & Consulting",
  "agency & consulting": "Agency & Consulting",
  "edtech": "EdTech & Courses",
  "edtech & courses": "EdTech & Courses",
  "education": "EdTech & Courses",
  "web3": "Web3 & Gaming",
  "web3 & gaming": "Web3 & Gaming",
};

const generateAffiliateCode = (name: string): string => {
  const cleanName = name.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);

  return cleanName.length > 0
    ? `${cleanName.slice(0, 10)}${randomSuffix}`
    : `REF${randomSuffix}`;
};

function normalizeCategory(raw: unknown): BusinessCategory {
  if (typeof raw !== "string") return DEFAULT_CATEGORY;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_CATEGORY;

  // 1. Exact match against schema enum
  if ((BUSINESS_CATEGORIES as readonly string[]).includes(trimmed)) {
    return trimmed as BusinessCategory;
  }

  // 2. Case-insensitive match against schema enum
  const lower = trimmed.toLowerCase();
  const caseMatch = BUSINESS_CATEGORIES.find(
    (cat) => cat.toLowerCase() === lower
  );
  if (caseMatch) return caseMatch;

  // 3. Alias / legacy label mapping, then check against schema enum
  const aliased = CATEGORY_ALIASES[lower];
  if (aliased && (BUSINESS_CATEGORIES as readonly string[]).includes(aliased)) {
    return aliased as BusinessCategory;
  }

  return DEFAULT_CATEGORY;
}

function normalizeLanguage(raw: unknown): SupportedLanguage {
  if (typeof raw !== "string") return "en";
  const normalized = raw.trim().toLowerCase();
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(normalized)
    ? (normalized as SupportedLanguage)
    : "en";
}

function normalizeCurrency(raw: unknown): SupportedCurrency {
  if (typeof raw !== "string") return "USDT";
  const normalized = raw.trim().toUpperCase();
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(normalized)
    ? (normalized as SupportedCurrency)
    : "USDT";
}

function normalizeTimezone(raw: unknown): string {
  if (typeof raw !== "string") return "UTC";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 100) return "UTC";
  try {
    Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    return trimmed;
  } catch {
    return "UTC";
  }
}

export async function POST(req: Request) {
  try {
    await dbConnect();

    const body = await req.json();
    const {
      businessName,
      email,
      password,
      referredBy,
      category,
      country,
      city,
      timezone,
      language,
      defaultCurrency,
    } = body ?? {};

    // =========================================================================
    // STEP 1: VALIDATE PAYLOAD & PREVENT DUPLICATE EMAIL
    // =========================================================================
    if (!businessName || !email || !password) {
      return NextResponse.json(
        { error: "Missing required registration parameters." },
        { status: 400 }
      );
    }

    if (typeof password !== "string" || password.length < 8) {
      return NextResponse.json(
        {
          error:
            "Security restriction: Password must be at least 8 characters long.",
        },
        { status: 400 }
      );
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const trimmedBusinessName = String(businessName).trim();

    const existingBusiness = await Business.findOne({
      email: normalizedEmail,
    });

    if (existingBusiness) {
      return NextResponse.json(
        {
          error:
            "An active registration matching this email address already exists.",
        },
        { status: 409 }
      );
    }

    // =========================================================================
    // STEP 2: RESOLVE REFERRAL CODE
    // =========================================================================
    const cookieRefCode = await getStoredReferralCode();
    const candidateCode =
      typeof referredBy === "string" && referredBy.trim()
        ? referredBy.trim()
        : cookieRefCode;

    // =========================================================================
    // STEP 3: EXECUTE FRAUD CHECKS
    // =========================================================================
    const attribution = await resolveSignupAttribution(
      normalizedEmail,
      candidateCode
    );

    const isAttributed = attribution.status === "APPLIED";

    // =========================================================================
    // STEP 4: NORMALIZE PROFILE & LOCALE FIELDS
    // =========================================================================
    const normalizedCategory = normalizeCategory(category);
    const normalizedCountry =
      typeof country === "string" ? country.trim().slice(0, 100) : "";
    const normalizedCity =
      typeof city === "string" ? city.trim().slice(0, 100) : "";
    const normalizedTimezone = normalizeTimezone(timezone);
    const normalizedLanguage = normalizeLanguage(language);
    const normalizedCurrency = normalizeCurrency(defaultCurrency);

    // =========================================================================
    // STEP 5: HASH PASSWORD
    // =========================================================================
    const saltRounds = 12;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    // =========================================================================
    // STEP 6: GENERATE UNIQUE AFFILIATE CODE
    // =========================================================================
    const newAffiliateCode = generateAffiliateCode(trimmedBusinessName);

    // =========================================================================
    // STEP 7: CREATE MERCHANT ACCOUNT
    // =========================================================================
    const newMerchant = await Business.create({
      name: trimmedBusinessName,
      email: normalizedEmail,
      password: hashedPassword,
      provider: "credentials",
      role: "user",

      // Profile & locale defaults
      category: normalizedCategory,
      country: normalizedCountry,
      city: normalizedCity,
      timezone: normalizedTimezone,
      language: normalizedLanguage,
      defaultCurrency: normalizedCurrency,

      // Email verification disabled
      isVerified: true,

      affiliateCode: newAffiliateCode,

      // Attribution
      referredBy: isAttributed ? attribution.referredByCode : null,
      referrerId: isAttributed ? attribution.referrerId : null,
      referrerModel: isAttributed ? attribution.referrerModel : null,

      // Hard Attribution Lock
      attributionLocked: true,
      attributionDate: new Date(),
    });

    // =========================================================================
    // STEP 8: CLEAN UP REFERRAL COOKIE
    // =========================================================================
    if (cookieRefCode) {
      await clearStoredReferralCode();
    }

    // =========================================================================
    // STEP 9: MONITORING LOG
    // =========================================================================
    console.log(
      "----------------------------------------------------------------------"
    );
    console.log(
      `✅ SIGNUP SUCCESS: Merchant ${newMerchant._id} created for ${normalizedEmail} (${normalizedCategory}, ${normalizedTimezone}, ${normalizedLanguage}/${normalizedCurrency})`
    );
    console.log(`🔓 EMAIL VERIFICATION: Disabled`);

    if (isAttributed) {
      console.log(
        `🔒 ATTRIBUTION LOCKED (APPLIED): Merchant ${newMerchant._id} -> Referred by ${attribution.referredByCode} (${attribution.referrerModel}: ${attribution.referrerId})`
      );
    } else {
      console.log(
        `🔒 ATTRIBUTION LOCKED (${attribution.status}): Merchant ${newMerchant._id} -> Unreferred / Fraud Blocked`
      );
    }

    console.log(
      "----------------------------------------------------------------------"
    );

    return NextResponse.json(
      {
        success: true,
        requiresVerification: false,
        message: "Merchant account created successfully.",
        merchant: {
          id: newMerchant._id.toString(),
          category: newMerchant.category,
          country: newMerchant.country,
          city: newMerchant.city,
          timezone: newMerchant.timezone,
          language: newMerchant.language,
          defaultCurrency: newMerchant.defaultCurrency,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("❌ SIGNUP_BACKEND_ERROR:", error);

    if (error?.name === "ValidationError") {
      return NextResponse.json(
        { error: "Invalid business registration details." },
        { status: 400 }
      );
    }

    if (error?.code === 11000) {
      return NextResponse.json(
        {
          error:
            "An active registration matching this email address already exists.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        error: "Unable to create merchant account.",
      },
      { status: 500 }
    );
  }
}