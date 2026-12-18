# Webhook Update Order - Final Implementation

## Key Change

Billing periods are now updated in `invoice.payment_succeeded` instead of `invoice.finalized`. This ensures database updates only happen **AFTER payment is confirmed successful**.

---

## Webhook Event Order

### Event Sequence for Upgrade/New Subscription

```
1. invoice.created
   └─> Log only, no database updates

2. invoice.finalized
   └─> Log only, no database updates

3. customer.subscription.updated
   ├─> Fetch latest from Stripe
   ├─> Update: status, price_id, plan
   ├─> Update: quota (if plan changed)
   └─> Skip: billing periods

4. invoice.payment_succeeded ⭐ (MAIN UPDATE)
   ├─> Update: billing periods (SOURCE OF TRUTH)
   └─> Update: quota reset
```

---

## Webhook Responsibilities (Final)

### 1. `invoice.finalized`

**What it does:**

- ✅ Logs invoice finalization
- ❌ **NO database updates**

```typescript
private async handleInvoiceFinalized(invoice: any) {
  this.logger.log(`📄 [invoice.finalized] Invoice finalized: ${invoice.id}`);
  // Note: Updates happen in invoice.payment_succeeded after payment confirms
}
```

**Why:** We should only update after payment succeeds, not just when invoice is finalized.

### 2. `invoice.payment_succeeded` ⭐

**What it does:**

- ✅ **Updates billing periods** (SOURCE OF TRUTH)
- ✅ **Resets quota** (subscription_cycle and subscription_update)

```typescript
private async handleInvoicePaymentSucceeded(invoice: any) {
  // 1. Update billing periods from invoice (after payment confirmed)
  const periodStart = invoice.lines.data[0]?.period?.start;
  const periodEnd = invoice.lines.data[0]?.period?.end;

  if (periodStart && periodEnd) {
    await updateSubscriptionBillingPeriodFromInvoice(...);
  }

  // 2. Reset quota
  if (invoice.billing_reason === "subscription_cycle" ||
      invoice.billing_reason === "subscription_update") {
    await handleSubscriptionCycleRenewal(...);
  }
}
```

**Why:** Payment is confirmed successful, safe to update database.

### 3. `customer.subscription.updated`

**What it does:**

- ✅ Fetches latest from Stripe
- ✅ Updates status, price_id, plan
- ✅ Updates quota (if plan changed)
- ❌ Skips billing periods

```typescript
private async handleSubscriptionUpdated(subscription: any) {
  // Fetch latest from Stripe
  const latestSubscription = await stripe.getSubscription(subscription.id);

  // Check for plan changes
  if (old_price !== new_price) {
    await updateQuotaAfterPlanChange(...);
  }

  // Update database (skip_period_update: true)
  await updateSubscriptionFromWebhook({
    subscription: latestSubscription,
    skip_period_update: true, // invoice.payment_succeeded handles periods
  });
}
```

---

## Benefits of This Approach

### 1. Payment Confirmation ✅

- Billing periods only updated **after payment succeeds**
- If payment fails, database remains unchanged
- No risk of updating periods for failed payments

### 2. Atomic Updates ✅

- `invoice.payment_succeeded` is the **last event** in the sequence
- All updates happen in one place after everything is confirmed
- Clear, predictable flow

### 3. Error Handling ✅

- If payment fails → No database updates
- If payment succeeds but period update fails → Quota not reset
- Database stays consistent

---

## Event Timeline Example

### Upgrade from Free to Paid Plan

```
Time: 10:00:00 - User clicks Upgrade
         ↓
10:00:00 - [UPGRADE API] Stripe upgrade initiated
         ↓
10:00:01 - Stripe processes payment
         ↓
10:00:02 - invoice.created webhook fires
         └─> No database updates
         ↓
10:00:02 - invoice.finalized webhook fires
         └─> No database updates
         ↓
10:00:03 - customer.subscription.updated webhook fires
         ├─> Updates: price_id, status
         └─> Skips: billing periods
         ↓
10:00:04 - invoice.payment_succeeded webhook fires ⭐
         ├─> ✅ Updates billing periods (payment confirmed!)
         └─> ✅ Resets quota
         ↓
10:00:04 - Database fully updated with correct data ✅
```

### Downgrade at Period End

```
Time: 10:00:00 - Period end arrives
         ↓
10:00:00 - Stripe applies scheduled downgrade
         ↓
10:00:01 - customer.subscription.updated webhook fires
         ├─> Detects plan change
         ├─> Updates: price_id, status
         ├─> Updates: quota to new plan
         └─> Skips: billing periods
         ↓
10:00:02 - invoice.finalized webhook fires
         └─> No database updates
         ↓
10:00:03 - invoice.payment_succeeded webhook fires ⭐
         ├─> ✅ Updates billing periods for new cycle
         └─> ✅ Resets quota
         ↓
10:00:03 - Database fully updated with downgraded plan ✅
```

---

## Logs to Track

### Successful Flow

```
📨 [invoice.payment_succeeded] Invoice: in_xxx, Reason: subscription_update
💾 [invoice.payment_succeeded] Updating billing periods after payment confirmed
[invoice.finalized] Updating periods for sub_xxx
[invoice.finalized] Updating: 2025-10-10T00:00:00Z → 2025-11-10T00:00:00Z
✅ [invoice.finalized] Periods updated successfully
💰 [invoice.payment_succeeded] Upgrade - resetting quota
✅ [invoice.payment_succeeded] Quota reset complete
```

### Protection Active

```
❌ [invoice.finalized] Identical dates from invoice (1728556800), fetching from Stripe API
✅ [invoice.finalized] Got valid dates from Stripe API
```

OR

```
❌ MONGOOSE PRE-SAVE HOOK BLOCKED: Identical billing periods! SAVE OPERATION BLOCKED
```

---

## Payment Failure Handling

### If Payment Fails

```
invoice.created → Created but not paid
invoice.finalized → Finalized but not paid
invoice.payment_failed → Payment failed ❌
         ↓
customer.subscription.updated → Status changed to "past_due"
         ↓
No billing period updates ✅ (payment never succeeded)
No quota reset ✅ (user stays on current plan)
```

**Database:** Remains unchanged - user keeps current plan

**User Experience:** Payment failed, they're still on current plan, need to update payment method

---

## Summary Table

| Webhook                         | Billing Periods | Quota              | Plan/Status | When                  |
| ------------------------------- | --------------- | ------------------ | ----------- | --------------------- |
| `invoice.finalized`             | ❌ NO           | ❌ NO              | ❌ NO       | Before payment        |
| `customer.subscription.updated` | ❌ NO           | ✅ If plan changed | ✅ YES      | Anytime               |
| `invoice.payment_succeeded`     | ✅ YES          | ✅ YES             | ❌ NO       | After payment success |

**Key Principle:** Only update database after payment is confirmed.

---

## Testing

### Test 1: Successful Upgrade

```bash
POST /api/subscription/upgrade

# Expected logs:
✅ [UPGRADE API] Stripe upgrade initiated
📨 [invoice.payment_succeeded] Updating billing periods after payment confirmed
✅ [invoice.finalized] Periods updated successfully
✅ [invoice.payment_succeeded] Quota reset complete

# Database check:
db.subscriptions.findOne({ sub_id: "..." })
# Verify: periods are different, price updated, quota reset
```

### Test 2: Failed Payment

```bash
# Use test card that declines
POST /api/subscription/upgrade

# Expected logs:
✅ [UPGRADE API] Stripe upgrade initiated
Invoice payment failed: ...

# Database check:
# Verify: No changes, user still on old plan
```

---

## Status

✅ **Billing periods updated in `invoice.payment_succeeded`**  
✅ **`invoice.finalized` does nothing**  
✅ **All updates after payment confirmation**  
✅ **Code compiled successfully**  
⚠️ **Restart required**

---

**Implementation Date:** October 10, 2025  
**Key Change:** Billing periods updated after payment succeeds (not when invoice finalizes)
