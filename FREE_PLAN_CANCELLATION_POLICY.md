# Free Plan Cancellation Policy

## Overview

Users **cannot cancel** their subscription if they are currently on a free plan. Free plans are the base tier and serve as the default subscription level for all users.

## Business Logic

### Why Free Plans Cannot Be Canceled

1. **Base Tier**: Free plans are the lowest tier in the subscription hierarchy
2. **Always Active**: All users must have an active subscription to use the platform
3. **No Downgrade**: There is no lower tier to downgrade to
4. **Already Free**: Since free plans cost $0, there's no financial benefit to canceling

### What Happens When Users Try to Cancel a Free Plan

When a user attempts to cancel a free plan subscription, the API will return:

**Status Code**: `400 Bad Request`

**Response**:

```json
{
  "success": false,
  "status_code": 400,
  "message": "Cannot cancel free plan subscription. Free plans are the base tier and cannot be canceled.",
  "timestamp": "2025-10-09T12:00:00.000Z"
}
```

## User Flow Examples

### ✅ Valid Cancellation Flow

1. User is on **Premium Plan** ($29.99/month)
2. User clicks "Cancel Subscription"
3. ✅ **Success**: Subscription set to cancel at period end
4. At period end: User automatically moved to **Free Plan**
5. User continues with Free Plan access

### ❌ Invalid Cancellation Attempt

1. User is on **Free Plan** ($0/month)
2. User clicks "Cancel Subscription"
3. ❌ **Error**: "Cannot cancel free plan subscription"
4. User remains on Free Plan (unchanged)

## API Endpoint Behavior

### POST `/api/subscription/cancel`

**Request**:

```bash
curl -X POST https://api.example.com/api/subscription/cancel \
  -H "Authorization: Bearer <token>"
```

**Response Cases**:

#### Case 1: Paid Subscription (Success)

```json
{
  "success": true,
  "status_code": 200,
  "message": "Subscription cancelled successfully",
  "data": {
    "message": "Subscription will be cancelled at the end of the current period",
    "current_period_end": "2025-11-08T12:00:00.000Z",
    "cancel_at_period_end": true
  }
}
```

#### Case 2: Free Plan (Error)

```json
{
  "success": false,
  "status_code": 400,
  "message": "Cannot cancel free plan subscription. Free plans are the base tier and cannot be canceled."
}
```

#### Case 3: No Active Subscription (Error)

```json
{
  "success": false,
  "status_code": 404,
  "message": "No active subscription found"
}
```

## Frontend Implementation Guide

### Detecting Free Plans

Before showing the "Cancel Subscription" button, check if the user is on a free plan:

```typescript
interface Subscription {
  price: number;
  status: string;
  // ... other fields
}

function canCancelSubscription(subscription: Subscription): boolean {
  // Cannot cancel if subscription is free (price = 0)
  if (subscription.price === 0) {
    return false;
  }

  // Cannot cancel if not active
  if (!["active", "trialing"].includes(subscription.status)) {
    return false;
  }

  return true;
}
```

### UI Recommendations

#### Option 1: Hide Cancel Button for Free Plans

```jsx
{
  subscription.price > 0 && (
    <button onClick={handleCancel}>Cancel Subscription</button>
  );
}
```

#### Option 2: Show Disabled Button with Tooltip

```jsx
<Tooltip
  content={
    subscription.price === 0
      ? "Free plans cannot be canceled"
      : "Cancel your subscription"
  }
>
  <button onClick={handleCancel} disabled={subscription.price === 0}>
    Cancel Subscription
  </button>
</Tooltip>
```

#### Option 3: Show Informational Message

```jsx
{
  subscription.price === 0 ? (
    <div className="info-message">
      You're on the Free Plan. No cancellation needed!
    </div>
  ) : (
    <button onClick={handleCancel}>Cancel Subscription</button>
  );
}
```

## Backend Implementation

### Validation Location

The validation is implemented in:

- **File**: `src/modules/subscription/subscription.service.ts`
- **Method**: `cancelSubscription(userId: string)`

### Code Logic

```typescript
async cancelSubscription(userId: string): Promise<any> {
  // Get user's active subscription
  const subscription = await this.subscriptionModel.findOne({
    user_id: userId,
    status: { $in: ["active", "trialing"] },
  });

  if (!subscription) {
    throw new NotFoundException("No active subscription found");
  }

  // ✅ Check if the subscription is a free plan (price = 0)
  if (subscription.price === 0) {
    throw new BadRequestException(
      "Cannot cancel free plan subscription. Free plans are the base tier and cannot be canceled."
    );
  }

  // Continue with cancellation...
}
```

## Testing

### Test Case 1: Cancel Free Plan (Should Fail)

```bash
# Setup: User has free plan subscription
# Action: Attempt to cancel
POST /api/subscription/cancel

# Expected Result:
# Status: 400 Bad Request
# Error: "Cannot cancel free plan subscription..."
```

### Test Case 2: Cancel Paid Plan (Should Succeed)

```bash
# Setup: User has premium plan subscription ($29.99)
# Action: Attempt to cancel
POST /api/subscription/cancel

# Expected Result:
# Status: 200 OK
# Message: "Subscription will be cancelled at the end of the current period"
```

### Test Case 3: No Active Subscription (Should Fail)

```bash
# Setup: User has no active subscription
# Action: Attempt to cancel
POST /api/subscription/cancel

# Expected Result:
# Status: 404 Not Found
# Error: "No active subscription found"
```

## Database Considerations

### Identifying Free Plans

Free plans are identified by:

- `subscription.price = 0` (in subscriptions collection)
- `plan.unit_amount = 0` (in plans collection)

### Query Examples

**Find all free plan subscriptions**:

```javascript
db.subscriptions.find({
  price: 0,
  status: { $in: ["active", "trialing"] },
});
```

**Find all free plans**:

```javascript
db.plans.find({
  unit_amount: 0,
  status: "active",
});
```

## Related Documentation

- **Subscription Flow**: See `SUBSCRIPTION_PURCHASE_FLOW_README.md`
- **Stripe Webhooks**: See `STRIPE_TEST_CLOCK_GUIDE.md`
- **Quota Reset**: See `SUBSCRIPTION_QUOTA_RESET_FLOW.md`

## Summary

| Action         | Free Plan               | Paid Plan                                  |
| -------------- | ----------------------- | ------------------------------------------ |
| **Cancel**     | ❌ Not Allowed          | ✅ Allowed                                 |
| **Upgrade**    | ✅ Allowed              | ✅ Allowed                                 |
| **Downgrade**  | ❌ N/A (already lowest) | ✅ Allowed                                 |
| **Reactivate** | ❌ N/A (always active)  | ✅ Allowed (if scheduled for cancellation) |

## FAQs

### Q: What if a user wants to delete their account?

**A**: Account deletion is a separate process from subscription cancellation. Users can delete their account regardless of their subscription tier.

### Q: Can users upgrade from a free plan?

**A**: Yes, users can upgrade from free plans to any paid plan at any time.

### Q: What happens if a paid subscription is canceled?

**A**: At the end of the billing period, the user is automatically moved to the appropriate free plan (customer or vendor).

### Q: Can admins cancel free plan subscriptions?

**A**: The validation applies to all users including admins. If there's a business need for admins to cancel free plans, this would require a separate admin-only endpoint with appropriate justification.
