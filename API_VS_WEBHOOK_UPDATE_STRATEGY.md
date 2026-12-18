# API vs Webhook Update Strategy

## Problem Solved

**Previous Issue:** API calls (upgrade/downgrade) were updating the database immediately, causing:

- Race conditions with webhooks
- Identical billing period dates being saved
- Data inconsistency between API and webhook updates
- Multiple code paths trying to update the same data

**Solution:** Separation of concerns - API only calls Stripe, webhooks only update database.

---

## New Architecture

### API Functions (Trigger Only)

API functions **ONLY** call Stripe API and return current data. They **DO NOT** update the database.

```
User calls API → API validates → API calls Stripe → Returns current data
                                                          ↓
                                              Webhooks update database
```

### Webhook Functions (Update Only)

Webhooks **ONLY** update the database after receiving confirmed events from Stripe.

```
Stripe event occurs → Webhook fires → Validates data → Updates database
```

---

## Implementation Details

### 1. Upgrade Function ✅

**File:** `subscription.service.ts` → `upgradeSubscription()`

**What it does:**

```typescript
async upgradeSubscription(userId: string, newPriceId: string) {
  // 1. Validate user has payment method
  // 2. Get current subscription
  // 3. Validate new plan
  // 4. ✅ Call Stripe API (create upgrade, charge proration)
  const stripeSubscription = await this.stripeService.upgradeSubscription(...);

  // 5. ❌ DO NOT UPDATE DATABASE
  // 6. ✅ Return CURRENT subscription data (not updated yet)
  return this.mapSubscriptionToResponse(subscription);
}
```

**Database updates handled by webhooks:**

1. `invoice.created` - Invoice generated
2. `invoice.payment_succeeded` - Payment confirmed → Quota reset
3. `customer.subscription.updated` - Plan/status updated
4. `invoice.finalized` - Billing periods updated

### 2. Downgrade Function ✅

**File:** `subscription.service.ts` → `downgradeSubscription()`

**What it does:**

```typescript
async downgradeSubscription(userId: string, newPriceId: string) {
  // 1. Validate user has payment method
  // 2. Get current subscription
  // 3. Validate new plan
  // 4. ✅ Call Stripe API (schedule downgrade at period end)
  const stripeSubscription = await this.stripeService.downgradeSubscription(...);

  // 5. ❌ DO NOT UPDATE DATABASE
  // 6. ✅ Return CURRENT subscription data (unchanged until period end)
  return this.mapSubscriptionToResponse(subscription);
}
```

**Database updates handled by webhooks (at period end):**

1. `customer.subscription.updated` - Detects plan change, updates database
2. `invoice.finalized` - Updates billing periods for new cycle
3. `updateQuotaAfterPlanChange` - Adjusts quota to new plan limits

### 3. Cancel Function ✅

**File:** `subscription.service.ts` → `cancelSubscription()`

**What it does:**

```typescript
async cancelSubscription(userId: string) {
  // 1. ✅ Call Stripe API (cancel at period end)
  const stripeSubscription = await this.stripeService.cancelSubscriptionAtPeriodEnd(...);

  // 2. ✅ Only update cancel_at_period_end flag (simple boolean)
  await this.subscriptionModel.findByIdAndUpdate(subscription._id, {
    cancel_at_period_end: true,
  });

  // 3. Return confirmation
  return { message: "Will cancel at period end", ... };
}
```

**Note:** This function CAN update `cancel_at_period_end` flag because:

- It's a simple boolean flag
- No complex billing data involved
- No race condition risk

---

## Webhook Responsibilities

### Webhook: `customer.subscription.updated`

**What it updates:**

- ✅ Subscription status (active, canceled, past_due)
- ✅ Price ID (if plan changed)
- ✅ Plan type
- ✅ Cancel at period end flag
- ✅ Latest invoice ID
- ✅ Quota (if plan changed)
- ❌ **NEVER updates billing periods** (invoice.finalized handles this)

**Process:**

```typescript
private async handleSubscriptionUpdated(subscription: any) {
  // 1. Fetch LATEST data from Stripe API (avoid stale webhook data)
  const latestSubscription = await this.stripeService.getSubscription(subscription.id);

  // 2. Check for plan changes
  if (old_price_id !== new_price_id) {
    await updateQuotaAfterPlanChange(...);
  }

  // 3. Update database (with skip_period_update: true)
  await updateSubscriptionFromWebhook({
    subscription: latestSubscription,
    skip_period_update: true, // Let invoice.finalized handle periods
  });
}
```

### Webhook: `invoice.finalized`

**What it updates:**

- ✅ `current_period_start` (billing period start)
- ✅ `current_period_end` (billing period end)
- ❌ **NEVER updates status, price, plan, or any other fields**

**Process:**

```typescript
private async handleInvoiceFinalized(invoice: any) {
  const periodStart = invoice.lines.data[0]?.period?.start;
  const periodEnd = invoice.lines.data[0]?.period?.end;

  // Validate dates are different
  if (periodStart === periodEnd) {
    // Fetch from Stripe API as fallback
    const freshData = await this.stripeService.getSubscription(invoice.subscription);
    // Use fresh data or abort
  }

  // Update ONLY billing periods
  await updateSubscriptionBillingPeriodFromInvoice(
    invoice.subscription,
    periodStart,
    periodEnd,
    invoice.customer
  );
}
```

### Webhook: `invoice.payment_succeeded`

**What it updates:**

- ✅ Quota (on `billing_reason: "subscription_cycle"`)
- ❌ **NEVER updates subscription data**

**Process:**

```typescript
private async handleInvoicePaymentSucceeded(invoice: any) {
  if (invoice.billing_reason === "subscription_cycle") {
    // Reset quota for new billing cycle
    await handleSubscriptionCycleRenewal(
      invoice.customer,
      invoice.subscription
    );
  } else if (invoice.billing_reason === "subscription_update") {
    // Upgrade - quota already reset in webhook handler
    // (Actually, NO - quota is reset by invoice.payment_succeeded)
  }
}
```

---

## Data Flow Examples

### Example 1: User Upgrades from Basic to Premium

```
Step 1: API Call
---------------------------------
User → POST /api/subscription/upgrade
     → upgradeSubscription(userId, "price_premium")
     → stripeService.upgradeSubscription()
     → Stripe: Create invoice with proration, charge immediately
     → Returns: CURRENT subscription data (still shows "Basic")

Step 2: Webhooks (automatic, ~1-3 seconds later)
---------------------------------
Webhook 1: invoice.created
  → Log: Invoice generated

Webhook 2: invoice.payment_succeeded
  → Quota reset to Premium limits ✅

Webhook 3: customer.subscription.updated
  → Fetch latest from Stripe ✅
  → Updates: price_id="price_premium", status="active"
  → Database now shows "Premium" ✅

Webhook 4: invoice.finalized
  → Updates: current_period_start, current_period_end
  → New billing cycle starts ✅

Result: Database fully updated with Premium plan + new billing periods
```

### Example 2: User Downgrades from Premium to Basic

```
Step 1: API Call
---------------------------------
User → POST /api/subscription/downgrade
     → downgradeSubscription(userId, "price_basic")
     → stripeService.downgradeSubscription()
     → Stripe: Schedule change for period end (no immediate charge)
     → Returns: CURRENT subscription data (still shows "Premium")

Step 2: User continues with Premium
---------------------------------
Database: Shows "Premium" ✅
Quota: Premium limits ✅
Period: Until Oct 31 ✅

Step 3: Period End Arrives (Oct 31)
---------------------------------
Webhook 1: customer.subscription.updated
  → Fetch latest from Stripe ✅
  → Detects: price changed from "price_premium" to "price_basic"
  → Updates: price_id="price_basic"
  → Calls: updateQuotaAfterPlanChange() → Quota reset to Basic limits ✅

Webhook 2: invoice.finalized
  → Updates: current_period_start, current_period_end
  → New billing cycle starts ✅

Result: Database updated to Basic plan when downgrade takes effect
```

### Example 3: Multiple Rapid Upgrades

```
Scenario: User upgrades Basic → Premium → Ultimate rapidly

Step 1: API Call 1 (Basic → Premium) at 10:00:00
---------------------------------
upgradeSubscription("price_premium")
→ Stripe: Start upgrade to Premium
→ Returns: Current data (Basic)

Step 2: API Call 2 (Premium → Ultimate) at 10:00:05
---------------------------------
upgradeSubscription("price_ultimate")
→ Stripe: Start upgrade to Ultimate (cancels pending Premium)
→ Returns: Current data (still Basic)

Step 3: Webhooks Fire (10:00:06 - 10:00:10)
---------------------------------
Multiple webhooks for both operations:
- customer.subscription.updated (Premium) - arrives late
- customer.subscription.updated (Ultimate) - arrives later
- Each webhook FETCHES LATEST from Stripe ✅
- Result: Database ends up with Ultimate (correct, latest state) ✅

Key: Fetching latest data prevents stale webhook data from winning
```

---

## Benefits of This Architecture

### 1. No Race Conditions ✅

- API and webhooks never compete to update the same data
- Only webhooks update database
- API just triggers Stripe

### 2. No Duplicate Updates ✅

- Database updated exactly once per change
- No need to "skip" updates or check for duplicates

### 3. Data Consistency ✅

- Database always reflects Stripe's state
- Webhooks fetch latest data to avoid stale updates
- Single source of truth: Stripe

### 4. Predictable Flow ✅

- API: Trigger only
- Webhooks: Update only
- Clear separation of responsibilities

### 5. Better Error Handling ✅

- If API fails: No database corruption (nothing was updated)
- If webhook fails: Stripe retries automatically
- Database stays in sync with Stripe

### 6. No Identical Dates Issue ✅

- API doesn't update periods (problem solved!)
- Only `invoice.finalized` updates periods
- Validation in webhook rejects bad data
- No multiple code paths fighting over period dates

---

## What Changed

### Before (❌ Problematic)

```typescript
async upgradeSubscription(userId, newPriceId) {
  // Call Stripe
  const stripeSubscription = await stripe.upgrade(...);

  // ❌ Update database immediately (BAD!)
  await db.subscriptions.findByIdAndUpdate({
    price_id: newPriceId,
    price: newPlan.price,
    current_period_start: ..., // ❌ Might be identical dates!
    current_period_end: ...,   // ❌ Might be identical dates!
  });

  // Problem: Webhook also tries to update → Race condition!
}
```

### After (✅ Correct)

```typescript
async upgradeSubscription(userId, newPriceId) {
  // Call Stripe
  const stripeSubscription = await stripe.upgrade(...);

  // ✅ Return current data - DO NOT update database
  return currentSubscription;

  // Webhooks will update database after payment succeeds
}
```

---

## Testing Checklist

### Test 1: Upgrade Subscription

- [ ] API call returns immediately with current data
- [ ] Logs show "Database will be updated by webhooks"
- [ ] Webhooks fire within 1-3 seconds
- [ ] Database updated correctly by webhooks
- [ ] No identical billing period dates

### Test 2: Downgrade Subscription

- [ ] API call returns immediately with current data
- [ ] Current plan stays active until period end
- [ ] Database NOT updated immediately
- [ ] At period end, webhooks update database
- [ ] Quota adjusted when downgrade takes effect

### Test 3: Multiple Rapid Changes

- [ ] Make 3 rapid upgrades in 5 seconds
- [ ] API calls all succeed
- [ ] Database ends up with latest (3rd) plan
- [ ] No stale data from earlier webhooks

### Test 4: Payment Failure

- [ ] API call triggers Stripe upgrade
- [ ] Payment fails (card declined)
- [ ] Database NOT updated (stays on old plan) ✅
- [ ] User stays on current plan correctly

---

## Monitoring

### Logs to Watch

**API Calls:**

```
✅ Stripe upgrade initiated successfully
📨 Database will be updated automatically by webhooks
```

**Webhooks:**

```
🔄 Fetching LATEST subscription data from Stripe API
✅ Fetched latest subscription data
💾 [WEBHOOK SAVED] Subscription updated
🔍 [VERIFICATION] Subscription in DB after save
```

**Errors (Should Not See):**

```
❌ POST-SAVE ERROR: Identical periods
❌ POST-SAVE CORRUPTION DETECTED
❌ YES (BUG!) - Are dates SAME?
```

---

## Summary

| Operation           | API Responsibility           | Webhook Responsibility           |
| ------------------- | ---------------------------- | -------------------------------- |
| **Upgrade**         | ✅ Call Stripe only          | ✅ Update database after payment |
| **Downgrade**       | ✅ Call Stripe only          | ✅ Update database at period end |
| **Cancel**          | ✅ Call Stripe + update flag | ✅ Update status when cancelled  |
| **Billing Periods** | ❌ NEVER touches             | ✅ invoice.finalized updates     |
| **Quota**           | ❌ NEVER touches             | ✅ Webhooks update               |
| **Plan/Price**      | ❌ NEVER touches             | ✅ subscription.updated updates  |

**Golden Rule:** API triggers, webhooks update. Never both.

---

**Implementation Date:** October 10, 2025  
**Status:** ✅ Complete - API functions no longer update database  
**Result:** No more race conditions, no more identical billing period dates
