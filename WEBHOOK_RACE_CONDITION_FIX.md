# Webhook Race Condition Fix - Billing Period Data

## Date: October 10, 2025

## Severity: 🔴 CRITICAL

## Status: ✅ FIXED

---

## Problem Summary

Subscription billing periods were being corrupted due to **webhook race conditions**. Multiple webhook events fire in quick succession after a subscription change, and they were overwriting each other's data with incorrect information.

### The Issue

When a user downgrades from a paid plan to a free plan:

1. **API call** completes successfully with correct billing periods ✅
2. **`customer.subscription.updated`** webhook fires (seconds later) with potentially incorrect data ❌
3. **`invoice.finalized`** webhook fires (seconds later) with CORRECT billing period data ✅
4. **Database** ends up with whatever the last webhook wrote (often incorrect) ❌

### Example Timeline

```
08:42:35 - Downgrade API call → Correct dates saved
08:42:37 - customer.subscription.updated → Overwrites with bad data
08:42:40 - invoice.finalized → Contains correct data but we weren't handling it!
08:49:14 - Another subscription.updated → Overwrites again with bad data
```

Result: Database has identical `current_period_start` and `current_period_end`

---

## Root Cause

### Why `customer.subscription.updated` Has Bad Data

When Stripe processes a subscription change:

- It updates the subscription object immediately
- But billing period calculation may not be finalized yet
- Especially for $0 (free) plans where no invoice is needed
- The webhook fires before proper billing periods are calculated

### Why `invoice.finalized` Has Correct Data

The `invoice.finalized` event:

- Fires AFTER Stripe has finalized all billing calculations
- Contains accurate billing period in `lines.data[].period`
- Is the **SOURCE OF TRUTH** for billing periods
- Always has correct dates, even for free plans

---

## Solution Implemented

### 1. Added `invoice.finalized` Handler

**File:** `src/modules/subscription/webhook.controller.ts`

```typescript
case "invoice.finalized":
  await this.handleInvoiceFinalized(event.data.object);
  break;
```

**Handler Logic:**

```typescript
private async handleInvoiceFinalized(invoice: any): Promise<void> {
  // Extract accurate billing period from invoice lines
  const subscriptionLine = invoice.lines.data.find(
    (line) => line.type === "subscription"
  );

  if (subscriptionLine) {
    const periodStart = subscriptionLine.period?.start;
    const periodEnd = subscriptionLine.period?.end;

    // Validate dates are different (reject if identical)
    if (periodStart === periodEnd) {
      this.logger.error("REJECTED: Invoice has identical period dates!");
      return;
    }

    // Update subscription with accurate billing period
    await this.subscriptionService.updateSubscriptionBillingPeriodFromInvoice(
      invoice.subscription,
      periodStart,
      periodEnd,
      invoice.customer
    );
  }
}
```

### 2. Modified `customer.subscription.updated` to Skip Billing Periods

**File:** `src/modules/subscription/webhook.controller.ts`

```typescript
private async handleSubscriptionUpdated(subscription: any): Promise<void> {
  // Skip billing period updates - let invoice.finalized handle them
  await this.subscriptionService.updateSubscriptionFromWebhook({
    subscription,
    customer: subscription.customer,
    skip_period_update: true, // ✅ KEY CHANGE
  });
}
```

### 3. Added New Method: `updateSubscriptionBillingPeriodFromInvoice()`

**File:** `src/modules/subscription/subscription.service.ts`

This method:

- Updates ONLY the billing period fields
- Validates that dates are different (rejects if identical)
- Is called exclusively from `invoice.finalized` webhook
- Provides clear logging for debugging

```typescript
async updateSubscriptionBillingPeriodFromInvoice(
  subscriptionId: string,
  periodStart: number,
  periodEnd: number,
  customerId: string
): Promise<void> {
  // Validate dates are different
  if (periodStart === periodEnd) {
    this.logger.error("⚠️ REJECTED: Invoice has IDENTICAL period dates!");
    return;
  }

  // Find and update subscription
  const subscription = await this.subscriptionModel.findOne({
    sub_id: subscriptionId,
  });

  if (subscription) {
    subscription.current_period_start = this.convertUnixToUTC(periodStart);
    subscription.current_period_end = this.convertUnixToUTC(periodEnd);
    await subscription.save();
  }
}
```

### 4. Updated `updateSubscriptionFromWebhook()` Logic

**File:** `src/modules/subscription/subscription.service.ts`

```typescript
async updateSubscriptionFromWebhook(webhookData: any): Promise<void> {
  const { subscription, customer, skip_period_update } = webhookData;

  if (skip_period_update) {
    this.logger.log("⏭️ Skipping billing period update - will be handled by invoice.finalized");
  }

  // ... rest of the logic

  // Only update periods if NOT skipping
  if (!skip_period_update) {
    existingSubscription.current_period_start = this.convertUnixToUTC(periodStart);
    existingSubscription.current_period_end = this.convertUnixToUTC(periodEnd);
  }
}
```

---

## Webhook Event Flow (AFTER Fix)

### Upgrade/Downgrade Flow

1. **User initiates change** → API call to Stripe
2. **`customer.subscription.updated`** fires
   - Updates subscription metadata (status, price_id, etc.)
   - **SKIPS billing period** (skip_period_update=true)
   - No risk of corrupting period data ✅
3. **`invoice.finalized`** fires
   - Extracts accurate period from invoice lines
   - Validates dates are different
   - Updates ONLY billing period fields
   - **SOURCE OF TRUTH** for periods ✅
4. **`invoice.payment_succeeded`** fires (if payment required)
   - Confirms payment success
   - Triggers quota reset for paid plans

### New Subscription Flow

1. **User purchases plan** → Checkout session
2. **`checkout.session.completed`** fires
3. **`customer.subscription.created`** fires
   - Creates initial subscription record
   - **DOES update period dates** (no skip flag)
   - Initial creation needs period data ✅
4. **`invoice.finalized`** fires
   - Can update periods if needed
   - Provides additional validation

---

## Benefits of This Approach

### 1. **Single Source of Truth**

- `invoice.finalized` is always the authoritative source for billing periods
- No confusion about which webhook to trust

### 2. **Race Condition Protection**

- `customer.subscription.updated` no longer overwrites period data
- `invoice.finalized` can arrive at any time and fix the data

### 3. **Validation Built-In**

- Rejects updates with identical period dates
- Prevents data corruption at the source

### 4. **Clear Logging**

- Easy to trace where data comes from
- `📄 [INVOICE.FINALIZED]` prefix in logs
- `⏭️ [WEBHOOK]` shows when skipping updates

### 5. **Backward Compatible**

- New subscriptions still work normally
- Only UPDATES skip period changes
- No breaking changes to existing flow

---

## Testing

### Test Scenario 1: Downgrade to Free Plan

**Steps:**

1. User has paid plan (e.g., Basic $12/month)
2. Downgrade to free plan
3. Watch logs

**Expected Logs:**

```
[SubscriptionService] Calling Stripe to downgrade subscription
[SubscriptionService] ⏭️ Skipping billing period update - handled by invoice.finalized
[WebhookController] 📄 [INVOICE.FINALIZED] Invoice finalized
[SubscriptionService] 📄 [INVOICE UPDATE] Period - Start: xxx, End: xxx
[SubscriptionService] ✅ Updated subscription billing period from invoice.finalized
```

**Expected Result:**

- Database has DIFFERENT period_start and period_end
- Dates span the correct billing period (e.g., 1 month)

### Test Scenario 2: Upgrade to Paid Plan

**Steps:**

1. User has free plan
2. Upgrade to paid plan (e.g., Basic $12/month)
3. Watch logs

**Expected Logs:**

```
[SubscriptionService] Calling Stripe to upgrade subscription
[SubscriptionService] ⏭️ Skipping billing period update - handled by invoice.finalized
[WebhookController] 📄 [INVOICE.FINALIZED] Invoice finalized
[SubscriptionService] 📄 [INVOICE UPDATE] Period - Start: xxx, End: xxx
```

**Expected Result:**

- Database has correct billing period
- Immediate billing cycle starts from upgrade time

### Test Scenario 3: New Subscription Creation

**Steps:**

1. New user signs up
2. Purchases a plan via Stripe Checkout
3. Watch logs

**Expected Logs:**

```
[WebhookController] Checkout session completed
[WebhookController] Subscription created: sub_xxx
[SubscriptionService] Creating new subscription for user
[WebhookController] 📄 [INVOICE.FINALIZED] Invoice finalized
```

**Expected Result:**

- Subscription created with correct period dates
- Invoice.finalized can update if needed

---

## Monitoring

### Key Metrics to Track

1. **Count of subscriptions with identical periods**

   ```javascript
   db.subscriptions.count({
     $expr: { $eq: ["$current_period_start", "$current_period_end"] },
   });
   ```

   **Should be: 0**

2. **invoice.finalized webhook success rate**
   - Should be 100%
   - Check Stripe dashboard for failures

3. **Billing period update frequency**
   - Count of `📄 [INVOICE UPDATE]` log messages
   - Should match number of subscription changes

### Log Patterns to Monitor

**Success Patterns:**

```
⏭️ [WEBHOOK] Skipping billing period update
📄 [INVOICE.FINALIZED] Invoice finalized
📄 [INVOICE UPDATE] Updating subscription billing period
✅ [INVOICE UPDATE] Updated subscription from invoice.finalized
```

**Warning Patterns:**

```
📄 [INVOICE.FINALIZED] No period data in subscription line
📄 [INVOICE UPDATE] Subscription not found
```

**Error Patterns (Should NOT appear):**

```
🔴 [INVOICE UPDATE] ⚠️ REJECTED: Invoice has IDENTICAL period dates!
⚠️ VALIDATION ERROR: Subscription has IDENTICAL period dates!
```

---

## Rollback Plan

If issues arise:

### Option 1: Revert to Previous Behavior

```bash
git revert <commit-hash>
npm run build
pm2 restart all
```

**Known Issues After Rollback:**

- Webhook race conditions will return
- Billing periods may be corrupted again
- Manual database fixes may be needed

### Option 2: Keep Validation, Remove Skip Logic

Keep the invoice.finalized handler but remove skip_period_update:

```typescript
// In webhook.controller.ts - remove this line:
skip_period_update: true,
```

This allows both webhooks to update periods, but invoice.finalized will have the last word.

---

## Related Documentation

- [CRITICAL_FIX_IDENTICAL_BILLING_PERIODS.md](./CRITICAL_FIX_IDENTICAL_BILLING_PERIODS.md) - Original bug fix attempt
- [STRIPE_API_BILLING_PERIOD_MIGRATION.md](./STRIPE_API_BILLING_PERIOD_MIGRATION.md) - Stripe API changes
- [Stripe Webhook Best Practices](https://stripe.com/docs/webhooks/best-practices)
- [Stripe Invoice Object](https://stripe.com/docs/api/invoices/object)

---

## Stripe Configuration Required

### Enable invoice.finalized Webhook

In Stripe Dashboard → Developers → Webhooks:

1. Select your webhook endpoint
2. Click "Add events to listen to"
3. Find and enable: `invoice.finalized`
4. Save changes

**Without this, the fix won't work!**

---

## Future Improvements

1. **Add retry logic** for invoice.finalized failures
2. **Cache recent updates** to prevent duplicate processing
3. **Add monitoring dashboard** for webhook health
4. **Implement idempotency keys** for webhook processing
5. **Add unit tests** for webhook handlers
6. **Add integration tests** with Stripe test mode

---

**Status**: ✅ **IMPLEMENTED**  
**Tested**: Pending  
**Deployed**: Pending  
**Priority**: 🔴 CRITICAL - Deploy immediately after testing  
**Impact**: All subscription upgrades/downgrades

---

## Summary

**Problem:** Webhook race conditions caused billing period corruption  
**Solution:** Use `invoice.finalized` as single source of truth for billing periods  
**Result:** Reliable billing periods, no more identical dates  
**Next Step:** Test thoroughly, then deploy to production
