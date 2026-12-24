
import mongoose, { Schema, Document, model, models } from 'mongoose';

export interface ISubscription extends Document {
  userAddress: string;
  userEmail: string;
  planId: mongoose.Types.ObjectId;
  transactionHash: string;
  currency: 'USDC' | 'USDT' | 'ETH';
  mode: 'testnet' | 'production';
  expiryDate: Date;
  status: 'active' | 'expired' | 'cancelled';
  reminderSent: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const SubscriptionSchema = new Schema<ISubscription>(
  {
    userAddress: {
      type: String,
      required: true,
      lowercase: true,
      index: true,
    },

    userEmail: {
      type: String,
      required: true,
      lowercase: true,
    },

    planId: {
      type: Schema.Types.ObjectId,
      ref: 'Plan',
      required: true,
    },

    transactionHash: {
      type: String,
      required: true,
      unique: true,
    },

    currency: {
      type: String,
      required: true,
      enum: ['USDC', 'USDT', 'ETH'],
      uppercase: true,
      trim: true,
    },

    mode: {
      type: String,
      enum: ['testnet', 'production'],
      default: 'testnet',
      required: true,
    },

    expiryDate: {
      type: Date,
      required: true,
    },

    status: {
      type: String,
      enum: ['active', 'expired', 'cancelled'],
      default: 'active',
      required: true,
    },

    reminderSent: {
      type: Boolean,
      default: false,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

const Subscription =
  models.Subscription ||
  model<ISubscription>('Subscription', SubscriptionSchema);

export default Subscription;