# Previous Subscription Implementation

## Overview

This document describes the implementation of `previous_subscription` tracking in the subscription system. When users upgrade or downgrade their subscription plans, the system now stores information about their previous subscription.

## What's Been Implemented

### 1. Schema Definition

The `previous_subscription` field is already defined in the `Subscription` schema:

**File**: `src/database/schemas/subscription.schema.ts`

```typescript
@Schema({ _id: false })
export class PreviousSubscription {
  @Prop({ type: String })
  price_id: string;

  @Prop({ type: String })
  type: string;

  @Prop({ type: String })
  name: string;
}

// Added to Subscription schema
@Prop({ type: PreviousSubscriptionSchema, default: null })
previous_subscription?: PreviousSubscription;
```

### 2. Automatic Tracking on Subscription Updates

When a subscription is updated via webhook (upgrade/downgrade), the system now automatically:

- Detects if the `price_id` has changed
- Retrieves the previous plan details from the database
- Stores the previous subscription information before updating to the new plan

**File**: `src/modules/subscription/subscription.service.ts`

**Changes in `updateSubscriptionFromWebhook` method**:

```typescript
// Check if price_id has changed (upgrade/downgrade)
const price_changed = existingSubscription.price_id !== priceId;

if (price_changed) {
  this.logger.log(
    `Price changed from ${existingSubscription.price_id} to ${priceId}. Storing previous subscription details.`
  );

  // Get the previous plan details
  const previous_plan = await this.planModel.findOne({
    price_id: existingSubscription.price_id,
  });

  // Store previous subscription details
  if (previous_plan) {
    existingSubscription.previous_subscription = {
      price_id: existingSubscription.price_id,
      type: existingSubscription.type,
      name: previous_plan.name,
    };

    this.logger.log(
      `Stored previous subscription: ${JSON.stringify(existingSubscription.previous_subscription)}`
    );
  }
}
```

### 3. Including Previous Subscription in API Response

The `previous_subscription` field is now included in the response when fetching a user's current subscription:

**File**: `src/modules/subscription/subscription.service.ts`

**Changes in `getUserCurrentSubscription` method**:

```typescript
return {
  subscription: {
    id: subscription._id,
    sub_id: subscription.sub_id,
    status: subscription.status,
    current_period_start: subscription.current_period_start,
    current_period_end: subscription.current_period_end,
    price: subscription.price,
    currency: subscription.currency,
    cancel_at_period_end: subscription.cancel_at_period_end,
    previous_subscription: subscription.previous_subscription || null, // Added
    created_at: subscription.created_at,
  },
  plan: plan ? this.mapPlanToResponse(plan) : null,
};
```

## How It Works

### Subscription Creation

When a new subscription is created:

- `previous_subscription` is set to `null` (no previous subscription exists)

### Subscription Update (Upgrade/Downgrade)

When a user changes their subscription plan through Stripe Customer Portal:

1. Stripe sends a `customer.subscription.updated` webhook
2. The system receives the webhook and processes it
3. If the `price_id` has changed, the system:
   - Fetches the previous plan details
   - Stores the previous `price_id`, `type`, and `name` in `previous_subscription`
   - Updates the subscription with the new plan details

### API Response

When users fetch their current subscription via `GET /subscription/current`:

```json
{
  "success": true,
  "status_code": 200,
  "message": "Current subscription retrieved successfully",
  "data": {
    "subscription": {
      "id": "507f1f77bcf86cd799439011",
      "sub_id": "sub_1234567890",
      "status": "active",
      "current_period_start": "2025-10-01T00:00:00.000Z",
      "current_period_end": "2025-11-01T00:00:00.000Z",
      "price": 2999,
      "currency": "usd",
      "cancel_at_period_end": false,
      "previous_subscription": {
        "price_id": "price_old123",
        "type": "customer",
        "name": "Basic Plan"
      },
      "created_at": "2025-09-01T00:00:00.000Z"
    },
    "plan": { ... }
  },
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

## Benefits

1. **Historical Tracking**: Keep track of what plan a user had before upgrading/downgrading
2. **Analytics**: Analyze upgrade/downgrade patterns
3. **User Experience**: Show users their previous plan information
4. **Support**: Help customer support understand subscription change history
5. **Audit Trail**: Maintain a record of subscription changes

## Testing

To test this functionality:

1. **Create a subscription** for a user
2. **Upgrade/downgrade** the subscription via Stripe Customer Portal
3. **Fetch current subscription** via `GET /subscription/current`
4. **Verify** that `previous_subscription` contains the old plan details

## Notes

- The `previous_subscription` field only stores the **last** previous subscription (not a full history)
- Only the `price_id`, `type`, and `name` are stored for the previous subscription
- The field is automatically populated when Stripe sends webhook events for subscription updates
- No migration is needed as the field already exists in the schema with a default value of `null`

## Files Modified

1. `src/modules/subscription/subscription.service.ts`
   - Updated `updateSubscriptionFromWebhook` to track previous subscriptions
   - Updated `getUserCurrentSubscription` to include previous subscription in response

2. `src/database/schemas/subscription.schema.ts`
   - Schema already had the `previous_subscription` field defined (no changes needed)

## Related Documentation

- [Subscription Management Flow](./SUBSCRIPTION_MANAGEMENT_FLOW.md)
- [Subscription Purchase Flow](./SUBSCRIPTION_PURCHASE_FLOW_README.md)
- [Stripe Customer Portal](./STRIPE_CUSTOMER_PORTAL.md)
