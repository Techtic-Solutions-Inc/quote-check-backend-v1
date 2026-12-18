# Cancel Scheduled Downgrade Feature

## Overview

This feature allows users to cancel a scheduled downgrade and keep their current plan. This can only be done before the downgrade takes effect at the end of the billing period.

## Key Changes

### 1. `previous_subscription` Usage Policy

**IMPORTANT:** The `previous_subscription` field is **ONLY** used for tracking pending downgrades, NOT for storing upgrade history.

| Scenario                | `previous_subscription` Value                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------- |
| **Downgrade Scheduled** | `{ price_id: "target_plan", type: "customer", name: "Free Plan", scheduled_at_period_end: true }` |
| **Upgrade**             | `null` (cleared immediately)                                                                      |
| **Renewal**             | `null` (cleared on every renewal)                                                                 |
| **Downgrade Applied**   | `null` (cleared after downgrade takes effect)                                                     |
| **No Pending Changes**  | `null`                                                                                            |

### 2. Implementation

#### New Stripe Service Method

**File:** `src/common/services/stripe.service.ts`

```typescript
async cancelScheduledDowngrade(
  subscriptionId: string,
  subscriptionItemId: string,
  originalPriceId: string
): Promise<Stripe.Subscription> {
  // Revert to original plan - this cancels the pending downgrade
  const subscription = await this.stripe.subscriptions.update(
    subscriptionId,
    {
      items: [{ id: subscriptionItemId, price: originalPriceId }],
      proration_behavior: "none", // No charges for canceling downgrade
      billing_cycle_anchor: "unchanged", // Keep current billing cycle
    }
  );
  return subscription;
}
```

#### New Subscription Service Method

**File:** `src/modules/subscription/subscription.service.ts`

```typescript
async cancelScheduledDowngrade(userId: string): Promise<any> {
  // 1. Get user's active subscription
  const subscription = await this.subscriptionModel.findOne({
    user_id: userId,
    status: { $in: ["active", "trialing"] },
  });

  // 2. Validate there's a scheduled downgrade
  if (!subscription.previous_subscription?.scheduled_at_period_end) {
    throw new BadRequestException(
      "No scheduled downgrade found. Your subscription is not scheduled to change."
    );
  }

  // 3. Cancel downgrade in Stripe (revert to current plan)
  await this.stripeService.cancelScheduledDowngrade(
    subscription.sub_id,
    subscription.subscription_item_id,
    subscription.price_id // Current plan
  );

  // 4. Clear pending downgrade from database
  await this.subscriptionModel.updateOne(
    { _id: subscription._id },
    { $set: { previous_subscription: null } }
  );

  return subscription;
}
```

#### New API Endpoint

**File:** `src/modules/subscription/subscription.controller.ts`

```typescript
@Post("cancel-downgrade")
@HttpCode(HttpStatus.OK)
@ApiOperation({
  summary: "Cancel scheduled downgrade",
  description: "Cancel a scheduled downgrade to keep your current plan."
})
async cancelScheduledDowngrade(@User() user: JWTUserPayload): Promise<any> {
  const result = await this.subscriptionService.cancelScheduledDowngrade(
    user._id
  );

  return {
    success: true,
    message: "Your scheduled downgrade has been canceled. You'll continue with your current plan.",
    data: result,
  };
}
```

### 3. Updated `invoice.payment_succeeded` Logic

The webhook now clears `previous_subscription` in ALL cases except when a scheduled downgrade is taking effect:

```typescript
// Check if plan changed
if (plan_changed) {
  // Check if this was a scheduled downgrade
  const was_scheduled_downgrade =
    subscription.previous_subscription?.scheduled_at_period_end === true &&
    subscription.previous_subscription?.price_id === subscriptionLine.price.id;

  if (was_scheduled_downgrade) {
    // Downgrade taking effect - clear after applying
    subscription.previous_subscription = null;
  } else {
    // Upgrade - clear immediately (not used for history)
    subscription.previous_subscription = null;
  }
} else {
  // Renewal - clear previous_subscription
  subscription.previous_subscription = null;
}
```

## Usage

### Downgrade Flow

```
1. User downgrades Premium → Free
   Database: {
     price_id: "price_premium",
     previous_subscription: {
       price_id: "price_free",
       scheduled_at_period_end: true
     }
   }

2. User changes mind, calls: POST /subscription/cancel-downgrade
   - Stripe updated to keep Premium plan
   - Database: { price_id: "price_premium", previous_subscription: null }

3. At period end, invoice.payment_succeeded fires
   - No scheduled downgrade found
   - User stays on Premium plan
```

### API Endpoints

#### Cancel Scheduled Downgrade

```bash
POST /subscription/cancel-downgrade
Authorization: Bearer <jwt_token>
```

**Success Response (200):**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Your scheduled downgrade has been canceled. You'll continue with your current plan.",
  "data": {
    "_id": "507f1f77bcf86cd799439011",
    "sub_id": "sub_1234567890",
    "status": "active",
    "price": 2999,
    "type": "premium",
    "previous_subscription": null
  },
  "timestamp": "2025-10-10T12:00:00.000Z"
}
```

**Error Response (400):**

```json
{
  "statusCode": 400,
  "message": "No scheduled downgrade found. Your subscription is not scheduled to change.",
  "error": "Bad Request"
}
```

**Error Response (404):**

```json
{
  "statusCode": 404,
  "message": "No active subscription found",
  "error": "Not Found"
}
```

## Testing

### Test Cancel Downgrade

```bash
# 1. User has Premium plan ($29.99)
POST /subscription/downgrade { price_id: "price_free" }

# 2. Verify scheduled downgrade in database
# Expected: previous_subscription = { price_id: "price_free", scheduled_at_period_end: true }

# 3. Cancel the downgrade
POST /subscription/cancel-downgrade

# 4. Check database immediately:
# Expected: previous_subscription = null

# 5. Check Stripe
# Expected: subscription.items[0].price.id = "price_premium" (current plan)

# 6. Wait for billing period end
# Expected: User stays on Premium plan (no downgrade happens)
```

### Test Without Scheduled Downgrade

```bash
# 1. User has Premium plan with no pending changes
POST /subscription/cancel-downgrade

# Expected Error: 400 Bad Request
# "No scheduled downgrade found. Your subscription is not scheduled to change."
```

## Logs

### Successful Cancellation

```
[SubscriptionService] Attempting to cancel scheduled downgrade for user: 68e8efe732384715b45c80de
[SubscriptionService] Found scheduled downgrade: sub_xxx scheduled to change to Free Plan
[SubscriptionService] Canceling downgrade in Stripe: reverting to Premium Plan
[StripeService] Canceling scheduled downgrade for subscription sub_xxx, reverting to price_premium
[StripeService] ✅ Canceled scheduled downgrade for subscription sub_xxx
[SubscriptionService] ✅ [CANCEL DOWNGRADE] Successfully canceled scheduled downgrade
[SubscriptionService] ✅ [CANCEL DOWNGRADE] sub_xxx will continue on Premium Plan
[SubscriptionService] 📨 [CANCEL DOWNGRADE] previous_subscription cleared from database
```

### No Scheduled Downgrade

```
[SubscriptionService] Attempting to cancel scheduled downgrade for user: 68e8efe732384715b45c80de
[SubscriptionService] No scheduled downgrade found for subscription: sub_xxx
[SubscriptionService] Error canceling scheduled downgrade: No scheduled downgrade found. Your subscription is not scheduled to change.
```

## Webhook Safety Net

If the user somehow cancels the downgrade but Stripe already reached the renewal time:

1. The webhook `customer.subscription.updated` will notify backend of the actual active plan
2. Webhook logic correctly updates DB to reflect the actual Stripe state
3. Everything stays consistent automatically ✅

## Files Modified

1. **`src/common/services/stripe.service.ts`**
   - Added `cancelScheduledDowngrade()` method

2. **`src/modules/subscription/subscription.service.ts`**
   - Added `cancelScheduledDowngrade()` method
   - Updated `updateSubscriptionFromInvoicePaymentSucceeded()` to clear `previous_subscription` for upgrades and renewals

3. **`src/modules/subscription/subscription.controller.ts`**
   - Added `POST /subscription/cancel-downgrade` endpoint

## Summary

### The Golden Rules

1. **`previous_subscription` Usage:**
   - ✅ ONLY for pending downgrades (`scheduled_at_period_end: true`)
   - ❌ NOT for upgrade history
   - ❌ NOT for any other purpose

2. **Clearing `previous_subscription`:**
   - After scheduled downgrade takes effect
   - After upgrade completes
   - After renewal (any renewal)
   - After canceling scheduled downgrade

3. **Cancel Downgrade:**
   - Reverts Stripe subscription to current plan
   - Clears `previous_subscription` in database
   - No charges or prorations applied
   - Keeps current billing cycle

This ensures `previous_subscription` is a clean, single-purpose field that only tracks active pending downgrades! 🎉
