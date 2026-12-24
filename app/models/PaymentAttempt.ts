import mongoose, { Schema, Document, model, models } from 'mongoose';

export interface IPaymentAttempt extends Document {
  userAddress: string;
  userEmail?: string;
  planId: mongoose.Types.ObjectId;
  transactionHash?: string | null;
  currency: 'USDC' | 'USDT' | 'ETH';
  mode: 'testnet' | 'production';
  status: 'failed';
  failureReason: string;
  attemptCount: number;
  lastAttemptAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentAttemptSchema = new Schema<IPaymentAttempt>(
  {
    userAddress: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    userEmail: {
      type: String,
      default: '',
      lowercase: true,
      trim: true,
    },
    planId: {
      type: Schema.Types.ObjectId,
      ref: 'Plan',
      required: true,
      index: true,
    },
    transactionHash: {
      type: String,
      default: null,
      trim: true,
    },
    currency: {
      type: String,
      required: true,
      enum: ['USDC', 'USDT', 'ETH'],
      default: 'USDT',
      uppercase: true,
      trim: true,
    },
    mode: {
      type: String,
      enum: ['testnet', 'production'],
      default: 'testnet',
      required: true,
    },
    status: {
      type: String,
      enum: ['failed'],
      default: 'failed',
      required: true,
    },
    failureReason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    attemptCount: {
      type: Number,
      default: 1,
      min: 1,
    },
    lastAttemptAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

PaymentAttemptSchema.index({ planId: 1, userAddress: 1, createdAt: -1 });

const PaymentAttempt =
  models.PaymentAttempt ||
  model<IPaymentAttempt>('PaymentAttempt', PaymentAttemptSchema);

export default PaymentAttempt;