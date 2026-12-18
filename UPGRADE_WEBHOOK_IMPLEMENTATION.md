# Upgrade Webhook Implementation - Complete Guide

## Overview

This document describes the complete implementation of webhook-driven subscription upgrades. The key principle: **Backend API calls Stripe only. Database updates happen ONLY in webhooks after payment confirmation.**

## Architecture

```
User Action → API Endpoint → Stripe API Update → Webhooks → Database Update
              (no DB write)                        (confirms) (source of truth)
```

## Implementation Details

### 1. API Endpoint: `POST /subscription/upgrade`

**Location:** `src/modules/subscription/subscription.service.ts` → `upgradeSubscription()`

**What it does:**

- ✅ Validates user has payment method
- ✅ Validates new plan exists and is higher priced
- ✅ **Stores current plan in `previous_subscription` field** (for potential revert)
- ✅ Calls Stripe API to update subscription
- ✅ Returns **current** subscription data (unchanged from DB)
- ❌ **DOES NOT** update database

**Stripe API Call:**

```typescript
await stripe.subscriptions.update(subscriptionId, {
  items: [{ id: subscription_item_id, price: new_price_id }],
  proration_behavior: "create_prorations", // Creates prorations and charges immediately
});
```

**Response (unchanged from DB):**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Subscription upgraded successfully",
  "data": {
    "_id": "...",
    "sub_id": "sub_xxx",
    "status": "active",
    "price": 999, // Old price
    "type": "basic", // Old plan
    "previous_subscription": null
  }
}
```

### 2. Webhook Event 1: `customer.subscription.updated`

**Location:** `src/modules/subscription/webhook.controller.ts` → `handleSubscriptionUpdated()`

**When fired:** Immediately when subscription is updated in Stripe

**What it does:**

- ✅ Logs subscription change
- ✅ Updates subscription metadata (status, etc.)
- ✅ Updates quota based on new plan limits
- ❌ **DOES NOT** update billing periods
- ❌ **DOES NOT** mark payment as successful

**Purpose:**

- Detects plan changes
- Updates quota proactively (before payment confirms)
- Logs warning that payment may still fail

**Important Notes:**

- ⚠️ This event fires when subscription changes, but payment can still fail
- ⚠️ DO NOT mark payment as successful at this stage
- ⚠️ Billing periods are NOT updated here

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

### 3. Webhook Event 2: `invoice.payment_succeeded` ✅ SOURCE OF TRUTH

**Location:**

- `src/modules/subscription/webhook.controller.ts` → `handleInvoicePaymentSucceeded()`
- `src/modules/subscription/subscription.service.ts` → `updateSubscriptionFromInvoicePaymentSucceeded()`

**When fired:** After payment is successfully processed

**What it does:**
This is the **SOURCE OF TRUTH** that updates ALL subscription fields from the invoice:

| Field                   | Source                               | Description                                                 |
| ----------------------- | ------------------------------------ | ----------------------------------------------------------- |
| `price_id`              | `invoice.lines.data[0].price.id`     | New plan's Stripe price ID                                  |
| `type`                  | From plan lookup using `price_id`    | Plan type (basic, premium, etc.)                            |
| `price`                 | From plan lookup using `price_id`    | Plan price in cents                                         |
| `current_period_start`  | `invoice.lines.data[0].period.start` | New billing cycle start (converted to UTC ISO)              |
| `current_period_end`    | `invoice.lines.data[0].period.end`   | New billing cycle end (converted to UTC ISO)                |
| `latest_invoice`        | `invoice.id`                         | Latest invoice ID                                           |
| `status`                | Fetched from Stripe subscription     | Current subscription status                                 |
| `previous_subscription` | Stored before update                 | Previous plan details with `scheduled_at_period_end: false` |

**Important Logic:**

1. **Extract invoice line item:**

   ```typescript
   const subscriptionLine = invoice.lines.data.find(
     (line) => line.type === "subscription"
   );
   ```

2. **Store previous plan (if plan changed):**

   ```typescript
   if (subscriptionLine.price.id !== subscription.price_id) {
     subscription.previous_subscription = {
       price_id: subscription.price_id,
       type: subscription.type,
       name: current_plan.name,
       scheduled_at_period_end: false, // Upgrade applies immediately
     };
   }
   ```

3. **Validate billing periods:**

   ```typescript
   if (periodStart === periodEnd) {
     // Log error and abort - invalid data
   }
   ```

4. **Update all fields:**

   ```typescript
   subscription.price_id = subscriptionLine.price.id;
   subscription.type = new_plan.type;
   subscription.price = new_plan.unit_amount;
   subscription.current_period_start = convertUnixToUTC(periodStart);
   subscription.current_period_end = convertUnixToUTC(periodEnd);
   subscription.latest_invoice = invoice.id;
   subscription.status = stripe_subscription.status;
   await subscription.save();
   ```

5. **Reset quota:**
   ```typescript
   if (invoice.billing_reason === "subscription_update") {
     await handleSubscriptionCycleRenewal(customer, subscription);
   }
   ```

**Logs:**

```
✅ [invoice.payment_succeeded] 🎉 PAYMENT CONFIRMED - This is the SOURCE OF TRUTH
📨 [invoice.payment_succeeded] Invoice: in_xxx, Reason: subscription_update, Status: paid
💾 [invoice.payment_succeeded] Updating subscription from invoice data
[invoice.payment_succeeded] Plan changed: price_old → price_new
[invoice.payment_succeeded] Storing previous plan: Basic Plan
✅ [invoice.payment_succeeded] Subscription updated successfully:
   - Plan: Premium Plan (premium)
   - Price: $29.99
   - Period: 2025-10-10T00:00:00.000Z → 2025-11-10T00:00:00.000Z
   - Invoice: in_xxx
   - Status: active
⬆️  [invoice.payment_succeeded] UPGRADE/DOWNGRADE - Resetting quota for plan change
✅ [invoice.payment_succeeded] Quota reset complete for plan change
🎉 [invoice.payment_succeeded] ALL UPDATES COMPLETE - Subscription upgrade/renewal confirmed
```

### 4. Webhook Event 3: `invoice.payment_failed` ❌ PAYMENT FAILURE

**Location:** `src/modules/subscription/webhook.controller.ts` → `handleInvoicePaymentFailed()`

**When fired:** If payment fails (card declined, insufficient funds, etc.)

**What it does:**

**For Upgrades (`billing_reason: "subscription_update"`):**

1. Fetches subscription from database
2. Checks for `previous_subscription` data
3. Reverts subscription in Stripe to previous price
4. Updates database to reflect previous plan
5. Clears `previous_subscription` field

**For Renewals (`billing_reason: "subscription_cycle"`):**

1. Logs the failure
2. Allows subscription to move to `past_due` status
3. Lets Stripe retry payment automatically

**Helper Methods:**

- `getSubscriptionByStripeId()` - Fetches subscription by Stripe ID
- `revertToPreviousPlan()` - Reverts to previous plan in database
- `updateSubscriptionPrice()` (in StripeService) - Updates price in Stripe

**Logs:**

```
❌ [invoice.payment_failed] 💳 PAYMENT FAILED - Upgrade/renewal did not complete
📨 [invoice.payment_failed] Invoice: in_xxx, Reason: subscription_update
💳 [invoice.payment_failed] Payment error: Your card was declined.
🔄 [invoice.payment_failed] This was an upgrade/downgrade attempt - need to revert to previous plan
⬅️  [invoice.payment_failed] Reverting to previous plan: Basic Plan (price_xxx)
✅ [invoice.payment_failed] Reverted to previous plan in Stripe
✅ [invoice.payment_failed] Database updated to reflect previous plan
⏳ [invoice.payment_failed] Subscription will remain in current state. Stripe will retry payment automatically.
```

## Complete Flow Examples

### Successful Upgrade Flow

```
1. User clicks "Upgrade to Premium"
   └─> Frontend calls: POST /subscription/upgrade { price_id: "price_premium" }

2. Backend API (upgradeSubscription):
   ├─> Validates payment method exists
   ├─> Validates Premium plan exists and costs more
   ├─> Stores current plan in previous_subscription
   ├─> Calls Stripe: stripe.subscriptions.update(...)
   └─> Returns: { success: true, data: { type: "basic", price: 999 } }  // Current data

3. Stripe triggers: customer.subscription.updated
   ├─> Logs plan change detected
   ├─> Updates quota to Premium limits
   └─> SKIPS billing period update

4. Stripe triggers: invoice.payment_succeeded
   ├─> Extracts data from invoice.lines.data[0]
   ├─> Updates: price_id → "price_premium"
   ├─> Updates: type → "premium"
   ├─> Updates: price → 2999
   ├─> Updates: current_period_start → "2025-10-10T00:00:00.000Z"
   ├─> Updates: current_period_end → "2025-11-10T00:00:00.000Z"
   ├─> Updates: latest_invoice → "in_xxx"
   ├─> Updates: status → "active"
   ├─> Sets: previous_subscription → { price_id: "price_basic", type: "basic", name: "Basic", scheduled_at_period_end: false }
   └─> Resets quota

5. Result: Database now has Premium plan with correct billing periods ✅
```

### Failed Upgrade Flow

```
1. User clicks "Upgrade to Premium" (with card that will be declined)
   └─> Frontend calls: POST /subscription/upgrade { price_id: "price_premium" }

2. Backend API (upgradeSubscription):
   ├─> Stores current plan in previous_subscription
   ├─> Calls Stripe: stripe.subscriptions.update(...)
   └─> Returns: { success: true, data: { type: "basic" } }  // Current data

3. Stripe triggers: customer.subscription.updated
   ├─> Updates subscription metadata
   └─> Updates quota to Premium limits (temporarily)

4. Stripe triggers: invoice.payment_failed
   ├─> Detects billing_reason: "subscription_update"
   ├─> Fetches previous_subscription data
   ├─> Calls Stripe to revert: updateSubscriptionPrice(price_basic)
   ├─> Updates database to Basic plan
   └─> Clears previous_subscription

5. Stripe triggers: customer.subscription.updated (after revert)
   └─> Updates quota back to Basic limits

6. Result: User stays on Basic plan, no charge ✅
```

## Key Implementation Files

### Modified Files

1. **`src/common/services/stripe.service.ts`**
   - `upgradeSubscription()` - Uses `proration_behavior: "create_prorations"`
   - `updateSubscriptionPrice()` - New method for reverting failed upgrades

2. **`src/modules/subscription/subscription.service.ts`**
   - `upgradeSubscription()` - Stores previous plan, calls Stripe, returns current data
   - `updateSubscriptionFromInvoicePaymentSucceeded()` - **NEW**: Updates all fields from invoice
   - `getSubscriptionByStripeId()` - **NEW**: Fetches subscription by Stripe ID
   - `revertToPreviousPlan()` - **NEW**: Reverts to previous plan on payment failure

3. **`src/modules/subscription/webhook.controller.ts`**
   - `handleSubscriptionUpdated()` - Updated with better logging, skips billing periods
   - `handleInvoicePaymentSucceeded()` - Calls new comprehensive update method
   - `handleInvoicePaymentFailed()` - **ENABLED**: Now handles payment failures with revert logic

## Database Schema

### Subscription Model Updates

```typescript
{
  sub_id: string,              // Stripe subscription ID
  user_id: ObjectId,
  price_id: string,            // ← Updated by invoice.payment_succeeded
  type: string,                // ← Updated by invoice.payment_succeeded
  price: number,               // ← Updated by invoice.payment_succeeded
  status: string,              // ← Updated by invoice.payment_succeeded
  current_period_start: string, // ← Updated by invoice.payment_succeeded
  current_period_end: string,   // ← Updated by invoice.payment_succeeded
  latest_invoice: string,       // ← Updated by invoice.payment_succeeded
  cancel_at_period_end: boolean,

  // Stores previous plan for rollback on payment failure
  previous_subscription: {      // ← Set by invoice.payment_succeeded
    price_id: string,
    type: string,
    name: string,
    scheduled_at_period_end: boolean  // false for upgrades (immediate)
  }
}
```

## Testing Checklist

### Test Successful Upgrade

- [ ] User has Basic plan ($9.99/month)
- [ ] Call POST /subscription/upgrade with Premium price_id
- [ ] Verify API returns current Basic plan data
- [ ] Check logs for `customer.subscription.updated` (metadata update)
- [ ] Check logs for `invoice.payment_succeeded` (full update)
- [ ] Verify database has:
  - `price_id` = Premium price ID
  - `type` = "premium"
  - `price` = 2999
  - `current_period_start` and `current_period_end` updated
  - `latest_invoice` = new invoice ID
  - `previous_subscription.price_id` = Basic price ID
  - `previous_subscription.scheduled_at_period_end` = false
- [ ] Verify quota was reset to Premium limits

### Test Failed Upgrade

- [ ] Use test card `4000000000000002` (declined)
- [ ] Call POST /subscription/upgrade
- [ ] Verify API returns success (Stripe update initiated)
- [ ] Check logs for `customer.subscription.updated`
- [ ] Check logs for `invoice.payment_failed`
- [ ] Verify database still has Basic plan
- [ ] Verify `previous_subscription` is null (cleared after revert)
- [ ] Verify quota is at Basic limits

### Test Downgrade

- [ ] User has Premium plan
- [ ] Call POST /subscription/downgrade with Basic price_id
- [ ] Verify API returns current Premium plan data
- [ ] Verify `previous_subscription` has Basic plan with `scheduled_at_period_end: true`
- [ ] Wait for billing period end
- [ ] Check logs for plan change at period end
- [ ] Verify database updated to Basic plan

## Stripe Webhook Configuration

### Required Webhooks (Stripe Dashboard)

Enable these events:

1. ✅ `customer.subscription.updated`
2. ✅ `invoice.payment_succeeded`
3. ✅ `invoice.payment_failed`

### Webhook Endpoint

```
POST https://your-domain.com/webhooks/stripe
```

### Environment Variables

```env
STRIPE_WEBHOOK_SECRET=whsec_xxxxxxxxxxxxx
```

## Benefits

1. ✅ **Data Consistency**: Database always matches Stripe's state
2. ✅ **Payment Confirmation**: No premature updates before payment
3. ✅ **Automatic Rollback**: Failed payments revert automatically
4. ✅ **Audit Trail**: Complete webhook logs for debugging
5. ✅ **Race Condition Prevention**: Webhooks processed sequentially
6. ✅ **Single Source of Truth**: Invoice data is authoritative

## Common Pitfalls Avoided

❌ **DON'T update database in API endpoint**
✅ Wait for `invoice.payment_succeeded` webhook

❌ **DON'T trust `customer.subscription.updated` for payment confirmation**
✅ Payment can still fail after this event

❌ **DON'T use `invoice.amount_paid` for price**
✅ Use plan's `unit_amount` instead (more reliable)

❌ **DON'T use subscription object's billing periods directly**
✅ Extract from `invoice.lines.data[0].period`

❌ **DON'T forget to store `previous_subscription`**
✅ Required for reverting failed upgrades

## Debugging

### Enable Webhook Logs

All webhooks have comprehensive logging. Search logs for:

- `[invoice.payment_succeeded]`
- `[subscription.updated]`
- `[invoice.payment_failed]`

### Verify Webhook Delivery

Stripe Dashboard → Developers → Webhooks → Your endpoint → Event history

### Resend Failed Webhooks

Stripe Dashboard → Find event → Click "Resend"

### Check Subscription State

```bash
# Check database
db.subscriptions.findOne({ sub_id: "sub_xxx" })

# Check Stripe
stripe subscriptions retrieve sub_xxx
```

## Summary

**The Golden Rules:**

1. **API endpoints**: Call Stripe only, return current data
2. **customer.subscription.updated**: Updates metadata only, logs warnings
3. **invoice.payment_succeeded**: SOURCE OF TRUTH - updates everything
4. **invoice.payment_failed**: Handles errors, reverts changes

**Field Update Responsibility:**

| Field                                        | Updated By                              |
| -------------------------------------------- | --------------------------------------- |
| `price_id`, `type`, `price`                  | `invoice.payment_succeeded`             |
| `current_period_start`, `current_period_end` | `invoice.payment_succeeded`             |
| `latest_invoice`                             | `invoice.payment_succeeded`             |
| `status`                                     | `invoice.payment_succeeded`             |
| `previous_subscription`                      | `invoice.payment_succeeded`             |
| User quota                                   | `invoice.payment_succeeded` (via reset) |

This ensures perfect synchronization between Stripe and your database! 🎉
