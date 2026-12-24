import { NextResponse } from 'next/server';
import dbConnect from '../../../lib/db';
import Subscription from '../../../models/Subscription';
import PaymentAttempt from '../../../models/PaymentAttempt';
import Plan from '../../../models/Plans';

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function GET(req: Request) {
  try {
    await dbConnect();

    const { searchParams } = new URL(req.url);
    const address = searchParams.get('address');

    if (!address) {
      return NextResponse.json(
        { success: false, message: 'Missing merchant address' },
        { status: 400 }
      );
    }

    const addressRegex = new RegExp(`^${escapeRegex(address.trim())}$`, 'i');

    // 1. Fetch all subscription plans for this merchant
    const plans = await Plan.find({ businessAddress: addressRegex }).lean();
    const planIds = plans.map((p: any) => p._id);

    if (planIds.length === 0) {
      return NextResponse.json({
        success: true,
        stats: { active: 0, inactive: 0, failed: 0, revenue: 0 },
        plans: [],
        customers: [],
      });
    }

    const now = new Date();

    // 2. Transition overdue active subscriptions to 'expired' in MongoDB
    await Subscription.updateMany(
      {
        planId: { $in: planIds },
        status: 'active',
        expiryDate: { $lte: now },
      },
      { $set: { status: 'expired' } }
    );

    // 3. Fetch subscriptions and recorded failed attempts
    const [subscriptions, failedAttempts] = await Promise.all([
      Subscription.find({ planId: { $in: planIds } })
        .populate('planId')
        .sort({ createdAt: -1 })
        .lean(),
      PaymentAttempt.find({ planId: { $in: planIds } })
        .populate('planId')
        .sort({ lastAttemptAt: -1, createdAt: -1 })
        .lean(),
    ]);

    let activeCount = 0;
    let inactiveCount = 0;
    let failedCount = 0;
    let totalRevenue = 0;

    const normalizedSubscriptions = subscriptions.map((sub: any) => {
      const isOverdue =
        sub.status === 'active' &&
        sub.expiryDate &&
        new Date(sub.expiryDate).getTime() <= now.getTime();
      const effectiveStatus = isOverdue ? 'expired' : sub.status;

      if (effectiveStatus === 'active') {
        activeCount++;
        const planPrice = sub.planId?.price ? Number(sub.planId.price) : 0;
        totalRevenue += planPrice * 0.985;
      } else if (effectiveStatus === 'expired' || effectiveStatus === 'cancelled') {
        inactiveCount++;
      } else {
        failedCount += 1;
      }

      return {
        ...sub,
        status: effectiveStatus,
      };
    });

    const normalizedAttempts = failedAttempts.map((attempt: any) => {
      const count = Math.max(1, Number(attempt.attemptCount || 1));
      failedCount += count;

      return {
        _id: attempt._id,
        userAddress: attempt.userAddress,
        userEmail: attempt.userEmail || '',
        planId: attempt.planId,
        transactionHash: attempt.transactionHash || null,
        currency: attempt.currency,
        mode: attempt.mode,
        status: 'failed',
        failureReason: attempt.failureReason,
        attemptCount: count,
        lastAttemptAt: attempt.lastAttemptAt || attempt.createdAt,
        createdAt: attempt.lastAttemptAt || attempt.createdAt,
      };
    });

    const customers = [...normalizedSubscriptions, ...normalizedAttempts].sort(
      (a: any, b: any) =>
        new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );

    return NextResponse.json({
      success: true,
      stats: {
        active: activeCount,
        inactive: inactiveCount,
        failed: failedCount,
        revenue: totalRevenue,
      },
      plans,
      customers,
    });
  } catch (error: any) {
    console.error('STATS_API_ERROR:', error.message);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}