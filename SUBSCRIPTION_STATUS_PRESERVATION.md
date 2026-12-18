# Subscription Status Preservation on Payment Failures

## Overview

This document explains the changes made to prevent subscription status from being changed when payments fail, particularly for upgrade payment failures.

## Problem

Previously, when an upgrade payment failed:

1. `invoice.payment_failed` webhook would fire and revert the subscription
2. Stripe would then send a `subscription.updated` webhook (because subscription was changed)
3. `updateSubscriptionFromWebhook` would sync the status from Stripe, potentially changing it to `past_due`, `unpaid`, or other failure states
4. This overwrote the user's original subscription status

## Solution

Modified `updateSubscriptionFromWebhook` in `/src/modules/subscription/subscription.service.ts` to **NOT** automatically sync subscription status from Stripe webhooks.

### Key Change

**Location**: Line 1599-1602 in `subscription.service.ts`

**Before:**

```typescript
// Update status always
existingSubscription.status = subscription.status;
```

**After:**

```typescript
// ⚠️ DO NOT update status here!
// Status should only be updated when payment succeeds (updateSubscriptionFromInvoicePaymentSucceeded)
// Updating status here would change it during upgrade payment failures, which we want to avoid
// existingSubscription.status = subscription.status;
```

## Behavior After Changes

### ✅ Upgrade Payment Failure

- **Flow**: User attempts upgrade → Payment fails → Subscription reverted to previous plan
- **Status**: **PRESERVED** - remains at original status (e.g., `active`)
- **Plan**: Reverted to previous plan (via `revertToPreviousPlan`)
- **Quota**: Preserved - not reset
- **Email**: User receives upgrade payment failed notification

### ✅ Recurring Payment Failure

- **Flow**: Renewal payment fails → User moved to Free Plan
- **Status**: **PRESERVED** on old subscription
- **Plan**: New Free Plan subscription created (via `moveUserToFreePlan`)
- **Quota**: Preserved - not reset
- **Email**: User receives recurring payment failed notification

### ✅ Payment Success

- **Flow**: Payment succeeds (upgrade/renewal) → Subscription updated
- **Status**: **UPDATED** from Stripe (via `updateSubscriptionFromInvoicePaymentSucceeded`)
- **Plan**: Updated to new plan
- **Periods**: Updated with new billing period
- **Quota**: Reset to new plan limits

## Status Update Logic

| Event                                | Status Updated? | Method                                          | Reason                                          |
| ------------------------------------ | --------------- | ----------------------------------------------- | ----------------------------------------------- |
| `subscription.updated`               | ❌ NO           | `updateSubscriptionFromWebhook`                 | Prevents status changes during upgrade failures |
| `invoice.payment_succeeded`          | ✅ YES          | `updateSubscriptionFromInvoicePaymentSucceeded` | Status should reflect successful payment        |
| `invoice.payment_failed` (upgrade)   | ❌ NO           | `revertToPreviousPlan`                          | Preserves original status                       |
| `invoice.payment_failed` (recurring) | ❌ NO           | `moveUserToFreePlan`                            | Creates new subscription, old one preserved     |

## Technical Details

### Methods Modified

1. **`updateSubscriptionFromWebhook`** (subscription.service.ts)
   - Removed automatic status sync from Stripe
   - Status now only updated when payment succeeds
   - Added clear documentation comments

### Methods Unchanged (Correct Behavior)

1. **`updateSubscriptionFromInvoicePaymentSucceeded`** (subscription.service.ts)
   - Still updates status from Stripe after payment succeeds ✅
   - Located at line 1365: `subscription.status = stripe_subscription.status`

2. **`revertToPreviousPlan`** (subscription.service.ts)
   - Does NOT touch status field ✅
   - Only updates: price_id, type, price, scheduled_downgrade

3. **`moveUserToFreePlan`** (subscription.service.ts)
   - Creates new free subscription ✅
   - Does NOT modify old subscription's status

## Testing Scenarios

### Test 1: Upgrade Payment Failure

1. User on Free Plan attempts upgrade to Premium
2. Payment fails (declined card)
3. **Expected**:
   - Subscription status remains `active`
   - Plan reverted to Free Plan
   - Quota unchanged
   - Email sent about failed upgrade

### Test 2: Recurring Payment Failure

1. User on Premium Plan has renewal payment
2. Payment fails
3. **Expected**:
   - Old subscription status preserved
   - New Free Plan subscription created
   - Quota unchanged
   - Email sent about downgrade to free

### Test 3: Successful Upgrade

1. User upgrades from Free to Premium
2. Payment succeeds
3. **Expected**:
   - Subscription status updated to `active` from Stripe
   - Plan updated to Premium
   - Billing periods updated
   - Quota reset to Premium limits

### Test 4: Successful Renewal

1. User on Premium Plan has renewal payment
2. Payment succeeds
3. **Expected**:
   - Subscription status updated from Stripe (should be `active`)
   - Billing periods updated
   - Quota reset

## Benefits

1. **Data Integrity**: Subscription status accurately reflects the user's actual state
2. **User Experience**: Users don't see confusing status changes when upgrade payments fail
3. **Business Logic**: Subscription status remains consistent with the plan they're actually on
4. **Audit Trail**: Status changes only occur when payments actually succeed

## Related Files

- `/src/modules/subscription/subscription.service.ts` - Status update logic modified
- `/src/modules/subscription/webhook.controller.ts` - Payment failure handling (unchanged)
- `/PAYMENT_FAILURE_EMAIL_NOTIFICATIONS.md` - Email notification documentation

## Notes

- Subscription status is now the "source of truth" and only changes when payments succeed
- Stripe's status is NOT automatically synced on every webhook, preventing unwanted status changes
- This ensures subscription status matches the actual plan the user is on
