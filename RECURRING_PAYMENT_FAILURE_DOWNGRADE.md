# Recurring Payment Failure - Downgrade to Free Plan

## Overview

This document describes how the system handles recurring payment failures by downgrading users to the free plan instead of creating a new subscription.

## Problem Statement

Previously, when a recurring payment failed on an upgrade:

- The system would create a **NEW** free plan subscription for the user
- This resulted in multiple subscriptions for the same user
- The original paid subscription remained in Stripe

## Solution

The system now **downgrades the existing subscription** to the free plan instead of creating a new one:

- The existing subscription is updated to use the free plan's price
- No new subscription is created
- Subscription continuity is maintained

## Implementation Details

### Modified Methods

#### 1. `moveUserToFreePlan()` in `subscription.service.ts`

Added a new parameter `shouldDowngradeExisting` (default: `false`):

```typescript
async moveUserToFreePlan(
  customerId: string,
  canceledSubscriptionId: string,
  shouldDowngradeExisting: boolean = false
): Promise<void>
```

**Behavior:**

- **When `shouldDowngradeExisting = true`:**
  1. Finds the existing subscription in the database
  2. Updates the Stripe subscription to use the free plan's price ID
  3. Updates the database record with new plan details
  4. No new subscription is created
  5. Falls back to creating new subscription if downgrade fails

- **When `shouldDowngradeExisting = false` (default):**
  - Creates a new free plan subscription (original behavior)
  - Used when subscription is deleted/canceled completely

#### 2. `handleInvoicePaymentFailed()` in `webhook.controller.ts`

Updated to pass `shouldDowngradeExisting = true` for recurring payment failures:

```typescript
// For subscription_cycle (recurring payment failures)
await this.subscriptionService.moveUserToFreePlan(
  invoice.customer,
  subscription_id,
  true // Downgrade existing subscription
);
```

### Use Cases

| Scenario                                       | `shouldDowngradeExisting` | Behavior                                      |
| ---------------------------------------------- | ------------------------- | --------------------------------------------- |
| Recurring payment fails (`subscription_cycle`) | `true`                    | Downgrades existing subscription to free plan |
| Subscription deleted by Stripe                 | `false` (default)         | Creates new free plan subscription            |
| Manual cancellation                            | `false` (default)         | Creates new free plan subscription            |
| Upgrade payment fails (`subscription_update`)  | N/A                       | User remains on current plan (no downgrade)   |

## Webhook Flow

### Recurring Payment Failure (subscription_cycle)

1. **Webhook received:** `invoice.payment_failed` with `billing_reason = "subscription_cycle"`
2. **Log error:** Payment failure details logged
3. **Card handling:** Mark payment method as inactive if card-related error
4. **Downgrade:** Call `moveUserToFreePlan()` with `shouldDowngradeExisting = true`
5. **Update Stripe:** Existing subscription updated to free plan price
6. **Update database:** Subscription record updated with:
   - `price_id`: Free plan's price ID
   - `price`: 0 (free)
   - `status`: Updated from Stripe
   - `current_period_start` and `current_period_end`: Updated from Stripe
   - `scheduled_downgrade`: Cleared
   - `cancel_at_period_end`: Set to `false`
7. **Preserve quota:** User's current quota is NOT reset
8. **Send email:** Recurring payment failed email sent to user

### Upgrade Payment Failure (subscription_update)

1. **Webhook received:** `invoice.payment_failed` with `billing_reason = "subscription_update"`
2. **No reversion:** User remains on current plan
3. **No downgrade:** Database and quota preserved
4. **Send email:** Upgrade payment failed email sent to user

## Benefits

✅ **No duplicate subscriptions:** Updates existing subscription instead of creating new one

✅ **Maintains subscription continuity:** Same subscription ID preserved

✅ **Quota preserved:** User's upload quota is not reset on payment failure

✅ **Automatic fallback:** If downgrade fails, system creates new subscription

✅ **Clean Stripe dashboard:** No multiple subscriptions per customer

## Error Handling

If the downgrade operation fails:

1. Error is logged
2. System falls back to creating a new free plan subscription
3. User is still moved to free plan (graceful degradation)

## Database Updates

When downgrading existing subscription, the following fields are updated:

```typescript
existingSubscription.price_id = freePlan.price_id;
existingSubscription.price = freePlan.unit_amount; // 0
existingSubscription.currency = freePlan.currency;
existingSubscription.status = updatedStripeSubscription.status;
existingSubscription.current_period_start = convertedStartDate;
existingSubscription.current_period_end = convertedEndDate;
existingSubscription.subscription_item_id = subscriptionItem.id;
existingSubscription.scheduled_downgrade = null;
existingSubscription.cancel_at_period_end = false;
```

## Testing

### Manual Testing

1. **Recurring payment failure:**
   - Create a paid subscription for a user
   - Simulate a recurring payment failure in Stripe
   - Verify subscription is downgraded to free plan (same subscription ID)
   - Verify no new subscription is created
   - Verify quota is preserved

2. **Subscription deletion:**
   - Cancel a paid subscription in Stripe
   - Verify new free plan subscription is created (different subscription ID)

### Logs to Monitor

```
⬇️ [invoice.payment_failed] Downgrading user to free plan due to recurring payment failure
⬇️ Downgrading existing subscription sub_xxx to free plan instead of creating new subscription
✅ Stripe subscription sub_xxx downgraded to free plan
✅ Successfully downgraded existing subscription sub_xxx to free plan for user xxx
✅ [invoice.payment_failed] User downgraded to free plan successfully (existing subscription updated)
```

## Related Files

- `/src/modules/subscription/subscription.service.ts` - Contains `moveUserToFreePlan()` method
- `/src/modules/subscription/webhook.controller.ts` - Contains webhook handlers
- `/src/common/services/stripe.service.ts` - Contains `updateSubscription()` method
- `PAYMENT_FAILURE_NO_REVERSION.md` - Documents upgrade payment failure behavior
- `PAYMENT_FAILURE_EMAIL_NOTIFICATIONS.md` - Documents email notifications

## Configuration

No additional configuration is required. The feature works with existing:

- Stripe API integration
- Free plan configuration in database
- Webhook endpoints

## Summary

When a recurring payment fails, the system now **downgrades the existing subscription** to the free plan instead of creating a new one. This prevents duplicate subscriptions and maintains subscription continuity while ensuring users still have access to the free tier.
