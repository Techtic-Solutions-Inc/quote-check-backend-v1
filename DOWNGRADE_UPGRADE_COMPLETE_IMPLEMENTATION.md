# Complete Upgrade & Downgrade Implementation

## Overview

This document describes the complete implementation of webhook-driven subscription upgrades and downgrades with proper handling of `previous_subscription` field.

## Key Principles

1. **API endpoints** - Call Stripe only, minimal DB updates
2. **Webhooks** - Source of truth for all major updates
3. **No Pre-Save Hooks** - Direct validation where needed
4. **previous_subscription** - Used for tracking pending downgrades and upgrade history

## Implementation Details

### 1. Upgrade Flow

#### API Endpoint: `POST /subscription/upgrade`

**What it does:**

- ✅ Validates payment method exists
- ✅ Validates new plan is higher priced
- ✅ Calls Stripe API with `proration_behavior: "create_prorations"`
- ✅ Returns CURRENT subscription data (unchanged)
- ❌ Does NOT update active plan fields

**Code:** `src/modules/subscription/subscription.service.ts` → `upgradeSubscription()`

**Stripe Call:**

```typescript
await stripe.subscriptions.update(subscriptionId, {
  items: [{ id: subscription_item_id, price: new_price_id }],
  proration_behavior: "create_prorations", // Charge immediately with prorations
});
```

**Response:**

```json
{
  "success": true,
  "message": "Subscription upgraded successfully",
  "data": {
    "sub_id": "sub_xxx",
    "type": "basic", // Current plan (unchanged)
    "price": 999, // Current price (unchanged)
    "previous_subscription": null
  }
}
```

#### Webhook: `invoice.payment_succeeded` (Upgrade)

**When fired:** After upgrade payment succeeds

**What it does:**

1. Fetches new plan details
2. Detects plan change
3. Stores CURRENT plan in `previous_subscription` with `scheduled_at_period_end: false`
4. Updates ALL fields:
   - `price_id` → new price ID
   - `type` → new plan type
   - `price` → new plan price
   - `current_period_start` → from invoice line item
   - `current_period_end` → from invoice line item
   - `latest_invoice` → invoice ID
   - `status` → from Stripe subscription
5. Resets quota

**Code:** `src/modules/subscription/subscription.service.ts` → `updateSubscriptionFromInvoicePaymentSucceeded()`

**Logs:**

```
✅ [invoice.payment_succeeded] 🎉 PAYMENT CONFIRMED
[invoice.payment_succeeded] Plan changed: price_basic → price_premium
[invoice.payment_succeeded] ⬆️ Upgrade taking effect - storing previous plan
[invoice.payment_succeeded] Previous plan: Basic Plan
✅ [invoice.payment_succeeded] Subscription updated successfully:
   - Plan: Premium Plan (premium)
   - Price: $29.99
   - Period: 2025-10-10T00:00:00.000Z → 2025-11-10T00:00:00.000Z
```

**Database After Upgrade:**

```javascript
{
  sub_id: "sub_xxx",
  price_id: "price_premium",  // ← NEW
  type: "premium",             // ← NEW
  price: 2999,                 // ← NEW
  current_period_start: "2025-10-10T00:00:00.000Z",  // ← NEW
  current_period_end: "2025-11-10T00:00:00.000Z",    // ← NEW
  previous_subscription: {     // ← NEW
    price_id: "price_basic",
    type: "basic",
    name: "Basic Plan",
    scheduled_at_period_end: false  // Upgrade applied immediately
  }
}
```

---

### 2. Downgrade Flow

#### API Endpoint: `POST /subscription/downgrade`

**What it does:**

- ✅ Validates payment method exists
- ✅ Validates new plan is lower priced
- ✅ Calls Stripe API with `proration_behavior: "none"` and `billing_cycle_anchor: "unchanged"`
- ✅ **Stores pending downgrade in `previous_subscription`** with `scheduled_at_period_end: true`
- ✅ Returns CURRENT subscription data with pending downgrade info
- ❌ Does NOT update active plan fields (they stay unchanged until period end)

**Code:** `src/modules/subscription/subscription.service.ts` → `downgradeSubscription()`

**Stripe Call:**

```typescript
await stripe.subscriptions.update(subscriptionId, {
  items: [{ id: subscription_item_id, price: new_price_id }],
  proration_behavior: "none", // No proration for downgrades
  billing_cycle_anchor: "unchanged", // Change at period end
});
```

**Database Update (API):**

```typescript
await this.subscriptionModel.updateOne(
  { _id: subscription._id },
  {
    $set: {
      previous_subscription: {
        price_id: newPriceId, // Target plan
        type: newPlan.type,
        name: newPlan.name,
        scheduled_at_period_end: true, // ← Marks as pending
      },
    },
  }
);
```

**Response:**

```json
{
  "success": true,
  "message": "Subscription downgraded successfully. Change will take effect at the end of current period.",
  "data": {
    "sub_id": "sub_xxx",
    "type": "premium", // Current plan (unchanged)
    "price": 2999, // Current price (unchanged)
    "previous_subscription": {
      "price_id": "price_basic",
      "type": "basic",
      "name": "Basic Plan",
      "scheduled_at_period_end": true // ← Pending downgrade
    }
  }
}
```

**Logs:**

```
✅ [DOWNGRADE API] Downgrade scheduled in Stripe and marked in database
✅ [DOWNGRADE API] sub_xxx → Basic Plan at 2025-11-10T00:00:00.000Z
📨 [DOWNGRADE API] User keeps Premium Plan (active) until 2025-11-10T00:00:00.000Z
📨 [DOWNGRADE API] Pending downgrade stored in previous_subscription field
📨 [DOWNGRADE API] invoice.payment_succeeded webhook will apply downgrade at next cycle
```

#### Webhook: `invoice.payment_succeeded` (Downgrade at Period End)

**When fired:** At the start of next billing cycle (when downgrade takes effect)

**What it does:**

1. Fetches new plan details
2. Detects plan change
3. **Detects this was a scheduled downgrade** (checks `previous_subscription.scheduled_at_period_end === true`)
4. **Clears `previous_subscription`** (set to `null`)
5. Updates ALL fields to downgraded plan
6. Resets quota to new plan limits

**Code:** `src/modules/subscription/subscription.service.ts` → `updateSubscriptionFromInvoicePaymentSucceeded()`

**Detection Logic:**

```typescript
const was_scheduled_downgrade =
  subscription.previous_subscription?.scheduled_at_period_end === true &&
  subscription.previous_subscription?.price_id === subscriptionLine.price.id;

if (was_scheduled_downgrade) {
  // Clear previous_subscription - downgrade is now applied
  subscription.previous_subscription = null;
}
```

**Logs:**

```
✅ [invoice.payment_succeeded] 🎉 PAYMENT CONFIRMED
[invoice.payment_succeeded] Plan changed: price_premium → price_basic
[invoice.payment_succeeded] ⬇️ Scheduled downgrade taking effect NOW
[invoice.payment_succeeded] premium ($29.99) → basic ($9.99)
[invoice.payment_succeeded] Clearing previous_subscription after downgrade applied
✅ [invoice.payment_succeeded] Subscription updated successfully:
   - Plan: Basic Plan (basic)
   - Price: $9.99
   - Period: 2025-11-10T00:00:00.000Z → 2025-12-10T00:00:00.000Z
```

**Database After Downgrade Applied:**

```javascript
{
  sub_id: "sub_xxx",
  price_id: "price_basic",     // ← UPDATED
  type: "basic",                // ← UPDATED
  price: 999,                   // ← UPDATED
  current_period_start: "2025-11-10T00:00:00.000Z",  // ← NEW PERIOD
  current_period_end: "2025-12-10T00:00:00.000Z",    // ← NEW PERIOD
  previous_subscription: null   // ← CLEARED (downgrade applied)
}
```

---

### 3. Validation (No Pre-Save Hook)

**Removed:** Mongoose pre-save hook that was blocking saves

**Added:** Direct validation in `updateSubscriptionFromInvoicePaymentSucceeded()`

```typescript
// Validate billing periods - ⚠️ DIRECT VALIDATION (no pre-save hook)
if (!periodStart || !periodEnd) {
  this.logger.error(
    `[invoice.payment_succeeded] ❌ VALIDATION FAILED: Missing period dates`
  );
  return; // Abort save
}

if (periodStart === periodEnd) {
  this.logger.error(
    `[invoice.payment_succeeded] ❌ VALIDATION FAILED: Identical billing period dates: ${periodStart} - SAVE ABORTED`
  );
  return; // Abort save
}
```

**Benefits:**

- ✅ Only validates when periods are actually being updated
- ✅ Allows updating other fields even if existing periods are corrupted
- ✅ More explicit and easier to debug
- ✅ No unexpected validation failures

---

## `previous_subscription` Field Usage

### Field Structure

```typescript
{
  price_id: string,              // Target plan price ID
  type: string,                  // Target plan type
  name: string,                  // Target plan name
  scheduled_at_period_end: boolean  // true = pending downgrade, false = upgrade history
}
```

### Usage Scenarios

| Scenario                | `previous_subscription` Value                       | When Set                                  | When Cleared                                       |
| ----------------------- | --------------------------------------------------- | ----------------------------------------- | -------------------------------------------------- |
| **Upgrade**             | Previous plan with `scheduled_at_period_end: false` | `invoice.payment_succeeded` after upgrade | When user downgrades or cancels                    |
| **Downgrade Scheduled** | Target plan with `scheduled_at_period_end: true`    | API endpoint when scheduling downgrade    | `invoice.payment_succeeded` when downgrade applies |
| **Downgrade Applied**   | `null`                                              | After downgrade takes effect              | N/A                                                |
| **No Changes**          | `null` or previous upgrade history                  | N/A                                       | N/A                                                |

### Examples

**1. Fresh Premium Subscription:**

```javascript
{
  type: "premium",
  price: 2999,
  previous_subscription: null  // No history
}
```

**2. After Upgrading from Basic:**

```javascript
{
  type: "premium",
  price: 2999,
  previous_subscription: {
    price_id: "price_basic",
    type: "basic",
    name: "Basic Plan",
    scheduled_at_period_end: false  // Upgrade history
  }
}
```

**3. After Scheduling Downgrade to Basic:**

```javascript
{
  type: "premium",              // Still active
  price: 2999,                  // Still active
  previous_subscription: {
    price_id: "price_basic",    // Target plan
    type: "basic",
    name: "Basic Plan",
    scheduled_at_period_end: true  // ← Pending downgrade
  }
}
```

**4. After Downgrade Applied:**

```javascript
{
  type: "basic",                // Now active
  price: 999,                   // Now active
  previous_subscription: null   // Cleared
}
```

---

## Complete Flow Diagrams

### Upgrade Flow

```
User clicks "Upgrade to Premium"
    ↓
API: POST /subscription/upgrade
    ├─> Validates payment method
    ├─> Calls Stripe (proration_behavior: "create_prorations")
    └─> Returns current data { type: "basic", price: 999 }
    ↓
Stripe: Upgrades subscription, creates invoice
    ↓
Webhook: invoice.payment_succeeded
    ├─> Updates: price_id = "price_premium"
    ├─> Updates: type = "premium"
    ├─> Updates: price = 2999
    ├─> Updates: current_period_start/end (new billing cycle)
    ├─> Sets: previous_subscription = { price_id: "price_basic", scheduled_at_period_end: false }
    └─> Resets quota to Premium limits
    ↓
Result: User now has Premium plan ✅
```

### Downgrade Flow

```
User clicks "Downgrade to Basic"
    ↓
API: POST /subscription/downgrade
    ├─> Validates payment method
    ├─> Calls Stripe (proration_behavior: "none", billing_cycle_anchor: "unchanged")
    ├─> Stores pending downgrade in DB:
    │   previous_subscription = { price_id: "price_basic", scheduled_at_period_end: true }
    └─> Returns current data with pending downgrade info
    ↓
User continues using Premium until period end
    ↓
[Period ends - next billing cycle starts]
    ↓
Stripe: Charges for Basic plan
    ↓
Webhook: invoice.payment_succeeded
    ├─> Detects scheduled downgrade (scheduled_at_period_end: true)
    ├─> Updates: price_id = "price_basic"
    ├─> Updates: type = "basic"
    ├─> Updates: price = 999
    ├─> Updates: current_period_start/end (new billing cycle)
    ├─> Clears: previous_subscription = null
    └─> Resets quota to Basic limits
    ↓
Result: User now has Basic plan ✅
```

---

## Webhook Events Summary

| Event                           | Purpose             | Updates DB     | Updates Periods | Resets Quota             |
| ------------------------------- | ------------------- | -------------- | --------------- | ------------------------ |
| `customer.subscription.updated` | Metadata changes    | Metadata only  | ❌ No           | ✅ Yes (if plan changed) |
| `invoice.payment_succeeded`     | **SOURCE OF TRUTH** | ✅ ALL fields  | ✅ Yes          | ✅ Yes                   |
| `invoice.payment_failed`        | Payment failure     | Revert changes | ❌ No           | ❌ No                    |

---

## Files Modified

1. **`src/database/schemas/subscription.schema.ts`**
   - ❌ Removed pre-save hook validation
   - ✅ Keeps indexes

2. **`src/modules/subscription/subscription.service.ts`**
   - `downgradeSubscription()` - Stores pending downgrade in `previous_subscription`
   - `updateSubscriptionFromInvoicePaymentSucceeded()` - Handles both upgrades and downgrades with proper `previous_subscription` logic
   - ✅ Added direct validation for billing periods

3. **`src/common/services/stripe.service.ts`**
   - `upgradeSubscription()` - Uses `proration_behavior: "create_prorations"`
   - `downgradeSubscription()` - Uses `proration_behavior: "none"` and `billing_cycle_anchor: "unchanged"`

---

## Testing

### Test Upgrade

```bash
# 1. User has Basic plan ($9.99)
POST /subscription/upgrade { price_id: "price_premium" }

# 2. Check response - should show current Basic plan
# 3. Check logs - should see invoice.payment_succeeded
# 4. Check database:
#    - price_id = "price_premium"
#    - type = "premium"
#    - price = 2999
#    - previous_subscription.price_id = "price_basic"
#    - previous_subscription.scheduled_at_period_end = false
```

### Test Downgrade

```bash
# 1. User has Premium plan ($29.99)
POST /subscription/downgrade { price_id: "price_basic" }

# 2. Check response - should show Premium plan with pending downgrade
# 3. Check database immediately:
#    - price_id = "price_premium" (still active)
#    - type = "premium" (still active)
#    - previous_subscription.price_id = "price_basic" (target)
#    - previous_subscription.scheduled_at_period_end = true (pending)

# 4. Wait for billing period end or advance test clock
# 5. Check logs - should see scheduled downgrade taking effect
# 6. Check database after period end:
#    - price_id = "price_basic" (now active)
#    - type = "basic" (now active)
#    - price = 999
#    - previous_subscription = null (cleared)
```

---

## Summary

### The Golden Rules

1. **API Endpoints**: Minimal DB updates, call Stripe only
2. **Webhooks**: Source of truth for all major updates
3. **Upgrades**: Apply immediately via `invoice.payment_succeeded`
4. **Downgrades**: Store pending in API, apply at period end via `invoice.payment_succeeded`
5. **Validation**: Direct validation where needed, no pre-save hooks
6. **previous_subscription**:
   - `scheduled_at_period_end: true` = pending downgrade
   - `scheduled_at_period_end: false` = upgrade history

This ensures perfect synchronization between Stripe and your database while giving users a clear understanding of pending changes! 🎉
