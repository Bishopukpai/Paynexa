import { NextResponse } from 'next/server';
import dbConnect from '../../lib/db';
import Subscription from '../../models/Subscription';
import PaymentAttempt from '../../models/PaymentAttempt';
import Plan from '../../models/Plans';
import { resend } from '../../lib/resend';

const ALLOWED_CURRENCIES = ['USDC', 'USDT', 'ETH'] as const;

export async function POST(req: Request) {
  try {
    await dbConnect();

    const body = await req.json();
    const {
      userAddress,
      userEmail,
      planId,
      transactionHash,
      currency,
      mode,
      status,
      failureReason,
    } = body ?? {};

    if (!userAddress || !planId) {
      return NextResponse.json(
        { error: 'Missing required fields (Address or Plan).' },
        { status: 400 }
      );
    }

    const plan = await Plan.findById(planId);
    if (!plan) {
      return NextResponse.json({ error: 'Plan not found.' }, { status: 404 });
    }

    const rawCurrency = String(currency || plan.currency || 'USDT')
      .trim()
      .toUpperCase();
    const resolvedCurrency = ALLOWED_CURRENCIES.includes(
      rawCurrency as (typeof ALLOWED_CURRENCIES)[number]
    )
      ? (rawCurrency as (typeof ALLOWED_CURRENCIES)[number])
      : 'USDT';

    const resolvedMode: 'testnet' | 'production' =
      mode === 'production' || mode === 'testnet'
        ? mode
        : plan.mode === 'production'
          ? 'production'
          : 'testnet';

    const normalizedAddress = String(userAddress).toLowerCase().trim();
    const normalizedEmail = userEmail ? String(userEmail).toLowerCase().trim() : '';

    // Record failed checkout attempts in PaymentAttempt without breaking active subscriptions
    if (status === 'failed') {
      const reason =
        typeof failureReason === 'string' && failureReason.trim()
          ? failureReason.trim().slice(0, 500)
          : 'Checkout transaction failed or was rejected.';

      const existingAttempt = await PaymentAttempt.findOne({
        planId,
        userAddress: normalizedAddress,
        failureReason: reason,
      }).sort({ createdAt: -1 });

      const attempt = existingAttempt
        ? await PaymentAttempt.findByIdAndUpdate(
            existingAttempt._id,
            {
              $inc: { attemptCount: 1 },
              $set: {
                userEmail: normalizedEmail || existingAttempt.userEmail,
                transactionHash: transactionHash || existingAttempt.transactionHash,
                lastAttemptAt: new Date(),
              },
            },
            { new: true }
          )
        : await PaymentAttempt.create({
            userAddress: normalizedAddress,
            userEmail: normalizedEmail,
            planId,
            transactionHash: transactionHash || null,
            currency: resolvedCurrency,
            mode: resolvedMode,
            status: 'failed',
            failureReason: reason,
            attemptCount: 1,
            lastAttemptAt: new Date(),
          });

      return NextResponse.json(
        {
          success: true,
          message: 'Failed payment attempt recorded.',
          data: attempt,
        },
        { status: 201 }
      );
    }

    if (!userEmail || !transactionHash) {
      return NextResponse.json(
        { error: 'Missing required fields (Address, Email, Plan, or Hash).' },
        { status: 400 }
      );
    }

    // Calculate Expiry Date based on Plan Interval
    const expiryDate = new Date();
    const interval = String(plan.interval || 'monthly').toLowerCase();

    if (interval === 'hourly') {
      expiryDate.setMinutes(expiryDate.getMinutes() + 1); // 1-minute test expiry
    } else if (interval === 'daily') {
      expiryDate.setDate(expiryDate.getDate() + 1);
    } else if (interval === 'monthly') {
      expiryDate.setMonth(expiryDate.getMonth() + 1);
    } else if (interval === 'yearly') {
      expiryDate.setFullYear(expiryDate.getFullYear() + 1);
    } else {
      expiryDate.setDate(expiryDate.getDate() + 30);
    }

    const newSubscription = await Subscription.create({
      userAddress: normalizedAddress,
      userEmail: normalizedEmail,
      planId,
      transactionHash: String(transactionHash).trim(),
      currency: resolvedCurrency,
      expiryDate,
      status: 'active',
      mode: resolvedMode,
    });

    // Trigger Merchant Webhook
    const saasWebhookUrl =
      plan.webhookUrl || process.env.NEXT_PUBLIC_DEFAULT_SAAS_WEBHOOK;

    if (saasWebhookUrl) {
      try {
        await fetch(saasWebhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Paynexa-Event': 'subscription.activated',
          },
          body: JSON.stringify({
            event: 'subscription.activated',
            mode: resolvedMode,
            data: {
              userAddress: normalizedAddress,
              userEmail: normalizedEmail,
              planId,
              amount: plan.price,
              currency: resolvedCurrency,
              expiryDate,
              transactionHash,
            },
          }),
        });
        console.log(`📡 Webhook signaled to merchant at ${saasWebhookUrl}`);
      } catch (webhookErr) {
        console.error('📡 Webhook delivery failed:', webhookErr);
      }
    }

    // Trigger Confirmation Email
    try {
      const environmentTag = resolvedMode === 'testnet' ? '[TEST MODE] ' : '';

      await resend.emails.send({
        from: 'Paynexa <onboarding@resend.dev>',
        to: normalizedEmail,
        subject: `${environmentTag}Payment Confirmed - Your Subscription is Active!`,
        html: `
          <div style="font-family: sans-serif; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px; max-width: 600px; margin: 0 auto;">
            <div style="text-align: center; margin-bottom: 24px;">
              <span style="background: ${resolvedMode === 'testnet' ? '#fef3c7' : '#dbeafe'}; color: ${resolvedMode === 'testnet' ? '#92400e' : '#1e40af'}; font-size: 11px; font-weight: bold; padding: 4px 12px; border-radius: 9999px; text-transform: uppercase; letter-spacing: 0.5px;">
                ${resolvedMode} Mode
              </span>
            </div>

            <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
              <tr>
                <td style="vertical-align: middle;">
                  ${
                    plan.logoUrl
                      ? `<img src="${plan.logoUrl}" alt="${plan.title} Logo" style="max-height: 48px; max-width: 160px; object-fit: contain; border-radius: 8px;" />`
                      : `<h2 style="margin: 0; color: #0f172a; font-size: 20px; font-weight: 800;">${plan.title}</h2>`
                  }
                </td>
                <td style="text-align: right; vertical-align: middle;">
                  <div style="display: inline-flex; align-items: center; gap: 4px; background: #f8fafc; padding: 6px 12px; border-radius: 8px; border: 1px solid #f1f5f9;">
                    <span style="font-size: 10px; font-weight: 800; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.5px;">Receipt via</span>
                    <span style="font-size: 11px; font-weight: 900; color: #1e40af; letter-spacing: -0.3px;">PAYNEXA</span>
                  </div>
                </td>
              </tr>
            </table>

            <hr style="border: 0; border-top: 1px solid #f1f5f9; margin-bottom: 24px;" />

            <h2 style="color: #2563eb; margin-top: 0; font-size: 22px; font-weight: 800;">Payment Successful!</h2>
            <p style="color: #334155; font-size: 15px; line-height: 1.5;">Your transaction was securely processed over the blockchain. Your account subscription access is now fully active.</p>

            <div style="background: #f8fafc; padding: 20px; border-radius: 12px; margin: 24px 0; border: 1px solid #f1f5f9;">
              <p style="margin: 0 0 8px 0; color: #475569; font-size: 14px;"><strong>Product / Plan:</strong> <span style="color: #0f172a;">${plan.title}</span></p>
              <p style="margin: 0 0 8px 0; color: #475569; font-size: 14px;"><strong>Amount Settled:</strong> <span style="color: #2563eb; font-weight: bold;">${plan.price} ${resolvedCurrency}</span></p>
              <p style="margin: 0; color: #475569; font-size: 14px;"><strong>Expiration Date:</strong> <span style="color: #0f172a;">${expiryDate.toLocaleString()}</span></p>
            </div>

            <p style="font-size: 12px; color: #64748b; background: #fafafa; padding: 14px; border-radius: 10px; border: 1px solid #f1f5f9; line-height: 1.4;">
              <strong style="color: #475569; font-size: 11px; text-transform: uppercase; tracking-wide: 0.5px;">On-Chain Tx Hash</strong><br />
              <code style="word-break: break-all; color: #0f172a; font-size: 12px; font-family: monospace;">${transactionHash}</code>
            </p>

            <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 28px 0;" />
            <p style="font-size: 11px; color: #94a3b8; text-align: center; letter-spacing: 0.3px;">
              This invoice is automated. Secured by Paynexa Cryptographic Payment Routing Infrastructure.
            </p>
          </div>
        `,
      });
      console.log('✅ Confirmation email sent to:', normalizedEmail);
    } catch (emailError) {
      console.error('❌ Email failed to send:', emailError);
    }

    return NextResponse.json({
      success: true,
      message: 'Subscription activated successfully',
      data: newSubscription,
    });
  } catch (error: any) {
    console.error('Subscription POST Error:', error);

    if (error?.code === 11000) {
      return NextResponse.json(
        { error: 'This transaction has already been processed.' },
        { status: 400 }
      );
    }

    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}