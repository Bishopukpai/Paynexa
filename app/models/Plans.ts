
import mongoose from 'mongoose';

const PlanSchema = new mongoose.Schema(
  {
    businessAddress: {
      type: String,
      required: true,
      lowercase: true,
      index: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
    },

    price: {
      type: Number,
      required: true,
      min: [0, 'Price must be greater than zero'],
    },

    currency: {
      type: String,
      required: true,
      enum: ['USDC', 'USDT', 'ETH'],
      default: 'USDT',
      uppercase: true,
      trim: true,
    },

    interval: {
      type: String,
      enum: ['hourly', 'daily', 'monthly', 'yearly'],
      default: 'monthly',
      lowercase: true,
    },

    active: {
      type: Boolean,
      default: true,
    },

    webhookUrl: {
      type: String,
      required: [true, 'A webhook URL is required for merchant notifications'],
      trim: true,
    },

    logoUrl: {
      type: String,
      default: '',
    },

    mode: {
      type: String,
      enum: ['testnet', 'production'],
      default: 'testnet',
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.models.Plan || mongoose.model('Plan', PlanSchema);
