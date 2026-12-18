# Stripe Customer Portal Setup Guide

## Quick Setup (5 Minutes)

### Step 1: Access Stripe Dashboard

1. Go to: https://dashboard.stripe.com/test/settings/billing/portal
2. Make sure you're in **Test Mode** (toggle in top right)

### Step 2: Activate Customer Portal

1. Click the **"Activate test link"** button
2. This creates the default configuration

### Step 3: Configure Features

#### A. Customer Information

- ✅ **Enable**: Allow customers to update email and address
- Click "Save changes"

#### B. Payment Methods

- ✅ **Enable**: Allow customers to update payment methods
- Click "Save changes"

#### C. Invoices

- ✅ **Enable**: Allow customers to view invoice history
- Click "Save changes"

#### D. Subscriptions - Cancellation

1. ✅ **Enable**: Allow customers to cancel subscriptions
2. **Cancellation mode**: Select "Cancel at the end of the billing period" (recommended)
3. ✅ **Enable**: Collect cancellation feedback (optional)
4. **Cancellation reasons**: Select relevant options:
   - Too expensive
   - Missing features
   - Switched to a competitor
   - Unused
   - Customer service
   - Too complex
   - Low quality
   - Other
5. Click "Save changes"

#### E. Subscriptions - Updates

1. ✅ **Enable**: Allow customers to switch plans
2. **Proration**: Select "Charge for time used" (recommended)
3. **Products to offer**:
   - Click "Add product"
   - Select your product(s)
   - Select which prices/plans customers can switch to
4. Click "Save changes"

### Step 4: Branding (Optional but Recommended)

1. **Business name**: Enter your business name
2. **Icon**: Upload your logo (recommended: 128x128px)
3. **Accent color**: Choose your brand color
4. **Privacy policy**: Add URL (e.g., `https://yourapp.com/privacy`)
5. **Terms of service**: Add URL (e.g., `https://yourapp.com/terms`)
6. Click "Save changes"

### Step 5: Test the Portal

1. Go back to your test page: `http://localhost:3000/static/subscription-test.html`
2. Create a subscription using checkout
3. Click "Open Customer Portal"
4. You should now see the Stripe Customer Portal!

## Detailed Configuration

### Subscription Update Configuration

If you want to allow plan changes, you need to specify which plans users can switch between:

1. Go to "Subscription updates" section
2. Click "Add product"
3. Select your product (e.g., "Quote Check Plans")
4. Select available prices:
   - ✅ Free Plan (if applicable)
   - ✅ Basic Plan
   - ✅ Premium Plan
   - ✅ Enterprise Plan
5. Set proration behavior:
   - **"Charge for time used"** (recommended) - Fair billing
   - **"None"** - Changes take effect next billing cycle
   - **"Always invoice"** - Create invoice even for $0 changes

### Cancellation Configuration

Configure how cancellations work:

1. **Immediate cancellation**:
   - User loses access immediately
   - No refund for unused time
   - Use for: Free trials, problematic users

2. **Cancel at period end** (recommended):
   - User keeps access until period ends
   - No refund needed
   - Better user experience
   - Use for: Most subscriptions

### Payment Method Configuration

Allow customers to:

- Add new payment methods
- Remove old payment methods
- Set default payment method
- Update billing details

## Visual Guide

### What Users See in Customer Portal

```
┌─────────────────────────────────────────┐
│  [Your Logo]     Quote Check            │
├─────────────────────────────────────────┤
│                                         │
│  Your Subscription                      │
│  ├─ Premium Plan - $99.00/month        │
│  ├─ Next payment: Nov 8, 2025          │
│  └─ [Update plan] [Cancel]             │
│                                         │
│  Payment Methods                        │
│  ├─ •••• 4242 (Expires 12/26)         │
│  └─ [Add payment method]               │
│                                         │
│  Billing History                        │
│  ├─ Oct 8, 2025 - $99.00 [Download]   │
│  ├─ Sep 8, 2025 - $99.00 [Download]   │
│  └─ [View all invoices]                │
│                                         │
│  [← Back to Quote Check]               │
└─────────────────────────────────────────┘
```

## Production Setup

### For Production Environment

1. Switch to **Live Mode** in Stripe Dashboard
2. Go to: https://dashboard.stripe.com/settings/billing/portal
3. Click "Activate" (not "Activate test link")
4. Configure same settings as test mode
5. Update webhook endpoint to production URL:
   - `https://yourdomain.com/api/webhooks/stripe`
6. Update environment variables:
   ```bash
   STRIPE_SECRET_KEY=sk_live_...
   STRIPE_WEBHOOK_SECRET=whsec_live_...
   ```

## Verification Checklist

After setup, verify:

- [ ] Customer Portal is activated in Stripe Dashboard
- [ ] Subscription cancellation is enabled
- [ ] Subscription updates are enabled and products are configured
- [ ] Payment method updates are enabled
- [ ] Invoice history is enabled
- [ ] Branding is configured (logo, colors, business name)
- [ ] Privacy policy and terms URLs are set
- [ ] Test portal works with a test subscription

## Quick Test

```bash
# 1. Create a test subscription
curl -X POST http://localhost:3000/api/subscription/checkout/price_xxx \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"success_url": "http://localhost:3000/success", "cancel_url": "http://localhost:3000/cancel"}'

# 2. Complete payment in Stripe Checkout

# 3. Open Customer Portal
curl -X POST http://localhost:3000/api/subscription/customer-portal \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"return_url": "http://localhost:3000/account"}'

# 4. Open the returned portal_url in browser
```

## Common Configuration Mistakes

### 1. Portal Not Activated

**Error**: "No configuration provided"
**Solution**: Click "Activate test link" in dashboard

### 2. No Products Configured for Updates

**Error**: Users can't see plan options
**Solution**: Add products in "Subscription updates" section

### 3. Wrong Mode (Test vs Live)

**Error**: Portal works in test but not production
**Solution**: Activate portal in BOTH test and live modes

### 4. Missing Branding

**Issue**: Portal looks generic
**Solution**: Add logo, colors, and business info

## Support Resources

- Stripe Customer Portal Docs: https://stripe.com/docs/billing/subscriptions/customer-portal
- Portal Configuration: https://dashboard.stripe.com/settings/billing/portal
- Test Cards: https://stripe.com/docs/testing

## Summary

The Stripe Customer Portal must be configured in your Stripe Dashboard before it can be used. This is a one-time setup that takes about 5 minutes. Once configured, all users can access the portal to manage their subscriptions without any additional code changes.
