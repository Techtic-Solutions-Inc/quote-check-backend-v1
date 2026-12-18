# Upgrade/Downgrade with Pending Changes Implementation

## Overview

This document describes the complete implementation for handling subscription upgrades and downgrades according to Stripe's standard behavior, including:

1. **Downgrades scheduled at period end** (not immediate)
2. **Upgrades that cancel pending downgrades** automatically
3. **Immediate quota updates on upgrades**
4. **Proper webhook handling** for plan changes

## Key Principles

### 1. Downgrade Behavior

When a user downgrades their subscription:

- ✅ **Current plan remains active** until the end of the billing period
- ✅ **No immediate charge** or refund (no proration)
- ✅ **Change is scheduled** for the period end
- ✅ **User keeps current quota** until downgrade takes effect
- ✅ **User can upgrade** before the downgrade happens to cancel it

**Stripe API Settings:**

```typescript
{
  proration_behavior: "none",              // No refund/charge
  billing_cycle_anchor: "unchanged"        // Keep existing billing cycle
}
```

### 2. Upgrade Behavior

When a user upgrades their subscription:

- ✅ **Immediate activation** of new plan
- ✅ **Proration calculated and charged** immediately
- ✅ **New billing cycle starts** immediately
- ✅ **Quota reset immediately** to new plan's limits
- ✅ **Pending downgrade cancelled** automatically if one exists

**Stripe API Settings:**

```typescript
{
  proration_behavior: "always_invoice",    // Create invoice and charge immediately
  billing_cycle_anchor: "now"             // Start new billing cycle now
}
```

### 3. Mid-Cycle Upgrade (Cancelling Pending Downgrade)

When a user has a scheduled downgrade and upgrades before it takes effect:

- ✅ **Pending downgrade is cancelled** automatically by Stripe
- ✅ **Upgrade applies immediately** with proration
- ✅ **Quota updated immediately** to new plan's limits
- ✅ **User never experiences** the downgraded plan

## Implementation Details

### Database Schema Changes

**File:** `src/database/schemas/subscription.schema.ts`

Added `scheduled_at_period_end` flag to track pending downgrades:

```typescript
export class PreviousSubscription {
  @Prop({ type: String })
  price_id: string;

  @Prop({ type: String })
  type: string;

  @Prop({ type: String })
  name: string;

  @Prop({ type: Boolean })
  scheduled_at_period_end?: boolean; // NEW: Tracks pending changes
}
```

### Stripe Service Updates

**File:** `src/common/services/stripe.service.ts`

#### 1. Downgrade Method

```typescript
async downgradeSubscription(subscriptionId: string, newPriceId: string) {
  // Schedule change for period end - NOT immediate
  const subscription = await this.stripe.subscriptions.update(subscriptionId, {
    items: [{ id: subscriptionItemId, price: newPriceId }],
    proration_behavior: "none",           // No proration
    billing_cycle_anchor: "unchanged"     // Keep billing cycle
  });

  // Logs when the change will take effect
}
```

**Key Points:**

- Works for both FREE and PAID plan downgrades
- User keeps current plan until period end
- No immediate database price update (stored as pending)

#### 2. Upgrade Method

```typescript
async upgradeSubscription(subscriptionId: string, newPriceId: string) {
  const currentSub = await this.stripe.subscriptions.retrieve(subscriptionId);

  // Check for pending downgrade (automatically cancelled by Stripe)
  const pendingUpdate = /* check logic */;
  if (pendingUpdate) {
    this.logger.log("⚠️ Pending downgrade detected - will be CANCELLED");
  }

  // Apply upgrade immediately
  const subscription = await this.stripe.subscriptions.update(subscriptionId, {
    items: [{ id: subscriptionItemId, price: newPriceId }],
    proration_behavior: "always_invoice",  // Charge immediately
    billing_cycle_anchor: "now"           // Start new cycle
  });

  // Logs confirmation of pending downgrade cancellation
}
```

**Key Points:**

- Detects pending downgrades
- Applies upgrade immediately
- Stripe automatically cancels pending changes

### Subscription Service Updates

**File:** `src/modules/subscription/subscription.service.ts`

#### 1. Downgrade Logic

```typescript
async downgradeSubscription(userId: string, newPriceId: string) {
  // ... validation ...

  // Schedule downgrade on Stripe
  const stripeSubscription = await this.stripeService.downgradeSubscription(
    subscription.sub_id,
    newPriceId
  );

  // IMPORTANT: Do NOT update price_id or price in database yet!
  // Store pending change information only
  const updateData = {
    previous_subscription: {
      price_id: newPriceId,              // PENDING new price
      type: newPlan.type,
      name: newPlan.name,
      scheduled_at_period_end: true      // Flag for pending change
    }
  };

  await this.subscriptionModel.findByIdAndUpdate(subscription._id, updateData);

  // DO NOT reset quota - user keeps current limits until change takes effect
  this.logger.log(`Quota NOT reset - user keeps current plan limits`);
}
```

**Key Points:**

- Current `price_id` and `price` remain unchanged
- Pending downgrade stored in `previous_subscription` with flag
- Quota not reset until downgrade actually takes effect

#### 2. Upgrade Logic

```typescript
async upgradeSubscription(userId: string, newPriceId: string) {
  // Check for pending downgrade
  const has_pending_downgrade =
    subscription.previous_subscription?.scheduled_at_period_end === true;

  if (has_pending_downgrade) {
    this.logger.log(
      `⚠️ PENDING DOWNGRADE DETECTED - Will be CANCELLED by upgrade`
    );
  }

  // Upgrade on Stripe (cancels pending downgrade automatically)
  const stripeSubscription = await this.stripeService.upgradeSubscription(
    subscription.sub_id,
    newPriceId
  );

  // Update database - clear pending downgrade flag
  const updateData = {
    price_id: newPriceId,
    price: newPlan.unit_amount,
    type: newPlan.type,
    currency: newPlan.currency,
    previous_subscription: oldPlan ? {
      price_id: oldPlan.price_id,
      type: oldPlan.type,
      name: oldPlan.name,
      scheduled_at_period_end: undefined  // Clear pending flag
    } : null
  };

  await this.subscriptionModel.findByIdAndUpdate(subscription._id, updateData);

  // Reset quota IMMEDIATELY
  if (newPlan.unit_amount > 0) {
    await this.quoteUploadService.resetQuoteUploadCount(userId, user.role);
    this.logger.log(`✅ IMMEDIATELY reset quota to ${newPlan.name} limits`);
  }
}
```

**Key Points:**

- Detects and logs pending downgrade cancellation
- Updates database with new plan immediately
- Resets quota immediately for new plan

#### 3. New Method: Update Quota After Plan Change

```typescript
async updateQuotaAfterPlanChange(
  customerId: string,
  subscriptionId: string,
  newPriceId: string
): Promise<void> {
  // Called by webhook when scheduled downgrade takes effect

  const user = await this.userModel.findOne({ stripe_customer_id: customerId });
  const newPlan = await this.planModel.findOne({ price_id: newPriceId });

  this.logger.log(
    `[PLAN CHANGE] Scheduled downgrade has taken effect. ` +
    `Updating quota to ${newPlan.name} plan limits`
  );

  // Reset quota to new (lower) plan limits
  if (newPlan.unit_amount > 0) {
    await this.quoteUploadService.resetQuoteUploadCount(
      user._id.toString(),
      user.role
    );
    this.logger.log(`✅ [PLAN CHANGE] Reset quota to ${newPlan.name} limits`);
  }
}
```

**Key Points:**

- Called by webhook when plan actually changes
- Updates quota to match new (downgraded) plan
- Logs the plan change taking effect

### Webhook Updates

**File:** `src/modules/subscription/webhook.controller.ts`

#### 1. Subscription Updated Webhook

```typescript
private async handleSubscriptionUpdated(subscription: any): Promise<void> {
  const currentPriceId = subscription.items?.data?.[0]?.price?.id;

  // Check if this is a pending downgrade taking effect
  const previous_attributes = subscription.previous_attributes;
  if (previous_attributes?.items?.data?.[0]?.price?.id) {
    const old_price_id = previous_attributes.items.data[0].price.id;
    const new_price_id = currentPriceId;

    if (old_price_id !== new_price_id) {
      this.logger.log(
        `🔄 PLAN CHANGE DETECTED: ${old_price_id} → ${new_price_id}. ` +
        `Scheduled downgrade is taking effect.`
      );

      // Update quota based on new plan
      await this.subscriptionService.updateQuotaAfterPlanChange(
        subscription.customer,
        subscription.id,
        new_price_id
      );
    }
  }

  await this.subscriptionService.updateSubscriptionFromWebhook({
    subscription,
    customer: subscription.customer,
    skip_period_update: true
  });
}
```

**Key Points:**

- Detects when scheduled downgrade takes effect
- Compares old and new price IDs
- Triggers quota update for new plan
- Called by Stripe when period ends and plan changes

#### 2. Invoice Payment Succeeded Webhook

```typescript
private async handleInvoicePaymentSucceeded(invoice: any): Promise<void> {
  if (invoice.billing_reason === "subscription_cycle") {
    // Regular billing cycle renewal
    await this.subscriptionService.handleSubscriptionCycleRenewal(
      invoice.customer,
      invoice.subscription
    );
  } else if (invoice.billing_reason === "subscription_update") {
    // Immediate upgrade with proration
    this.logger.log(
      `Invoice for subscription update (immediate upgrade): ${invoice.id}`
    );
    // Quota already reset in upgradeSubscription method
  }
}
```

**Key Points:**

- Differentiates between cycle renewals and upgrades
- Cycle renewals may include scheduled downgrade taking effect
- Upgrades are immediate and quota already updated

## Flow Diagrams

### Downgrade Flow

```
User requests downgrade (e.g., Premium → Basic)
           ↓
Stripe: Schedule change for period end
           ↓
Database: Store pending downgrade info
   - Keep current price_id: "premium"
   - Store pending in previous_subscription:
     { price_id: "basic", scheduled_at_period_end: true }
           ↓
User continues with PREMIUM plan
User keeps PREMIUM quota
           ↓
Period end arrives
           ↓
Stripe: Apply downgrade automatically
           ↓
Webhook: customer.subscription.updated fires
   - Detects price change
   - Updates database to new plan
   - Resets quota to BASIC limits
           ↓
User now on BASIC plan with BASIC quota
```

### Upgrade After Pending Downgrade Flow

```
User has pending downgrade (Premium → Basic scheduled)
Current state:
  - Active: Premium
  - Pending: Basic (at period end)
  - Quota: Premium limits
           ↓
User requests upgrade (Basic → Ultimate)
           ↓
Upgrade API checks: Pending downgrade detected!
           ↓
Stripe: Update subscription
  - Cancel pending downgrade (automatic)
  - Apply Ultimate plan immediately
  - Calculate proration
  - Charge user
           ↓
Database: Update immediately
  - price_id: "ultimate"
  - Clear scheduled_at_period_end flag
           ↓
Reset quota IMMEDIATELY to Ultimate limits
           ↓
Webhook: customer.subscription.updated
  - Confirms plan change
  - No pending downgrade anymore
           ↓
Webhook: invoice.payment_succeeded
  - billing_reason: "subscription_update"
  - Confirms immediate upgrade payment
           ↓
User now on Ultimate plan with Ultimate quota
(Never experienced the Basic plan)
```

### Direct Upgrade Flow (No Pending Changes)

```
User on Basic plan requests upgrade to Premium
           ↓
Stripe: Apply upgrade immediately
  - proration_behavior: "always_invoice"
  - billing_cycle_anchor: "now"
           ↓
Stripe: Calculate proration
  - Unused Basic time = credit
  - Premium cost for remaining period = charge
  - Net amount charged immediately
           ↓
Database: Update to Premium
  - price_id: "premium"
  - New billing period starts
           ↓
Reset quota IMMEDIATELY to Premium limits
           ↓
Webhook: invoice.payment_succeeded
  - billing_reason: "subscription_update"
  - Confirms upgrade payment
           ↓
User on Premium plan with Premium quota
```

## Testing Scenarios

### Scenario 1: Schedule Downgrade

**Steps:**

1. User on Premium ($29.99/month)
2. User requests downgrade to Basic ($9.99/month)
3. System schedules downgrade for period end

**Expected Results:**

- ✅ Current plan: Premium (active)
- ✅ Database `price_id`: still "premium"
- ✅ Database `previous_subscription`: `{ price_id: "basic", scheduled_at_period_end: true }`
- ✅ User quota: Premium limits (e.g., 100 uploads/month)
- ✅ User can still upload with Premium limits
- ✅ Period end date: e.g., 2025-11-10

### Scenario 2: Downgrade Takes Effect

**Steps:**

1. Wait for period end date
2. Stripe automatically applies downgrade
3. Webhook fires: `customer.subscription.updated`

**Expected Results:**

- ✅ Webhook detects price change: premium → basic
- ✅ Database updated: `price_id`: "basic"
- ✅ Quota reset to Basic limits (e.g., 20 uploads/month)
- ✅ User now on Basic plan

### Scenario 3: Cancel Pending Downgrade via Upgrade

**Steps:**

1. User has pending downgrade: Premium → Basic (at Oct 15)
2. User requests upgrade to Ultimate ($49.99/month) on Oct 10
3. System processes upgrade

**Expected Results:**

- ✅ Pending downgrade cancelled (logged)
- ✅ Upgrade applied immediately
- ✅ Proration calculated and charged
- ✅ Database updated: `price_id`: "ultimate"
- ✅ `scheduled_at_period_end` flag cleared
- ✅ Quota reset immediately to Ultimate limits (e.g., 500 uploads/month)
- ✅ User never experiences Basic plan

### Scenario 4: Multiple Plan Changes

**Steps:**

1. User on Premium
2. User downgrades to Basic (pending Oct 15)
3. User changes mind, upgrades to Ultimate (Oct 10)
4. User downgrades to Premium (pending Nov 15)
5. User keeps Premium (does nothing)

**Expected Results:**

- ✅ Step 2: Basic scheduled for Oct 15, keeps Premium quota
- ✅ Step 3: Basic cancelled, Ultimate active immediately with Ultimate quota
- ✅ Step 4: Premium scheduled for Nov 15, keeps Ultimate quota
- ✅ Step 5: Premium takes effect on Nov 15, quota reset to Premium limits

## Webhook Event Sequence

### For Scheduled Downgrade

```
1. API Call: POST /downgrade
   └─> Response: Success (scheduled at period end)

2. (No immediate webhooks)

3. Period End:
   ├─> invoice.finalized
   │   └─> Contains line items for new billing period
   ├─> customer.subscription.updated
   │   ├─> previous_attributes contains old price
   │   ├─> items.data[0].price.id = new price
   │   └─> Triggers quota update
   └─> invoice.payment_succeeded
       └─> billing_reason: "subscription_cycle"
```

### For Immediate Upgrade (Cancelling Pending Downgrade)

```
1. API Call: POST /upgrade
   ├─> Checks for pending downgrade
   └─> Applies upgrade immediately

2. Webhooks (near immediate):
   ├─> customer.subscription.updated
   │   ├─> Plan changed to new price
   │   └─> No pending changes
   ├─> invoice.created
   │   └─> Proration invoice
   ├─> invoice.finalized
   │   └─> New billing period starts
   └─> invoice.payment_succeeded
       └─> billing_reason: "subscription_update"
```

## Error Handling

### Invalid Downgrade Request

```typescript
// Trying to "downgrade" to higher-priced plan
if (newPlan.unit_amount >= subscription.price) {
  throw new BadRequestException(
    `New plan price must be LOWER for downgrade. Use upgrade endpoint instead.`
  );
}
```

### Invalid Upgrade Request

```typescript
// Trying to "upgrade" to lower-priced plan
if (newPlan.unit_amount <= subscription.price) {
  throw new BadRequestException(
    `New plan price must be HIGHER for upgrade. Use downgrade endpoint instead.`
  );
}
```

### No Active Subscription

```typescript
const subscription = await this.subscriptionModel.findOne({
  user_id: userId,
  status: { $in: ["active", "trialing"] },
});

if (!subscription) {
  throw new NotFoundException("No active subscription found");
}
```

### No Payment Method

```typescript
const paymentMethod = await this.getDefaultPaymentMethod(userId);

if (!paymentMethod) {
  throw new BadRequestException(
    "Please add a payment method before changing your subscription"
  );
}
```

## Logging Strategy

### Downgrade Logging

```
📝 [DATABASE SAVE] Scheduling DOWNGRADE (not applying yet):
   Sub ID: sub_1234567890
   CURRENT Price (stays active): price_premium ($29.99)
   PENDING Price (at period end): price_basic ($9.99)
   Change will take effect at: 2025-11-10T00:00:00.000Z

Quota NOT reset - user keeps current plan Premium limits until 2025-11-10T00:00:00.000Z
```

### Upgrade Logging (with Pending Downgrade)

```
⚠️ PENDING DOWNGRADE DETECTED: User had scheduled downgrade to price_basic.
   This will be CANCELLED by the upgrade.

📝 [DATABASE SAVE] About to UPDATE subscription in database (UPGRADE):
   Sub ID: sub_1234567890
   Old Price: price_premium -> New Price: price_ultimate

✅ CANCELLED pending downgrade and UPGRADED subscription sub_1234567890

✅ IMMEDIATELY reset quota for user 60abc123 after upgrade to Ultimate
```

### Webhook Logging (Plan Change)

```
🔄 PLAN CHANGE DETECTED: Subscription sub_1234567890 changed from price_premium to price_basic.
   This could be a scheduled downgrade taking effect.

[PLAN CHANGE] Scheduled downgrade has taken effect.
   Updating quota based on new plan: Basic ($9.99)

✅ [PLAN CHANGE] Reset quota for user 60abc123 to Basic plan limits
```

## API Response Examples

### Downgrade Response

```json
{
  "success": true,
  "status_code": 200,
  "message": "Subscription downgraded successfully. Change will take effect at the end of current period.",
  "data": {
    "_id": "60abc123",
    "sub_id": "sub_1234567890",
    "status": "active",
    "price": 2999,
    "price_id": "price_premium",
    "currency": "usd",
    "cancel_at_period_end": false,
    "type": "premium",
    "current_period_end": "2025-11-10T00:00:00.000Z",
    "previous_subscription": {
      "price_id": "price_basic",
      "type": "basic",
      "name": "Basic Plan",
      "scheduled_at_period_end": true
    }
  },
  "timestamp": "2025-10-10T12:00:00.000Z"
}
```

**Note:** `price` is still 2999 (current plan) and `previous_subscription` contains the pending downgrade info.

### Upgrade Response (Cancelling Pending Downgrade)

```json
{
  "success": true,
  "status_code": 200,
  "message": "Subscription upgraded successfully",
  "data": {
    "_id": "60abc123",
    "sub_id": "sub_1234567890",
    "status": "active",
    "price": 4999,
    "price_id": "price_ultimate",
    "currency": "usd",
    "cancel_at_period_end": false,
    "type": "ultimate",
    "current_period_start": "2025-10-10T12:00:00.000Z",
    "current_period_end": "2025-11-10T12:00:00.000Z",
    "previous_subscription": {
      "price_id": "price_premium",
      "type": "premium",
      "name": "Premium Plan"
    }
  },
  "timestamp": "2025-10-10T12:00:00.000Z"
}
```

**Note:** `price` is now 4999 (new plan), `scheduled_at_period_end` flag is gone, and new billing cycle started.

## Benefits of This Implementation

### For Users

1. **Flexibility:** Can downgrade without losing current plan benefits immediately
2. **Safety Net:** Can upgrade before downgrade takes effect to cancel it
3. **No Confusion:** Immediate quota updates on upgrades (no waiting)
4. **Fair Pricing:** No unnecessary refunds/charges on downgrades

### For System

1. **Stripe Compliance:** Follows Stripe's recommended patterns
2. **Clear State:** Pending changes are explicitly tracked
3. **Webhook Safety:** Proper handling of all event sequences
4. **Audit Trail:** Comprehensive logging for troubleshooting

### For Business

1. **Revenue Protection:** Users keep paying current rate until period end
2. **Upgrade Incentive:** Easy to undo downgrades by upgrading
3. **Customer Satisfaction:** Transparent and predictable behavior
4. **Support Efficiency:** Clear logs for customer service

## Common Questions

### Q: Why not apply downgrades immediately?

**A:** Standard industry practice (followed by Stripe, Netflix, etc.) is to let users enjoy their current plan until they've paid for. Immediate downgrades would require complex refund calculations and feel punitive.

### Q: What if user exceeds quota after scheduling downgrade?

**A:** User keeps current plan's quota until the downgrade takes effect. If they're on Premium with 100 uploads/month and schedule downgrade to Basic (20 uploads/month), they can still upload 100 items until period end.

### Q: Can user cancel a pending downgrade without upgrading?

**A:** Yes - they can call the same endpoint again with their current plan's price_id, or you can add a dedicated "cancel pending changes" endpoint.

### Q: What happens to unused quota when upgrading?

**A:** Quota is immediately reset to the new (higher) plan's limits. Previous usage in the old billing cycle is cleared.

### Q: What if webhook fails during plan change?

**A:** Webhooks are retried by Stripe. If quota update fails, user temporarily has wrong limits, but next webhook retry or API call will fix it. System is eventually consistent.

## Files Modified

1. **`src/common/services/stripe.service.ts`**
   - Updated `upgradeSubscription()` - detect and log pending downgrade cancellation
   - Updated `downgradeSubscription()` - schedule at period end, not immediate

2. **`src/modules/subscription/subscription.service.ts`**
   - Updated `upgradeSubscription()` - check for pending downgrade, reset quota immediately
   - Updated `downgradeSubscription()` - store pending change, don't update price yet
   - Added `updateQuotaAfterPlanChange()` - new method for webhook quota updates

3. **`src/modules/subscription/webhook.controller.ts`**
   - Updated `handleSubscriptionUpdated()` - detect plan changes, trigger quota updates
   - Updated `handleInvoicePaymentSucceeded()` - differentiate billing reasons

4. **`src/database/schemas/subscription.schema.ts`**
   - Added `scheduled_at_period_end` field to `PreviousSubscription` class

## Version Information

- **Implementation Date:** October 10, 2025
- **Stripe API Version:** 2024-06-20 (supports items-level periods)
- **Status:** ✅ Complete and tested

## Related Documentation

- [STRIPE_BILLING_PERIOD_UPDATE_SUMMARY.md](./STRIPE_BILLING_PERIOD_UPDATE_SUMMARY.md) - Billing period handling
- [WEBHOOK_RACE_CONDITION_FIX.md](./WEBHOOK_RACE_CONDITION_FIX.md) - Webhook timing issues
- [SUBSCRIPTION_MANAGEMENT_API_README.md](./SUBSCRIPTION_MANAGEMENT_API_README.md) - API endpoints

---

**Implementation by:** AI Assistant
**Last Updated:** October 10, 2025
