import mongoose, { Schema, Document } from 'mongoose';

export const BUSINESS_CATEGORIES = [
  'SaaS & Software',
  'Creator & Media',
  'E-Commerce',
  'Agency & Consulting',
  'EdTech & Courses',
  'Web3 & Gaming',
] as const;

export const SUPPORTED_LANGUAGES = ['en', 'fr', 'pt', 'es', 'ar', 'de'] as const;

export const SUPPORTED_CURRENCIES = ['USDT', 'USDC', 'USD', 'EUR', 'NGN', 'GBP'] as const;

export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number];
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export interface IBusiness extends Document {
  email?: string;
  name: string;
  image?: string;
  walletAddress?: string;
  companyLogo?: string;
  affiliateCode?: string;
  category: BusinessCategory;
  country: string;
  city: string;
  timezone: string;
  language: SupportedLanguage;
  defaultCurrency: SupportedCurrency;
  privyId?: string;
  provider?: 'google' | 'credentials' | 'privy';
  referredBy?: string | null;
  referrerId?: mongoose.Types.ObjectId | null;
  referrerModel?: 'Business' | 'Affiliate' | null;
  attributionLocked?: boolean;
  attributionDate?: Date | null;
  role: 'user' | 'admin';
  password?: string;
  isVerified: boolean;
  verificationToken?: string;
  verificationTokenExpires?: Date;
  status: 'approved' | 'suspended';
  createdAt: Date;
  updatedAt: Date;
}

const BusinessSchema = new Schema<IBusiness>(
  {
    email: {
      type: String,
      required: false,
      sparse: true,
      lowercase: true,
      trim: true,
      immutable: true,
    },
    privyId: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
    },
    provider: {
      type: String,
      enum: ['google', 'credentials', 'privy'],
      required: false,
      immutable: true,
    },
    name: {
      type: String,
      required: true,
    },
    image: {
      type: String,
    },
    walletAddress: {
      type: String,
      lowercase: true,
      trim: true,
      index: true,
    },
    companyLogo: {
      type: String,
    },
    category: {
      type: String,
      enum: BUSINESS_CATEGORIES,
      default: 'SaaS & Software',
      trim: true,
    },
    country: {
      type: String,
      default: '',
      trim: true,
    },
    city: {
      type: String,
      default: '',
      trim: true,
    },
    timezone: {
      type: String,
      default: 'UTC',
      trim: true,
    },
    language: {
      type: String,
      enum: SUPPORTED_LANGUAGES,
      default: 'en',
      lowercase: true,
      trim: true,
    },
    defaultCurrency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      default: 'USDT',
      uppercase: true,
      trim: true,
    },
    affiliateCode: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },
    referredBy: {
      type: String,
      default: null,
      immutable: true,
    },
    referrerId: {
      type: Schema.Types.ObjectId,
      refPath: 'referrerModel',
      default: null,
      immutable: true,
    },
    referrerModel: {
      type: String,
      enum: ['Business', 'Affiliate'],
      default: null,
      immutable: true,
    },
    attributionLocked: {
      type: Boolean,
      default: false,
      immutable: true,
    },
    attributionDate: {
      type: Date,
      default: null,
      immutable: true,
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    status: {
      type: String,
      enum: ['approved', 'suspended'],
      default: 'approved',
    },
    password: {
      type: String,
      required: false,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    verificationToken: {
      type: String,
      required: false,
    },
    verificationTokenExpires: {
      type: Date,
      required: false,
    },
  },
  { timestamps: true }
);

if (mongoose.models && mongoose.models.Business) {
  delete mongoose.models.Business;
}

export default mongoose.models.Business || mongoose.model<IBusiness>('Business', BusinessSchema);