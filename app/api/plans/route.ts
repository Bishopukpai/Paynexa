import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import dbConnect from '../../lib/db';
import Plan from '../../models/Plans';
import Business from '../../models/Business';
import { createClient } from '@supabase/supabase-js';
import { authOptions } from '../../lib/auth';

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

const ALLOWED_LOGO_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

const ALLOWED_PLAN_CURRENCIES = ['USDC', 'USDT', 'ETH'] as const;
const ALLOWED_INTERVALS = ['hourly', 'daily', 'monthly', 'yearly'];
const ALLOWED_MODES = ['testnet', 'production'];

function getSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    return null;
  }

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

async function authorizePlanMutation(
  req: Request,
  planBusinessAddress: string,
  bodyAddress?: string
) {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    return {
      ok: false as const,
      status: 401,
      message: 'Authentication required.',
    };
  }

  const normalizedOwner = (planBusinessAddress || '').toLowerCase().trim();

  const sessionUser = session.user as {
    id?: string;
    email?: string | null;
    address?: string | null;
    walletAddress?: string | null;
  };

  const sessionWallet = (
    sessionUser.walletAddress ||
    sessionUser.address ||
    ''
  )
    .toLowerCase()
    .trim();

  const { searchParams } = new URL(req.url);

  const providedAddress = (
    bodyAddress ||
    searchParams.get('address') ||
    ''
  )
    .toLowerCase()
    .trim();

  if (sessionWallet) {
    if (sessionWallet !== normalizedOwner) {
      return {
        ok: false as const,
        status: 403,
        message: 'You do not have permission to modify this plan.',
      };
    }

    if (providedAddress && providedAddress !== sessionWallet) {
      return {
        ok: false as const,
        status: 403,
        message: 'Wallet address mismatch with authenticated session.',
      };
    }

    return { ok: true as const };
  }

  const normalizedEmail = sessionUser.email?.toLowerCase().trim();

  const merchant = await Business.findOne({
    $or: [
      { walletAddress: normalizedOwner },
      ...(normalizedEmail ? [{ email: normalizedEmail }] : []),
    ],
  }).select('walletAddress email');

  if (!merchant) {
    return {
      ok: false as const,
      status: 403,
      message: 'Authenticated merchant does not own this plan.',
    };
  }

  const merchantWallet = (merchant.walletAddress || '').toLowerCase().trim();
  const merchantEmail = (merchant.email || '').toLowerCase().trim();
  const emailMatches = Boolean(normalizedEmail && merchantEmail === normalizedEmail);

  // If the merchant record was found by email and has no wallet bound yet,
  // bind the connected businessAddress instead of falsely rejecting.
  if (!merchantWallet && emailMatches) {
    await Business.updateOne(
      { _id: merchant._id },
      { $set: { walletAddress: normalizedOwner } }
    );
  } else if (merchantWallet !== normalizedOwner && !emailMatches) {
    return {
      ok: false as const,
      status: 403,
      message: 'Authenticated merchant does not own this plan.',
    };
  }

  if (providedAddress && providedAddress !== normalizedOwner) {
    return {
      ok: false as const,
      status: 403,
      message: 'Wallet address mismatch.',
    };
  }

  return { ok: true as const };
}

function isValidWalletAddress(address: string) {
  return /^0x[a-fA-F0-9]{40}$/.test(address);
}

function isValidWebhookUrl(value: string) {
  try {
    const parsed = new URL(value);
    return ['http:', 'https:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

/**
- GET: Fetch a specific plan or all plans for a business address.
 */
export async function GET(req: Request) {
  try {
    await dbConnect();

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const address = searchParams.get('address');

    if (id) {
      const plan = await Plan.findById(id);

      if (!plan) {
        return NextResponse.json(
          { success: false, message: 'Plan not found' },
          { status: 404 }
        );
      }

      const merchant = await Business.findOne({
        walletAddress: plan.businessAddress.toLowerCase(),
      }).select('image companyLogo name');

      const dynamicLogo =
        merchant?.image ||
        merchant?.companyLogo ||
        plan.logoUrl ||
        '';

      const planWithBranding = {
        ...plan.toObject(),
        logoUrl: dynamicLogo,
        merchantName: merchant?.name || 'Premium Merchant',
      };

      return NextResponse.json({
        success: true,
        data: planWithBranding,
      });
    }

    if (address) {
      const plans = await Plan.find({
        businessAddress: address.toLowerCase(),
      }).sort({
        createdAt: -1,
      });

      return NextResponse.json({
        success: true,
        data: plans,
      });
    }

    return NextResponse.json(
      {
        success: false,
        message: 'Missing id or address parameter',
      },
      { status: 400 }
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        message: error.message,
        error: error.message,
      },
      { status: 500 }
    );
  }
}

/**
- POST: Create a subscription plan with optional Supabase logo upload.
 */
export async function POST(req: Request) {
  try {
    await dbConnect();

    const data = await req.formData();

    const businessAddress = String(
      data.get('businessAddress') || ''
    )
      .trim()
      .toLowerCase();

    const title = String(data.get('title') || '').trim();
    const price = String(data.get('price') || '').trim();
    const interval = String(data.get('interval') || '').trim();
    const webhookUrl = String(data.get('webhookUrl') || '').trim();

    const submittedCurrency = String(
      data.get('currency') || 'USDT'
    )
      .trim()
      .toUpperCase();

    const mode = String(data.get('mode') || '').trim();
    const logoEntry = data.get('logo');

    // Required fields
    if (
      !businessAddress ||
      !title ||
      !price ||
      !interval ||
      !webhookUrl ||
      !mode
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Missing required fields: businessAddress, title, price, interval, webhookUrl, or mode.',
        },
        { status: 400 }
      );
    }

    // Validate wallet address
    if (!isValidWalletAddress(businessAddress)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid business wallet address.',
        },
        { status: 400 }
      );
    }

    // Verify authenticated merchant owns this wallet
    const authCheck = await authorizePlanMutation(
      req,
      businessAddress,
      businessAddress
    );

    if (!authCheck.ok) {
      return NextResponse.json(
        {
          success: false,
          message: authCheck.message,
        },
        { status: authCheck.status }
      );
    }

    // Validate plan title
    if (!title) {
      return NextResponse.json(
        {
          success: false,
          message: 'Plan title cannot be empty.',
        },
        { status: 400 }
      );
    }

    // Validate price
    const numericPrice = Number(price);

    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Price must be a valid number greater than 0.',
        },
        { status: 400 }
      );
    }

    // Validate interval
    const submittedInterval = interval.toLowerCase();

    if (!ALLOWED_INTERVALS.includes(submittedInterval)) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Invalid interval. Use: hourly, daily, monthly, or yearly.',
        },
        { status: 400 }
      );
    }

    // Validate currency
    if (
      !ALLOWED_PLAN_CURRENCIES.includes(
        submittedCurrency as (typeof ALLOWED_PLAN_CURRENCIES)[number]
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Invalid currency. Supported currencies are USDC, USDT, and ETH.',
        },
        { status: 400 }
      );
    }

    const normalizedCurrency = submittedCurrency;

    // Validate mode
    const submittedMode = mode.toLowerCase();

    if (!ALLOWED_MODES.includes(submittedMode)) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Invalid mode context configuration. Use: testnet or production.',
        },
        { status: 400 }
      );
    }

    // Validate webhook URL
    if (!isValidWebhookUrl(webhookUrl)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Webhook URL must be a valid HTTP or HTTPS URL.',
        },
        { status: 400 }
      );
    }

    let logoUrl = '';

    const isUploadedFile =
      logoEntry &&
      typeof logoEntry === 'object' &&
      'arrayBuffer' in logoEntry &&
      (logoEntry as File).size > 0;

    // Optional logo upload
    if (isUploadedFile) {
      const logoFile = logoEntry as File;

      if (logoFile.size > MAX_LOGO_BYTES) {
        return NextResponse.json(
          {
            success: false,
            message: 'Logo file must be 2MB or smaller.',
            error: 'LOGO_TOO_LARGE',
          },
          { status: 400 }
        );
      }

      const contentType = (logoFile.type || '').toLowerCase();

      if (
        contentType &&
        !ALLOWED_LOGO_TYPES.has(contentType)
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              'Unsupported logo format. Use PNG, JPEG, WEBP, or GIF.',
            error: 'UNSUPPORTED_LOGO_TYPE',
          },
          { status: 400 }
        );
      }

      const supabase = getSupabaseAdminClient();

      if (!supabase) {
        return NextResponse.json(
          {
            success: false,
            message:
              'Storage is not configured on the server (missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY).',
            error: 'SUPABASE_CONFIG_MISSING',
          },
          { status: 500 }
        );
      }

      const rawExt =
        logoFile.name?.split('.').pop()?.toLowerCase() || 'png';

      const safeExt = /^[a-z0-9]+$/.test(rawExt)
        ? rawExt
        : 'png';

      const fileName = `${Date.now()}-${Math.random()
        .toString(36)
        .substring(7)}.${safeExt}`;

      const arrayBuffer = await logoFile.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      const { error: uploadError } = await supabase.storage
        .from('logos')
        .upload(fileName, buffer, {
          contentType: contentType || 'image/png',
          upsert: true,
        });

      if (uploadError) {
        console.error(
          'SUPABASE_LOGO_UPLOAD_ERROR:',
          uploadError
        );

        return NextResponse.json(
          {
            success: false,
            message: `Supabase Storage Upload Failed: ${uploadError.message}`,
            error: `Supabase Storage Upload Failed: ${uploadError.message}`,
          },
          { status: 400 }
        );
      }

      const { data: publicUrlData } = supabase.storage
        .from('logos')
        .getPublicUrl(fileName);

      logoUrl = publicUrlData.publicUrl;
    }

    // Create plan
    const newPlan = await Plan.create({
      businessAddress,
      title,
      price: numericPrice,
      currency: normalizedCurrency,
      interval: submittedInterval,
      webhookUrl,
      logoUrl,
      mode: submittedMode,
      active: true,
    });

    return NextResponse.json({
      success: true,
      message: 'Plan created successfully',
      data: newPlan,
    });
  } catch (error: any) {
    console.error('PLAN_POST_ERROR:', error.message);

    return NextResponse.json(
      {
        success: false,
        message: error.message || 'Internal Server Error',
        error: error.message || 'Internal Server Error',
      },
      { status: 500 }
    );
  }
}

/**
- PUT: Update an existing subscription plan.
 */
export async function PUT(req: Request) {
  try {
    await dbConnect();

    const body = await req.json();

    const {
      id,
      address,
      title,
      price,
      currency,
      webhookUrl,
      active,
      mode,
    } = body ?? {};

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Missing plan id.',
        },
        { status: 400 }
      );
    }

    const existingPlan = await Plan.findById(id);

    if (!existingPlan) {
      return NextResponse.json(
        {
          success: false,
          message: 'Plan not found.',
        },
        { status: 404 }
      );
    }

    const authCheck = await authorizePlanMutation(
      req,
      existingPlan.businessAddress,
      address
    );

    if (!authCheck.ok) {
      return NextResponse.json(
        {
          success: false,
          message: authCheck.message,
        },
        { status: authCheck.status }
      );
    }

    const updates: Record<string, unknown> = {};

    if (title !== undefined) {
      const trimmedTitle = String(title).trim();

      if (!trimmedTitle) {
        return NextResponse.json(
          {
            success: false,
            message: 'Plan title cannot be empty.',
          },
          { status: 400 }
        );
      }

      updates.title = trimmedTitle;
    }

    if (price !== undefined) {
      const numericPrice = Number(price);

      if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
        return NextResponse.json(
          {
            success: false,
            message: 'Price must be a valid number greater than 0.',
          },
          { status: 400 }
        );
      }

      updates.price = numericPrice;
    }

    // Allow currency updates using the same supported currencies.
    if (currency !== undefined) {
      const normalizedCurrency = String(currency)
        .trim()
        .toUpperCase();

      if (
        !ALLOWED_PLAN_CURRENCIES.includes(
          normalizedCurrency as (typeof ALLOWED_PLAN_CURRENCIES)[number]
        )
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              'Invalid currency. Supported currencies are USDC, USDT, and ETH.',
          },
          { status: 400 }
        );
      }

      updates.currency = normalizedCurrency;
    }

    if (webhookUrl !== undefined) {
      const trimmedWebhook = String(webhookUrl).trim();

      if (!isValidWebhookUrl(trimmedWebhook)) {
        return NextResponse.json(
          {
            success: false,
            message: 'Invalid webhook URL. Use HTTP or HTTPS.',
          },
          { status: 400 }
        );
      }

      updates.webhookUrl = trimmedWebhook;
    }

    if (typeof active === 'boolean') {
      updates.active = active;
    }

    if (mode !== undefined) {
      const normalizedMode = String(mode).toLowerCase();

      if (!ALLOWED_MODES.includes(normalizedMode)) {
        return NextResponse.json(
          {
            success: false,
            message: 'Mode must be testnet or production.',
          },
          { status: 400 }
        );
      }

      updates.mode = normalizedMode;
    }

    const updatedPlan = await Plan.findByIdAndUpdate(
      id,
      { $set: updates },
      {
        new: true,
        runValidators: true,
      }
    );

    return NextResponse.json({
      success: true,
      data: updatedPlan,
    });
  } catch (error: any) {
    console.error('PLAN_PUT_ERROR:', error.message);

    return NextResponse.json(
      {
        success: false,
        message: error.message,
        error: error.message,
      },
      { status: 500 }
    );
  }
}

/**
- DELETE: Delete an existing subscription plan.
 */
export async function DELETE(req: Request) {
  try {
    await dbConnect();

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          message: 'Missing plan id parameter',
        },
        { status: 400 }
      );
    }

    const plan = await Plan.findById(id);

    if (!plan) {
      return NextResponse.json(
        {
          success: false,
          message: 'Plan not found',
        },
        { status: 404 }
      );
    }

    const authCheck = await authorizePlanMutation(
      req,
      plan.businessAddress
    );

    if (!authCheck.ok) {
      return NextResponse.json(
        {
          success: false,
          message: authCheck.message,
        },
        { status: authCheck.status }
      );
    }

    if (
      plan.logoUrl &&
      plan.logoUrl.includes('/storage/v1/object/public/logos/')
    ) {
      const fileName = plan.logoUrl
        .split('/storage/v1/object/public/logos/')[1]
        ?.split('?')[0];

      const supabase = getSupabaseAdminClient();

      if (fileName && supabase) {
        const { error: storageError } = await supabase.storage
          .from('logos')
          .remove([fileName]);

        if (storageError) {
          console.warn(
            'Failed to remove plan logo from Supabase:',
            storageError.message
          );
        }
      }
    }

    await Plan.findByIdAndDelete(id);

    return NextResponse.json({
      success: true,
      message: 'Plan deleted successfully',
      deletedId: id,
    });
  } catch (error: any) {
    console.error('PLAN_DELETE_ERROR:', error.message);

    return NextResponse.json(
      {
        success: false,
        message: error.message || 'Failed to delete plan',
        error: error.message,
      },
      { status: 500 }
    );
  }
}