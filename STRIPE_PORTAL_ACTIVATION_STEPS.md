# Stripe Customer Portal - Activation Steps

## The Error You're Seeing

```
Error: No configuration provided and your test mode default configuration has not been created.
```

This means the Stripe Customer Portal is **not activated** in your Stripe Dashboard. This is a **required one-time setup** in Stripe's dashboard.

## Quick Fix (2 Minutes)

### Step 1: Go to Stripe Dashboard

Click this link: https://dashboard.stripe.com/test/settings/billing/portal

### Step 2: Make Sure You're in Test Mode

Look at the top right corner of the Stripe Dashboard - it should say **"Test mode"** with a toggle switch.

### Step 3: Click "Activate test link"

You'll see a big button that says **"Activate test link"** or **"Activate"**. Click it.

### Step 4: Save Default Configuration

After clicking activate, Stripe will show you the configuration page. Click **"Save changes"** at the bottom.

### Step 5: Done!

That's it! The Customer Portal is now active.

## Visual Guide

```
┌─────────────────────────────────────────────────────────┐
│  Stripe Dashboard                    [Test mode ▼]      │
├─────────────────────────────────────────────────────────┤
│                                                          │
│  Settings > Billing > Customer portal                   │
│                                                          │
│  ┌──────────────────────────────────────────────────┐  │
│  │                                                   │  │
│  │  Customer portal                                  │  │
│  │                                                   │  │
│  │  The customer portal is not activated.           │  │
│  │                                                   │  │
│  │  [ Activate test link ]  ← CLICK THIS BUTTON    │  │
│  │                                                   │  │
│  └──────────────────────────────────────────────────┘  │
│                                                          │
└─────────────────────────────────────────────────────────┘
```

## After Activation

Once activated, you'll see configuration options:

```
┌─────────────────────────────────────────────────────────┐
│  Customer portal configuration                          │
├─────────────────────────────────────────────────────────┤
│                                                          │
│  ✅ Customer information                                │
│  ✅ Payment methods                                     │
│  ✅ Invoices                                            │
│  ✅ Subscriptions                                       │
│     ├─ Cancellation: Enabled                           │
│     └─ Updates: Enabled                                │
│                                                          │
│  [ Save changes ]  ← CLICK TO SAVE                     │
│                                                          │
└─────────────────────────────────────────────────────────┘
```

## What to Configure (Recommended)

### 1. Subscription Cancellation

- ✅ Enable: "Customers can cancel subscriptions"
- Mode: "Cancel at the end of the billing period"

### 2. Subscription Updates

- ✅ Enable: "Customers can switch plans"
- Click "Add product" and select your product
- Select which plans customers can switch between

### 3. Payment Methods

- ✅ Enable: "Customers can update payment methods"

### 4. Invoices

- ✅ Enable: "Customers can view invoice history"

## Test It

After activation:

1. Go back to your test page
2. Click "Open Customer Portal" again
3. You should now see the Stripe Customer Portal!

## Important Notes

- ⚠️ **This is a Stripe Dashboard setting**, not a code configuration
- ⚠️ **Must be done in BOTH test and live modes** separately
- ⚠️ **One-time setup** - only needs to be done once per mode
- ⚠️ **Takes effect immediately** - no deployment needed

## If You Still See the Error

1. **Clear browser cache** - Sometimes Stripe caches the configuration
2. **Wait 1-2 minutes** - Configuration might take a moment to propagate
3. **Check you're in Test Mode** - Make sure the toggle says "Test mode"
4. **Try in incognito/private window** - Rules out browser cache issues

## Alternative: Use Stripe CLI

You can also test the portal configuration:

```bash
# Check if portal is configured
stripe get /v1/billing_portal/configurations

# If empty, you need to activate it in the dashboard
```

## Summary

**The Customer Portal MUST be activated in Stripe Dashboard before it can be used.**

1. Go to: https://dashboard.stripe.com/test/settings/billing/portal
2. Click "Activate test link"
3. Click "Save changes"
4. Try again!

This is a Stripe requirement and cannot be bypassed in code.
