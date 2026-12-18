# Payment Failure Handling - No Reversion Policy

## Overview

This document explains the simplified payment failure handling that:

1. Prevents `scheduled_downgrade` from being set during upgrade flows
2. **Removes all reversion logic** when upgrade/downgrade payments fail
3. Ensures recurring payment failures move users to free plan **immediately**

## Key Principle

**When payment fails, DO NOT revert anything. User stays on their current plan.**

## Problems Fixed

### Problem 1: scheduled_downgrade During Upgrades

The `scheduled_downgrade` field was being set during upgrades, which was confusing. It should ONLY be used for downgrades.

### Problem 2: Unnecessary Reversion on Payment Failures

When payments failed, the system tried to revert subscriptions, causing complexity and potential race conditions.

### Problem 3: Clarity on Recurring Failures

Need to confirm recurring payment failures move to free plan immediately, not at next cycle.

## Solutions Implemented

### Solution 1: scheduled_downgrade Exclusive to Downgrades

- `scheduled_downgrade` is **ONLY** set during downgrade operations
- **NEVER** set during upgrade operations
- Database naturally retains old plan data until payment succeeds

### Solution 2: No Reversion on Payment Failures

When ANY payment fails (upgrade, downgrade, or recurring):

- **NO database changes** are made
- **NO Stripe API calls** to revert
- User remains on current plan automatically
- Only notification email sent

### Solution 3: Immediate Free Plan on Recurring Failure

When recurring payment fails:

- User moved to free plan **immediately**
- New free subscription created right away
- Does NOT wait for next billing cycle

## Implementation Details

### 1. Simplified Payment Failure Handler (`webhook.controller.ts`)

**Location**: Lines 549-586

**Before**:

```typescript
// Complex reversion logic
if (subscription?.scheduled_downgrade?.price_id) {
  await this.stripeService.updateSubscriptionPrice(...);
  await this.subscriptionService.revertToPreviousPlan(...);
}
```

**After**:

```typescript
// Simple - no reversion
this.logger.log('No reversion needed - user remains on current plan');
this.logger.log('Database unchanged - subscription data preserved');
await this.emailService.sendUpgradePaymentFailedEmail(...);
```

### 2. Removed Revert Method (`subscription.service.ts`)

**Removed**: `revertToPreviousPlan()` method (lines 2761-2814)

- No longer needed
- Simplified codebase

### 3. Recurring Payment Handler (`webhook.controller.ts`)

**Location**: Lines 586-690

**Behavior**: Immediately moves user to free plan

```typescript
if (invoice.billing_reason === "subscription_cycle") {
  // Move to free plan immediately
  await this.subscriptionService.moveUserToFreePlan(
    invoice.customer,
    subscription_id
  );
}
```

### 4. Upgrade Flow Safeguards (`subscription.service.ts`)

**Location**: Lines 705-738

**Added Comments**:

- "DO NOT store previous plan in scheduled_downgrade for upgrades"
- "scheduled_downgrade is NEVER used for upgrades"
- Verification logging

### 5. Webhook Handler (`subscription.service.ts`)

**Location**: Lines 1598-1610

**For Upgrades**: Explicitly clears `scheduled_downgrade` to null

```typescript
this.logger.log("Upgrade detected - ensuring scheduled_downgrade is null");
existingSubscription.scheduled_downgrade = null;
```

## Behavior After Changes

### ✅ Upgrade Payment Failure (Free → Paid)

**What Happens**:

1. User attempts upgrade from Free to Basic
2. Payment fails
3. **NO changes** to database
4. **NO calls** to Stripe
5. User stays on Free Plan
6. Email sent

**Database State**:

- `price_id`: Still Free Plan ✅
- `scheduled_downgrade`: `null` ✅
- `status`: unchanged ✅

### ✅ Downgrade Payment Failure (Paid → Lower)

**What Happens**:

1. User schedules downgrade Premium → Basic
2. `scheduled_downgrade`: Set to Basic plan info
3. At period end, payment for Basic fails
4. **NO changes** to database
5. User stays on Premium Plan
6. Email sent

**Database State**:

- `price_id`: Still Premium ✅
- `scheduled_downgrade`: Still contains Basic plan info
- User can retry or cancel downgrade

### ✅ Recurring Payment Failure

**What Happens**:

1. User's Premium renewal payment fails
2. **Immediately** (not next cycle):
   - New Free Plan subscription created in Stripe
   - Saved to database
   - User switched to Free Plan
3. Email sent

**Database State**:

- New subscription created with Free Plan
- Old subscription remains in database (inactive)

## Key Principles

1. **Simplicity**: Don't manipulate state on failures, let it stay as-is
2. **scheduled_downgrade ONLY for downgrades**: Never for upgrades
3. **No Manual Reversion**: Stripe handles state, webhooks update database
4. **Immediate Free Plan**: Don't delay - move immediately on recurring failure
5. **Email Always**: User gets notified regardless

## Why This Works

### For Upgrades

- Database hasn't been updated yet (webhooks update on success)
- So on failure, database already has correct (old) plan
- No reversion needed!

### For Downgrades

- Current plan is still active
- `scheduled_downgrade` just tracks future intent
- On payment failure, user stays on current plan
- Can retry or cancel the scheduled downgrade

### For Recurring Failures

- Clear signal that user can't pay
- Immediate move to free ensures service continuity
- User can add payment method and upgrade later

## Testing Checklist

### Upgrade Scenarios

- [ ] Free → Basic upgrade with payment failure
  - `scheduled_downgrade` stays `null`
  - Database unchanged
  - Email sent
- [ ] Basic → Premium upgrade with payment failure
  - User stays on Basic
  - No Stripe calls made
  - Email sent

### Downgrade Scenarios

- [ ] Premium → Basic downgrade scheduled
  - `scheduled_downgrade` set with Basic info
- [ ] Downgrade payment fails at period end
  - User stays on Premium
  - `scheduled_downgrade` still set
  - No reversion attempted
  - Email sent

### Recurring Payment Scenarios

- [ ] Recurring payment failure
  - Free plan subscription created **immediately**
  - Not delayed to next cycle
  - Email sent

## Benefits

1. **Simpler Code**: Removed complex reversion logic
2. **Fewer Race Conditions**: Not fighting with webhooks
3. **Better User Experience**: State is predictable
4. **Clearer Intent**: `scheduled_downgrade` has single purpose
5. **Immediate Service**: Free plan available right away on failures

## Related Files

- `/src/modules/subscription/webhook.controller.ts` - Payment failure handling
- `/src/modules/subscription/subscription.service.ts` - Subscription logic
- `/src/database/schemas/subscription.schema.ts` - Schema with `scheduled_downgrade`
- `/SUBSCRIPTION_STATUS_PRESERVATION.md` - Status handling
- `/PAYMENT_FAILURE_EMAIL_NOTIFICATIONS.md` - Email notifications

## Implementation Date

October 13, 2025

---

**Remember**: The best fix for payment failures is NO fix - just let the user stay where they are! 🎯
