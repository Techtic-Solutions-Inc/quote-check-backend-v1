# Webhook-Driven Subscription Upgrade Flow

## Overview

This document describes the proper webhook-driven flow for handling subscription upgrades, downgrades, and renewals. The key principle is: **The backend API should NEVER update the database immediately. All database updates must be triggered by webhook events after Stripe confirms the changes.**

## Architecture Principle

```
Frontend → Backend API → Stripe API → Webhooks → Database Updates
          (no DB update)              (confirms)  (source of truth)
```

## Flow Breakdown

### 1. Frontend Action

User clicks "Upgrade Plan" or "Downgrade Plan" button.

### 2. Backend API Endpoint (`POST /subscription/upgrade` or `/subscription/downgrade`)

**What it does:**

- ✅ Validates user has a payment method
- ✅ Retrieves current subscription from database
- ✅ Calls Stripe API to update subscription
- ✅ Returns success response with CURRENT subscription data (unchanged)
- ❌ **DOES NOT** update database

**Code location:** `src/modules/subscription/subscription.service.ts`

- `upgradeSubscription()` - handles upgrade logic
- `downgradeSubscription()` - handles downgrade logic

**Stripe API call:**

```typescript
// For upgrades
await stripe.subscriptions.update(subscriptionId, {
  items: [{ id: currentItem.id, price: newPriceId }],
  proration_behavior: "always_invoice", // Charge immediately
  billing_cycle_anchor: "now", // Start new cycle immediately
});

// For downgrades
await stripe.subscriptions.update(subscriptionId, {
  items: [{ id: currentItem.id, price: newPriceId }],
  proration_behavior: "none", // No proration
  billing_cycle_anchor: "unchanged", // Change at period end
});
```

**Response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Subscription upgraded successfully",
  "data": {
    "_id": "...",
    "sub_id": "sub_xxx",
    "status": "active",
    "price": 2999,
    "type": "basic",
    "previous_subscription": null
  }
}
```

### 3. Webhook Events

The backend now waits for Stripe webhook events to confirm the changes.

#### Event 1: `customer.subscription.updated`

**When fired:** Immediately when subscription is updated in Stripe

**Purpose:**

- Updates subscription metadata (status, price_id, etc.)
- Detects plan changes
- Updates quota based on new plan limits (if plan changed)

**What it does:**

- ✅ Logs the subscription change
- ✅ Updates subscription in database (metadata only)
- ✅ Updates quota if plan changed
- ❌ **DOES NOT** update billing periods
- ❌ **DOES NOT** mark payment as successful

**Important notes:**

- ⚠️ This event fires when subscription changes, but payment may still fail
- ⚠️ DO NOT mark payment as successful at this stage
- ⚠️ Wait for `invoice.payment_succeeded` to confirm payment

**Code location:** `src/modules/subscription/webhook.controller.ts`

- `handleSubscriptionUpdated()` method

**Logs:**

```
🔔 [subscription.updated] Subscription sub_xxx updated in Stripe
⚠️  [subscription.updated] NOTE: This event fires when subscription changes, but payment may still fail.
⚠️  [subscription.updated] DO NOT mark payment as successful yet - wait for invoice.payment_succeeded
📊 [subscription.updated] Current price: price_xxx, Status: active
🔄 [subscription.updated] PLAN CHANGE DETECTED: price_old → price_new
📨 [subscription.updated] This could be upgrade/downgrade. Waiting for invoice.payment_succeeded to confirm payment.
✅ [subscription.updated] Database updated (billing periods NOT updated - waiting for invoice.payment_succeeded)
```

#### Event 2: `invoice.payment_succeeded` ✅ SOURCE OF TRUTH

**When fired:** After payment is successfully processed

**Purpose:**

- **THIS IS THE SOURCE OF TRUTH**
- Confirms payment was successful
- Updates billing periods with correct dates from invoice
- Resets quotas for new billing cycle or plan change

**What it does:**

- ✅ Extracts billing period dates from invoice line items
- ✅ Updates `current_period_start` and `current_period_end` in database
- ✅ Resets quota for:
  - `subscription_cycle` (renewals)
  - `subscription_update` (upgrades/downgrades)
- ✅ Marks subscription as confirmed

**Code location:** `src/modules/subscription/webhook.controller.ts`

- `handleInvoicePaymentSucceeded()` method

**Logs:**

```
✅ [invoice.payment_succeeded] 🎉 PAYMENT CONFIRMED - This is the SOURCE OF TRUTH
📨 [invoice.payment_succeeded] Invoice: in_xxx, Reason: subscription_update, Status: paid
📨 [invoice.payment_succeeded] Customer: cus_xxx, Subscription: sub_xxx
📅 [invoice.payment_succeeded] Billing period from invoice: 2025-10-10T00:00:00.000Z → 2025-11-10T00:00:00.000Z
💾 [invoice.payment_succeeded] Updating billing periods in database after payment confirmed
✅ [invoice.payment_succeeded] Billing periods updated successfully
⬆️  [invoice.payment_succeeded] UPGRADE/DOWNGRADE - Resetting quota for plan change
✅ [invoice.payment_succeeded] Quota reset complete for plan change
🎉 [invoice.payment_succeeded] ALL UPDATES COMPLETE - Subscription upgrade/renewal confirmed
```

#### Event 3: `invoice.payment_failed` ❌ PAYMENT FAILURE

**When fired:** If payment fails (insufficient funds, card declined, etc.)

**Purpose:**

- Handles payment failures
- Reverts to previous plan for upgrade failures
- Allows Stripe to retry payments for renewals

**What it does:**

**For upgrades (`billing_reason: "subscription_update"`):**

- ✅ Fetches subscription to get `previous_subscription` data
- ✅ Reverts subscription in Stripe to previous price
- ✅ Updates database to reflect previous plan
- ✅ Clears `previous_subscription` field

**For renewals (`billing_reason: "subscription_cycle"`):**

- ✅ Logs the failure
- ✅ Allows subscription to move to `past_due` status
- ✅ Lets Stripe automatically retry payment

**Code location:** `src/modules/subscription/webhook.controller.ts`

- `handleInvoicePaymentFailed()` method

**Logs:**

```
❌ [invoice.payment_failed] 💳 PAYMENT FAILED - Upgrade/renewal did not complete
📨 [invoice.payment_failed] Invoice: in_xxx, Reason: subscription_update
📨 [invoice.payment_failed] Customer: cus_xxx, Subscription: sub_xxx
💳 [invoice.payment_failed] Payment error: Your card was declined.
🔄 [invoice.payment_failed] This was an upgrade/downgrade attempt - need to revert to previous plan
⬅️  [invoice.payment_failed] Reverting to previous plan: Basic Plan (price_xxx)
✅ [invoice.payment_failed] Reverted to previous plan in Stripe
✅ [invoice.payment_failed] Database updated to reflect previous plan
⏳ [invoice.payment_failed] Subscription will remain in current state. Stripe will retry payment automatically.
📨 [invoice.payment_failed] customer.subscription.updated webhook will update status to past_due
```

## Webhook Event Sequence

### Successful Upgrade

```
1. User clicks "Upgrade"
2. API calls Stripe → Returns success (DB not updated)
3. customer.subscription.updated → Updates metadata, quota
4. invoice.payment_succeeded → Updates billing periods, confirms payment ✅
```

### Failed Upgrade

```
1. User clicks "Upgrade"
2. API calls Stripe → Returns success (DB not updated)
3. customer.subscription.updated → Updates metadata, quota
4. invoice.payment_failed → Reverts to previous plan ❌
5. customer.subscription.updated → Updates status to active (previous plan)
```

### Successful Renewal

```
1. Stripe triggers renewal automatically
2. customer.subscription.updated → Updates metadata
3. invoice.payment_succeeded → Updates billing periods, resets quota ✅
```

### Failed Renewal

```
1. Stripe triggers renewal automatically
2. customer.subscription.updated → Updates metadata
3. invoice.payment_failed → Logs failure, lets Stripe retry ❌
4. customer.subscription.updated → Updates status to past_due
5. [Stripe retries payment automatically]
```

## Database Schema

### Subscription Model

```typescript
{
  sub_id: string,              // Stripe subscription ID
  user_id: ObjectId,           // User reference
  price_id: string,            // Current Stripe price ID
  type: string,                // Plan type (free, basic, premium, etc.)
  price: number,               // Current price in cents
  status: string,              // active, past_due, canceled, etc.
  current_period_start: string, // UTC timestamp
  current_period_end: string,   // UTC timestamp
  cancel_at_period_end: boolean,
  previous_subscription: {      // Stores previous plan for reverting
    price_id: string,
    type: string,
    name: string,
    scheduled_at_period_end?: boolean
  }
}
```

## Key Methods

### Subscription Service

#### `upgradeSubscription(userId, newPriceId)`

- Validates payment method
- Validates new plan exists and is higher priced
- Stores previous plan in `previous_subscription`
- Calls Stripe to upgrade
- Returns CURRENT subscription (unchanged)

#### `downgradeSubscription(userId, newPriceId)`

- Validates payment method
- Validates new plan exists and is lower priced
- Stores previous plan in `previous_subscription`
- Calls Stripe to schedule downgrade at period end
- Returns CURRENT subscription (unchanged)

#### `updateSubscriptionFromWebhook(data)`

- Updates subscription metadata from webhook
- Skips billing period updates (unless explicitly allowed)
- Called by `customer.subscription.updated` webhook

#### `updateSubscriptionBillingPeriodFromInvoice(subId, start, end, customerId)`

- Updates billing periods from invoice data
- Called by `invoice.payment_succeeded` webhook
- This is the SOURCE OF TRUTH for billing dates

#### `handleSubscriptionCycleRenewal(customerId, subscriptionId)`

- Resets quota for new billing cycle
- Called by `invoice.payment_succeeded` webhook
- Handles both renewals and plan changes

#### `getSubscriptionByStripeId(stripeSubscriptionId)`

- Fetches subscription by Stripe ID
- Used by payment failure handler

#### `revertToPreviousPlan(stripeSubscriptionId, customerId)`

- Reverts subscription to previous plan
- Clears `previous_subscription` field
- Called when upgrade payment fails

### Stripe Service

#### `upgradeSubscription(subscriptionId, newPriceId)`

- Updates subscription in Stripe
- Uses `proration_behavior: "always_invoice"`
- Uses `billing_cycle_anchor: "now"`
- Cancels any pending downgrades

#### `downgradeSubscription(subscriptionId, newPriceId)`

- Schedules downgrade at period end
- Uses `proration_behavior: "none"`
- Uses `billing_cycle_anchor: "unchanged"`

#### `updateSubscriptionPrice(subscriptionId, itemId, priceId)`

- Updates subscription to specific price
- Used for reverting failed upgrades
- Uses `proration_behavior: "none"`

## Testing the Flow

### Test Successful Upgrade

1. Create user with Basic plan
2. Call upgrade API to Premium plan
3. Verify API returns current data (Basic plan)
4. Check webhook logs for:
   - `customer.subscription.updated` (updates metadata)
   - `invoice.payment_succeeded` (confirms payment, updates periods)
5. Verify database has Premium plan with correct billing periods
6. Verify quota was reset

### Test Failed Upgrade

1. Create user with Basic plan
2. Use test card that will be declined (e.g., `4000000000000002`)
3. Call upgrade API to Premium plan
4. Check webhook logs for:
   - `customer.subscription.updated` (updates metadata)
   - `invoice.payment_failed` (reverts to Basic)
   - `customer.subscription.updated` (confirms Basic plan active)
5. Verify database still has Basic plan
6. Verify `previous_subscription` is cleared

### Test Downgrade

1. Create user with Premium plan
2. Call downgrade API to Basic plan
3. Verify API returns current data (Premium plan)
4. Verify `previous_subscription` has Basic plan info with `scheduled_at_period_end: true`
5. Wait for billing period to end (or use Stripe test clock)
6. Check webhook logs for:
   - `customer.subscription.updated` (plan changes at period end)
   - `invoice.payment_succeeded` (confirms payment for new Basic plan)
7. Verify database has Basic plan with correct billing periods

## Stripe Webhook Configuration

### Required Webhooks

Enable these events in Stripe Dashboard → Webhooks:

1. ✅ `customer.subscription.updated`
2. ✅ `invoice.payment_succeeded`
3. ✅ `invoice.payment_failed`

### Webhook Endpoint

```
POST /webhooks/stripe
```

### Webhook Signing

- Webhook secret must be configured in `.env`
- Signature verification is automatic
- All webhook events are verified before processing

## Benefits of This Approach

1. **Data Consistency:** Database always reflects Stripe's actual state
2. **Payment Confirmation:** No premature updates before payment succeeds
3. **Error Handling:** Automatic reversion on payment failures
4. **Audit Trail:** Complete webhook logs for debugging
5. **Race Condition Prevention:** Webhooks are sequential and ordered
6. **Test Clock Compatible:** Works with Stripe test clocks for testing

## Common Pitfalls to Avoid

❌ **DON'T update database in API endpoint**

- Wait for webhook confirmation

❌ **DON'T trust `customer.subscription.updated` for billing periods**

- Use `invoice.payment_succeeded` line items instead

❌ **DON'T mark payment successful in `customer.subscription.updated`**

- Payment can still fail after this event

❌ **DON'T cancel subscription immediately on payment failure**

- Let Stripe retry payments automatically

❌ **DON'T use subscription object's `current_period_start/end` directly**

- Use invoice line items or subscription items for accurate periods

## Debugging

### Enable Detailed Logging

All webhook handlers have comprehensive logging. Check logs for:

- Event type and ID
- Billing reason
- Period dates from invoice
- Payment status
- Error messages

### Webhook Event History

View all webhook events in Stripe Dashboard:

1. Go to Developers → Webhooks
2. Click on your webhook endpoint
3. View event history and responses

### Resend Failed Webhooks

If webhook fails:

1. Go to Stripe Dashboard → Webhooks
2. Find the failed event
3. Click "Resend event"
4. Check your logs for the result

## Summary

**The Golden Rule:**

> Backend API endpoints should ONLY call Stripe and return current data.
> ALL database updates happen in webhook handlers after Stripe confirms the changes.

**Event Priority:**

1. `invoice.payment_succeeded` = SOURCE OF TRUTH (billing periods, payment confirmation)
2. `customer.subscription.updated` = Metadata updates (status, price_id)
3. `invoice.payment_failed` = Error handling (revert or retry)

This ensures your database is always in sync with Stripe and payments are never confirmed prematurely.
