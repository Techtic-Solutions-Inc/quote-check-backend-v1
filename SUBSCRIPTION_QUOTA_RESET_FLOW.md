# Subscription Quota Reset Flow

## Overview

This document describes the quota reset flow for subscriptions in the quote-check-backend system.

## Key Features

### 1. **Quota Reset on Upgrade/Downgrade**

When a customer or vendor upgrades or downgrades their subscription plan, their quota is **reset immediately** after the plan change.

- **Applies to**: Paid plans only (plans with `unit_amount > 0`)
- **Does NOT apply to**: Free plans (plans with `unit_amount = 0`)
- **Implementation**: Located in `SubscriptionService.upgradeSubscription()` and `SubscriptionService.downgradeSubscription()`

#### Example Flow:

```
User on Basic Plan ($29/month, 50 quotes used)
↓
Upgrades to Premium Plan ($49/month)
↓
Quota immediately resets to 0
↓
User can now upload up to Premium plan's limit
```

### 2. **Quota Reset on Billing Cycle Renewal**

When a new billing cycle starts (from the second month onward), the quota automatically resets via Stripe webhooks using the `invoice.payment_succeeded` event.

- **Trigger**: `invoice.payment_succeeded` webhook with `billing_reason === "subscription_cycle"`
- **Applies to**: Paid plans only (plans with `unit_amount > 0`)
- **Does NOT apply to**: Free plans
- **Implementation**: `WebhookController.handleInvoicePaymentSucceeded()` → `SubscriptionService.handleSubscriptionCycleRenewal()`

#### Example Flow:

```
User on Premium Plan
↓
Month 1: Uses 80 quotes out of 100 limit
↓
Month 2 billing cycle starts (Stripe sends invoice.payment_succeeded)
↓
Quota resets to 0 automatically
↓
User can upload another 100 quotes in Month 2
```

### 3. **Free Plan Migration on Cancellation**

When a subscription is canceled, it is **always set to cancel at period end** (no immediate cancellation option). The user is then **automatically moved to the Free Plan** when the period ends.

- **Cancellation Type**: Only "at_period_end" is supported (immediate cancellation removed)
- **Trigger**: `customer.subscription.deleted` webhook from Stripe
- **Applies to**: All canceled subscriptions
- **Implementation**: `WebhookController.handleSubscriptionDeleted()` → `SubscriptionService.moveUserToFreePlan()`
- **Creates Real Stripe Subscription**: Uses actual Stripe API to create a free plan subscription (not fake data)
- **Note**: Quota is NOT reset when moving to free plan (free plan quotas don't reset)

#### Example Flow:

```
User on Premium Plan
↓
User requests cancellation
↓
System sets cancel_at_period_end = true in Stripe
↓
Subscription remains active until end of billing period
↓
Billing period ends → Stripe sends customer.subscription.deleted webhook
↓
System creates REAL Stripe subscription with free plan price_id
↓
Free subscription synced to database with real Stripe subscription ID
↓
User continues with Free Plan limits (5 quotes for customers, 10 for vendors)
```

### 4. **Free Plan Quota Behavior**

Free plan quotas **do NOT reset**. This is a permanent lifetime limit.

- **Customer Free Plan**: 5 quote uploads (lifetime)
- **Vendor Free Plan**: 10 quote uploads (lifetime)
- **No resets**: Free plans do not participate in monthly quota resets

## Implementation Details

### Modified Files

1. **`src/modules/subscription/subscription.service.ts`**
   - Added `QuoteUploadService` dependency injection
   - Modified `upgradeSubscription()` to reset quota after upgrade (paid plans only)
   - Modified `downgradeSubscription()` to reset quota after downgrade (paid plans only)
   - Added `handleSubscriptionCycleRenewal()` method for billing cycle quota resets
   - Added `moveUserToFreePlan()` method for automatic free plan migration

2. **`src/modules/subscription/webhook.controller.ts`**
   - Modified `handleInvoicePaymentSucceeded()` to trigger quota reset on subscription cycles
   - Modified `handleSubscriptionDeleted()` to move users to free plan on cancellation

3. **`src/modules/subscription/subscription.module.ts`**
   - Added `QuoteUploadService` to providers
   - Added `Guest` schema to imports (required by QuoteUploadService)

### Dependencies

- **QuoteUploadService**: Used for resetting user/guest quota counts
- **PlanModel**: Used to check if a plan is free (unit_amount === 0)
- **UserModel**: Used to get user role for quota operations
- **SubscriptionModel**: Used to track subscription changes

## Webhook Events

### 1. `invoice.payment_succeeded`

```json
{
  "type": "invoice.payment_succeeded",
  "data": {
    "object": {
      "id": "in_xxx",
      "billing_reason": "subscription_cycle",
      "customer": "cus_xxx",
      "subscription": "sub_xxx"
    }
  }
}
```

**Action**: Reset quota for paid plans on new billing cycles

### 2. `customer.subscription.deleted`

```json
{
  "type": "customer.subscription.deleted",
  "data": {
    "object": {
      "id": "sub_xxx",
      "customer": "cus_xxx",
      "status": "canceled"
    }
  }
}
```

**Action**: Move user to appropriate free plan (customer or vendor)

## Testing Checklist

### Upgrade/Downgrade Testing

- [ ] Upgrade from free plan → paid plan (quota should reset)
- [ ] Upgrade from paid plan → higher paid plan (quota should reset)
- [ ] Downgrade from paid plan → lower paid plan (quota should reset)
- [ ] Downgrade from paid plan → free plan (quota should NOT reset)

### Billing Cycle Testing

- [ ] Wait for second month billing cycle on paid plan (quota should reset)
- [ ] Verify free plan does NOT reset quota on billing cycle
- [ ] Check webhook logs for `invoice.payment_succeeded` with `billing_reason: "subscription_cycle"`

### Cancellation Testing

- [ ] Cancel paid subscription with "at_period_end"
- [ ] Wait for cancellation to take effect
- [ ] Verify user is moved to free plan automatically
- [ ] Verify quota is NOT reset when moving to free plan
- [ ] Test for both customers and vendors

### Edge Cases

- [ ] User already on free plan when subscription canceled
- [ ] Multiple rapid upgrades/downgrades
- [ ] Webhook retry scenarios
- [ ] Invalid customer IDs in webhooks

## Logging

All quota reset operations are logged with the following format:

```
[SubscriptionService] Reset quota for user {userId} after upgrade to {planName}
[SubscriptionService] Reset quota for user {userId} on subscription cycle renewal for plan {planName}
[SubscriptionService] Skipped quota reset for user {userId} - free plan ({planName})
[SubscriptionService] Successfully created free plan subscription for user {userId} after canceling subscription {subscriptionId}
```

## Error Handling

- All webhook handlers use try-catch blocks to prevent webhook failures
- Errors are logged but do not cause webhook to return failure
- This ensures Stripe doesn't repeatedly retry failed webhooks
- Critical errors are logged with full stack traces

## Notes

1. **Free Plan Detection**: A plan is considered "free" if `plan.unit_amount === 0`
2. **User Role Mapping**:
   - `RoleEnum.USER` → customer free plan (`plan_free_customer`)
   - `RoleEnum.VENDOR` → vendor free plan (`plan_free_vendor`)
3. **Real Stripe Subscriptions**: Free plan subscriptions are created using actual Stripe API with real subscription IDs (not fake/temporary IDs)
4. **Stripe Customer ID**: Required for webhook processing; must be stored in `user.stripe_customer_id`
5. **Free Plan Price IDs**: Must exist in Stripe and be properly configured in the plans seeder

## Future Enhancements

- [ ] Add quota reset notification emails
- [ ] Implement grace period for quota exceeded scenarios
- [ ] Add quota usage analytics dashboard
- [ ] Support for annual billing cycles
- [ ] Prorated quota adjustments for mid-cycle changes
