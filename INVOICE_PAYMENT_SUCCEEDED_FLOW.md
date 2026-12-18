# Invoice Payment Succeeded Flow

## Overview

The `invoice.payment_succeeded` webhook is the **SOURCE OF TRUTH** for all subscription updates. It handles three distinct cases based on `billing_reason`:

1. **Case A:** Immediate Upgrade (`subscription_update`)
2. **Case B1:** Scheduled Downgrade Activation (`subscription_cycle` with `previous_subscription.scheduled_at_period_end: true`)
3. **Case B2:** Normal Renewal (`subscription_cycle` without scheduled downgrade)

## Implementation

### Webhook Handler

**File:** `src/modules/subscription/webhook.controller.ts`

```typescript
private async handleInvoicePaymentSucceeded(invoice: any): Promise<void> {
  // Log invoice details
  this.logger.log(`✅ PAYMENT CONFIRMED - SOURCE OF TRUTH`);
  this.logger.log(`Invoice: ${invoice.id}, Reason: ${invoice.billing_reason}`);

  // Case A: Immediate Upgrade (subscription_update)
  if (invoice.billing_reason === "subscription_update") {
    // 1. Update all subscription fields from invoice
    await updateSubscriptionFromInvoicePaymentSucceeded(invoice);

    // 2. Reset quota to new plan limits
    await handleSubscriptionCycleRenewal(customer, subscription);
  }

  // Case B: Scheduled Downgrade or Renewal (subscription_cycle)
  else if (invoice.billing_reason === "subscription_cycle") {
    // Check database for scheduled downgrade
    const subscription = await getSubscriptionByStripeId(invoice.subscription);

    if (subscription?.previous_subscription?.scheduled_at_period_end) {
      // Case B1: Scheduled Downgrade Activation
      // 1. Update all fields (including new plan) from invoice
      await updateSubscriptionFromInvoicePaymentSucceeded(invoice);

      // 2. Reset quota to new (downgraded) plan limits
      await handleSubscriptionCycleRenewal(customer, subscription);
    } else {
      // Case B2: Normal Renewal
      // 1. Update billing periods only
      await updateSubscriptionFromInvoicePaymentSucceeded(invoice);

      // 2. Reset quota for new billing cycle
      await handleSubscriptionCycleRenewal(customer, subscription);
    }
  }
}
```

## Case Details

### Case A: Immediate Upgrade (`subscription_update`)

**When:** User upgrades their plan immediately (e.g., Basic → Premium)

**Process:**

1. Extract invoice line item data
2. Update subscription in database:
   - `price_id` → new plan's price ID
   - `type` → new plan's type
   - `price` → new plan's price
   - `current_period_start` → from invoice (new billing cycle starts immediately)
   - `current_period_end` → from invoice
   - `latest_invoice` → invoice ID
   - `status` → from Stripe subscription
   - `previous_subscription` → `null` (not used for upgrade history)
3. Reset quota to new plan limits
4. User immediately has access to new plan features

**Database Changes:**

```javascript
// Before
{
  price_id: "price_basic",
  price: 999,
  type: "basic",
  current_period_start: "2025-10-10T00:00:00Z",
  current_period_end: "2025-11-10T00:00:00Z",
  previous_subscription: null
}

// After (immediate)
{
  price_id: "price_premium",        // ← UPDATED
  price: 2999,                      // ← UPDATED
  type: "premium",                  // ← UPDATED
  current_period_start: "2025-10-15T12:30:00Z",  // ← NEW CYCLE
  current_period_end: "2025-11-15T12:30:00Z",    // ← NEW CYCLE
  previous_subscription: null       // ← CLEARED (not used for history)
}
```

**Logs:**

```
✅ [invoice.payment_succeeded] 🎉 PAYMENT CONFIRMED - SOURCE OF TRUTH
📨 Invoice: in_xxx, Reason: subscription_update, Customer: cus_xxx
⬆️  [CASE A] IMMEDIATE UPGRADE - subscription_update
✅ [CASE A] Upgrade complete - DB updated, quota reset to new plan
```

---

### Case B1: Scheduled Downgrade Activation (`subscription_cycle`)

**When:** A scheduled downgrade takes effect at period end

**Pre-condition:** Database has `previous_subscription.scheduled_at_period_end: true`

**Process:**

1. Detect scheduled downgrade in database
2. Extract invoice line item data (new plan)
3. Update subscription in database:
   - `price_id` → downgraded plan's price ID
   - `type` → downgraded plan's type
   - `price` → downgraded plan's price
   - `current_period_start` → from invoice (new cycle)
   - `current_period_end` → from invoice
   - `latest_invoice` → invoice ID
   - `status` → from Stripe subscription
   - `previous_subscription` → `null` (cleared after downgrade applied)
4. Reset quota to new (downgraded) plan limits
5. User now has downgraded plan

**Database Changes:**

```javascript
// Before (with pending downgrade)
{
  price_id: "price_premium",        // Still active
  price: 2999,                      // Still active
  type: "premium",
  current_period_start: "2025-10-10T00:00:00Z",
  current_period_end: "2025-11-10T00:00:00Z",
  previous_subscription: {
    price_id: "price_basic",
    type: "basic",
    name: "Basic Plan",
    scheduled_at_period_end: true   // ← Pending downgrade
  }
}

// After (downgrade applied)
{
  price_id: "price_basic",           // ← DOWNGRADED
  price: 999,                        // ← DOWNGRADED
  type: "basic",                     // ← DOWNGRADED
  current_period_start: "2025-11-10T00:00:00Z",  // ← NEW CYCLE
  current_period_end: "2025-12-10T00:00:00Z",    // ← NEW CYCLE
  previous_subscription: null        // ← CLEARED
}
```

**Logs:**

```
✅ [invoice.payment_succeeded] 🎉 PAYMENT CONFIRMED - SOURCE OF TRUTH
📨 Invoice: in_xxx, Reason: subscription_cycle, Customer: cus_xxx
⬇️  [CASE B1] SCHEDULED DOWNGRADE - taking effect now
📋 Pending downgrade to: Basic Plan
[invoice.payment_succeeded] ⬇️ Scheduled downgrade taking effect NOW
[invoice.payment_succeeded] premium ($29.99) → basic ($9.99)
[invoice.payment_succeeded] Clearing previous_subscription after downgrade applied
✅ [CASE B1] Downgrade applied - DB updated, quota reset to new plan, previous_subscription cleared
```

---

### Case B2: Normal Renewal (`subscription_cycle`)

**When:** Subscription renews on the same plan

**Pre-condition:** No `previous_subscription.scheduled_at_period_end` in database

**Process:**

1. Detect no scheduled downgrade
2. Extract invoice line item data (same plan)
3. Update subscription in database:
   - `price_id` → same (unchanged)
   - `type` → same (unchanged)
   - `price` → same (unchanged)
   - `current_period_start` → from invoice (new cycle)
   - `current_period_end` → from invoice
   - `latest_invoice` → invoice ID
   - `status` → from Stripe subscription
   - `previous_subscription` → `null` (cleared if any)
4. Reset quota for new billing cycle
5. User continues with same plan

**Database Changes:**

```javascript
// Before
{
  price_id: "price_premium",
  price: 2999,
  type: "premium",
  current_period_start: "2025-10-10T00:00:00Z",
  current_period_end: "2025-11-10T00:00:00Z",
  previous_subscription: null
}

// After (renewal)
{
  price_id: "price_premium",         // ← SAME
  price: 2999,                       // ← SAME
  type: "premium",                   // ← SAME
  current_period_start: "2025-11-10T00:00:00Z",  // ← UPDATED
  current_period_end: "2025-12-10T00:00:00Z",    // ← UPDATED
  previous_subscription: null        // ← STAYS NULL
}
```

**Logs:**

```
✅ [invoice.payment_succeeded] 🎉 PAYMENT CONFIRMED - SOURCE OF TRUTH
📨 Invoice: in_xxx, Reason: subscription_cycle, Customer: cus_xxx
🔄 [CASE B2] NORMAL RENEWAL - no plan change
[invoice.payment_succeeded] No plan change - renewal on same plan
[invoice.payment_succeeded] Clearing previous_subscription if any
✅ [CASE B2] Renewal complete - periods updated, quota reset
```

---

## Comparison Table

| Aspect                    | Case A: Upgrade           | Case B1: Scheduled Downgrade                          | Case B2: Renewal     |
| ------------------------- | ------------------------- | ----------------------------------------------------- | -------------------- |
| **billing_reason**        | `subscription_update`     | `subscription_cycle`                                  | `subscription_cycle` |
| **Trigger**               | User upgrades immediately | Period ends with pending downgrade                    | Period ends normally |
| **Pre-condition**         | None                      | `previous_subscription.scheduled_at_period_end: true` | No pending downgrade |
| **Plan Change**           | ✅ Yes (upgrade)          | ✅ Yes (downgrade)                                    | ❌ No                |
| **Billing Cycle**         | ✅ New cycle starts       | ✅ New cycle starts                                   | ✅ New cycle starts  |
| **previous_subscription** | Cleared to `null`         | Cleared to `null`                                     | Stays `null`         |
| **Quota Reset**           | ✅ To new plan            | ✅ To new plan                                        | ✅ Same plan         |
| **Charges**               | Prorated immediately      | Full new plan price                                   | Same plan price      |

## Invoice Line Item Structure

The invoice contains the subscription line item with all the data needed:

```typescript
invoice.lines.data[0] = {
  type: "subscription",
  price: {
    id: "price_xxx", // New or current price ID
    unit_amount: 2999, // Price in cents
    // ...
  },
  period: {
    start: 1699632000, // Unix timestamp
    end: 1702310400, // Unix timestamp
  },
  // ...
};
```

## Error Handling

### Missing Invoice Data

```typescript
if (!invoice.subscription || !invoice.lines?.data?.length) {
  this.logger.warn(`No subscription or line items`);
  return; // Exit gracefully
}
```

### Identical Billing Periods (Validation)

```typescript
if (periodStart === periodEnd) {
  this.logger.error(`❌ VALIDATION FAILED: Identical periods - SAVE ABORTED`);
  return; // Don't update database
}
```

### General Errors

```typescript
catch (error) {
  this.logger.error(`❌ Error: ${error.message}`, error.stack);
  // Don't throw - webhook should complete successfully
}
```

## Testing

### Test Case A: Immediate Upgrade

```bash
# 1. User has Basic plan
POST /subscription/upgrade { price_id: "price_premium" }

# 2. Stripe fires invoice.payment_succeeded with billing_reason: "subscription_update"
# Expected logs: [CASE A] IMMEDIATE UPGRADE

# 3. Check database:
# - price_id = "price_premium"
# - previous_subscription = null
# - new billing periods
```

### Test Case B1: Scheduled Downgrade

```bash
# 1. User has Premium plan
POST /subscription/downgrade { price_id: "price_basic" }

# 2. Database has previous_subscription.scheduled_at_period_end: true

# 3. Wait for period end (or advance test clock)

# 4. Stripe fires invoice.payment_succeeded with billing_reason: "subscription_cycle"
# Expected logs: [CASE B1] SCHEDULED DOWNGRADE

# 5. Check database:
# - price_id = "price_basic"
# - previous_subscription = null
# - new billing periods
```

### Test Case B2: Normal Renewal

```bash
# 1. User has Premium plan with no pending changes

# 2. Wait for period end

# 3. Stripe fires invoice.payment_succeeded with billing_reason: "subscription_cycle"
# Expected logs: [CASE B2] NORMAL RENEWAL

# 4. Check database:
# - price_id = "price_premium" (unchanged)
# - previous_subscription = null
# - new billing periods
```

## Summary

### The Golden Rules

1. **`subscription_update`** = Immediate upgrade
   - Update all fields
   - Clear `previous_subscription`
   - Reset quota to new plan

2. **`subscription_cycle`** = Check for scheduled downgrade or renewal
   - If `previous_subscription.scheduled_at_period_end: true` → Downgrade
   - If not → Normal renewal
   - Always update periods
   - Always reset quota

3. **`previous_subscription`** usage:
   - ONLY for pending downgrades
   - Set when downgrade scheduled (API)
   - Cleared when downgrade applied (webhook)
   - NOT used for upgrade history

This ensures clean separation between immediate upgrades and scheduled changes! 🎉
