# Stripe Customer Portal Troubleshooting

## Issue: Portal Configuration Not Created

If you're seeing this error:

```
Error: No configuration provided and your test mode default configuration has not been created.
```

This means the Customer Portal has not been activated in your Stripe Dashboard.

## Why This Happens

The Stripe Customer Portal **CANNOT be created programmatically**. It must be activated manually through the Stripe Dashboard. This is a Stripe security and compliance requirement.

## Solution: Manual Activation Required

### Step-by-Step Instructions

#### 1. Login to Stripe Dashboard

Go to: https://dashboard.stripe.com

#### 2. Switch to Test Mode

- Look at the top right corner
- Make sure the toggle says **"Test mode"** (not "Live mode")
- If it says "Live mode", click it to switch to Test mode

#### 3. Navigate to Customer Portal Settings

- Click on **"Settings"** (gear icon) in the left sidebar
- Click on **"Billing"**
- Click on **"Customer portal"**

**Direct link**: https://dashboard.stripe.com/test/settings/billing/portal

#### 4. Activate the Portal

You should see one of these:

**Option A: "Activate test link" button**

- Click the button
- Portal will be activated with default settings

**Option B: Configuration page already visible**

- Portal might already be activated
- Scroll to bottom and click "Save changes"

#### 5. Verify Activation

After activation, you should see:

- Configuration options (Customer information, Payment methods, etc.)
- A preview of the portal
- "Portal is active" status

## Alternative: Check Current Configuration

Run this command to check if portal is configured:

```bash
curl https://api.stripe.com/v1/billing_portal/configurations \
  -u sk_test_YOUR_SECRET_KEY:
```

If the response is empty or shows no configurations, the portal is not activated.

## Common Issues

### Issue 1: "I don't see the Activate button"

**Possible causes:**

- Portal might already be activated
- You're in Live mode instead of Test mode
- Account doesn't have billing features enabled

**Solution:**

- Switch to Test mode
- Look for configuration options instead of activate button
- Contact Stripe support if billing features are missing

### Issue 2: "I activated it but still getting error"

**Possible causes:**

- Configuration not saved
- Browser cache
- Wrong API key (using live key instead of test key)

**Solution:**

- Make sure you clicked "Save changes" after activation
- Clear browser cache or try incognito mode
- Verify you're using test mode secret key: `sk_test_...`
- Wait 1-2 minutes for configuration to propagate

### Issue 3: "Portal shows but no subscription options"

**Possible causes:**

- Subscription updates not configured
- No products added to portal configuration

**Solution:**

- Go to "Subscription updates" section
- Click "Add product"
- Select your product and available prices
- Save changes

## Temporary Workaround (Until Portal is Activated)

If you can't activate the portal right now, you can temporarily use direct Stripe API calls. However, this requires building custom UI and is NOT recommended.

### Alternative Approach (Not Recommended)

Keep the custom endpoints we removed:

- `POST /api/subscription/change` - For plan changes
- `POST /api/subscription/cancel` - For cancellations

But this means:

- ❌ You need to build custom UI
- ❌ More code to maintain
- ❌ Missing features (payment updates, invoices, etc.)
- ❌ Security concerns for payment method updates

**It's much better to activate the Customer Portal!**

## Verification Steps

After activation, test with this curl command:

```bash
# Get your Stripe customer ID from database
# Then test portal session creation:

curl -X POST http://localhost:3000/api/subscription/customer-portal \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "return_url": "http://localhost:3000/account"
  }'
```

**Expected response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Customer portal session created successfully",
  "data": {
    "portal_url": "https://billing.stripe.com/session/bps_..."
  }
}
```

**If you still get the error:**

- Portal is not activated
- You're using wrong Stripe account
- Configuration wasn't saved

## Contact Stripe Support

If you've tried everything and it still doesn't work:

1. Go to: https://support.stripe.com
2. Click "Contact Support"
3. Describe the issue: "Cannot activate Customer Portal in test mode"
4. They can check your account and help activate it

## Summary

**The Stripe Customer Portal MUST be activated in the Stripe Dashboard.**

There is no way to bypass this or do it programmatically. It's a required one-time setup that takes 2 minutes.

**Steps:**

1. Go to https://dashboard.stripe.com/test/settings/billing/portal
2. Click "Activate test link"
3. Click "Save changes"
4. Try your Customer Portal endpoint again

That's it!
