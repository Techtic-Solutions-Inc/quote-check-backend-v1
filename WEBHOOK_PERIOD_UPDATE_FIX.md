# Webhook Period Update Fix

## Issue

The `customer.subscription.updated` webhook was attempting to save subscriptions with identical billing periods, causing the Mongoose pre-save hook to block the save operation:

```
❌ MONGOOSE PRE-SAVE HOOK BLOCKED: Attempted to save subscription sub_1SGedJHPUGxOInJMlmhvKYFt with IDENTICAL billing periods!
Start: 2025-10-10T11:40:26.862Z, End: 2025-10-10T11:40:26.862Z.
This would corrupt the database. SAVE OPERATION BLOCKED.
```

### Root Cause

Even though `skip_period_update: true` was being passed to `updateSubscriptionFromWebhook`, the method was still:

1. Extracting billing periods from the subscription object
2. Using those periods for validation logic
3. Logging period information (showing identical periods)
4. In some edge cases, attempting to set period values

## Solution

Modified `updateSubscriptionFromWebhook` to properly respect the `skip_period_update` flag:

### Changes Made

1. **Early Period Extraction Skip**

   ```typescript
   // Extract period dates ONLY if we're allowed to update them
   let periodStart = null;
   let periodEnd = null;

   if (!skip_period_update) {
     const billingPeriod = this.extractBillingPeriod(subscription);
     periodStart = billingPeriod.current_period_start;
     periodEnd = billingPeriod.current_period_end;
   } else {
     this.logger.log(
       `[WEBHOOK] Skipping billing period extraction (skip_period_update=true)`
     );
   }
   ```

2. **Skip Period Change Detection**

   ```typescript
   // Check if billing period changed (indicates immediate change)
   // Only check this if we have period data (skip_period_update=false)
   const currentPeriodChanged =
     !skip_period_update &&
     periodStart &&
     existingSubscription.current_period_start &&
     this.convertUnixToUTC(periodStart) !==
       existingSubscription.current_period_start;
   ```

3. **Block New Subscription Creation**

   ```typescript
   // If we're skipping period updates, we can't create a new subscription
   // because we need valid period dates for initial creation
   if (skip_period_update) {
     this.logger.warn(
       `[WEBHOOK] Cannot create new subscription with skip_period_update=true. Waiting for invoice.payment_succeeded.`
     );
     return;
   }
   ```

4. **Improved Logging**

   ```typescript
   if (skip_period_update) {
     this.logger.log(
       `[WEBHOOK] Saving ${existingSubscription.sub_id}: Price=${existingSubscription.price}, Status=${existingSubscription.status}, Periods=NOT UPDATED (skip_period_update=true)`
     );
   } else {
     this.logger.log(
       `[WEBHOOK] Saving ${existingSubscription.sub_id}: Price=${existingSubscription.price}, Status=${existingSubscription.status}, Periods=${existingSubscription.current_period_start} → ${existingSubscription.current_period_end}`
     );
   }
   ```

5. **Return Early for Invalid Periods**
   ```typescript
   // Validate that period dates are different
   if (periodStart === periodEnd) {
     this.logger.error(
       `❌ [WEBHOOK] REJECTED: Identical periods (${periodStart}), cannot create subscription. Waiting for invoice.payment_succeeded.`
     );
     return;
   }
   ```

## Behavior After Fix

### `customer.subscription.updated` (with `skip_period_update: true`)

✅ **Does:**

- Updates subscription metadata (status, cancel_at_period_end, latest_invoice)
- Updates price_id, type, and price for plan changes
- Updates quota based on new plan
- Stores pending downgrade information

❌ **Does NOT:**

- Extract billing periods from subscription object
- Update current_period_start or current_period_end
- Create new subscriptions (waits for invoice.payment_succeeded)
- Validate or check billing period dates

### `invoice.payment_succeeded`

✅ **Does:**

- Creates new subscriptions with valid billing periods
- Updates ALL fields including billing periods
- Serves as SOURCE OF TRUTH for billing dates
- Resets quota after update

## Expected Logs

### Before Fix (ERROR)

```
[SubscriptionService] [extractBillingPeriod] Item period_start: 1760096233, period_end: 1762774633
[SubscriptionService] [WEBHOOK] Saving sub_xxx: Price=1200, Status=active, Periods=2025-10-10T11:40:26.862Z → 2025-10-10T11:40:26.862Z
❌ MONGOOSE PRE-SAVE HOOK BLOCKED: Attempted to save subscription with IDENTICAL billing periods!
```

### After Fix (SUCCESS)

```
[SubscriptionService] [WEBHOOK] Skipping billing period extraction (skip_period_update=true)
[WebhookController] 🔔 [subscription.updated] Subscription sub_xxx updated in Stripe
[WebhookController] ⚠️  [subscription.updated] NOTE: This event fires when subscription changes, but payment may still fail.
[WebhookController] ⚠️  [subscription.updated] DO NOT mark payment as successful yet - wait for invoice.payment_succeeded
[SubscriptionService] [WEBHOOK] Saving sub_xxx: Price=1200, Status=active, Periods=NOT UPDATED (skip_period_update=true)
[WebhookController] ✅ [subscription.updated] Database updated (billing periods NOT updated - waiting for invoice.payment_succeeded)
```

Then later:

```
[WebhookController] ✅ [invoice.payment_succeeded] 🎉 PAYMENT CONFIRMED - This is the SOURCE OF TRUTH
[WebhookController] 💾 [invoice.payment_succeeded] Updating subscription from invoice data
[SubscriptionService] [invoice.payment_succeeded] Updating subscription sub_xxx from invoice in_xxx
[SubscriptionService] ✅ [invoice.payment_succeeded] Subscription updated successfully:
   - Plan: Premium Plan (premium)
   - Price: $29.99
   - Period: 2025-10-10T00:00:00.000Z → 2025-11-10T00:00:00.000Z
   - Invoice: in_xxx
   - Status: active
```

## Testing

### Test the Fix

1. **Test Upgrade Flow:**

   ```bash
   # Call upgrade API
   POST /subscription/upgrade

   # Expected: customer.subscription.updated should NOT update periods
   # Expected: invoice.payment_succeeded should update ALL fields
   ```

2. **Check Logs:**

   ```bash
   # Should see:
   grep "skip_period_update=true" logs
   grep "Periods=NOT UPDATED" logs

   # Should NOT see:
   grep "IDENTICAL billing periods" logs
   grep "MONGOOSE PRE-SAVE HOOK BLOCKED" logs
   ```

3. **Verify Database:**

   ```bash
   # After customer.subscription.updated
   # Periods should be UNCHANGED

   # After invoice.payment_succeeded
   # Periods should be UPDATED to new values
   ```

## Files Modified

- `src/modules/subscription/subscription.service.ts`
  - `updateSubscriptionFromWebhook()` method

## Benefits

1. ✅ **Prevents Invalid Data**: No more identical billing periods
2. ✅ **Clear Separation**: Only `invoice.payment_succeeded` updates periods
3. ✅ **Better Logging**: Clear indication when periods are skipped
4. ✅ **Safer Logic**: Early returns prevent edge cases
5. ✅ **Follows Principle**: Webhooks as source of truth, not API

## Related Documentation

- `WEBHOOK_DRIVEN_UPGRADE_FLOW.md` - Complete upgrade flow explanation
- `UPGRADE_WEBHOOK_IMPLEMENTATION.md` - Detailed implementation guide
- `SUBSCRIPTION_SCHEMA.md` - Database schema with pre-save hooks

## Summary

The fix ensures that `customer.subscription.updated` webhook **NEVER** touches billing periods when `skip_period_update: true` is passed. Billing periods are ONLY updated by `invoice.payment_succeeded` webhook, which is the single source of truth for billing dates after payment confirmation.

This prevents the Mongoose pre-save hook from blocking saves due to identical billing periods and ensures data integrity throughout the upgrade/downgrade flow.
