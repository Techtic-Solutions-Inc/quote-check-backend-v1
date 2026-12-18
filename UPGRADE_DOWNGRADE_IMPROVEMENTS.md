# Upgrade/Downgrade Improvements - Payment Method Validation & Immediate Invoicing

## Summary

Enhanced the subscription upgrade and downgrade functionality to:

1. **Validate payment method** before allowing plan changes
2. **Use `always_invoice` proration** for immediate invoice creation and charging
3. **Eliminate pending invoices** by charging customers immediately

## Changes Made

### 1. Payment Method Validation

Both upgrade and downgrade endpoints now check if the user has a default payment method set up before allowing the plan change.

#### Subscription Service (`subscription.service.ts`)

**Upgrade Method:**

```typescript
// Check if user has a payment method
const defaultPaymentMethod = await this.getDefaultPaymentMethod(userId);
if (!defaultPaymentMethod) {
  this.logger.warn(`User ${userId} does not have a payment method set up`);
  throw new BadRequestException(
    "Please add a payment method before upgrading your subscription"
  );
}
```

**Downgrade Method:**

```typescript
// Check if user has a payment method
const defaultPaymentMethod = await this.getDefaultPaymentMethod(userId);
if (!defaultPaymentMethod) {
  this.logger.warn(`User ${userId} does not have a payment method set up`);
  throw new BadRequestException(
    "Please add a payment method before downgrading your subscription"
  );
}
```

### 2. Immediate Invoice Creation & Charging

Changed from `create_prorations` (which creates pending invoice items) to `always_invoice` (which creates and charges invoice immediately).

#### Stripe Service (`stripe.service.ts`)

**Upgrade Method:**

```typescript
// Upgrade subscription with always_invoice to create and charge invoice immediately
const subscription = await this.stripe.subscriptions.update(subscriptionId, {
  items: [
    {
      id: subscriptionItemId,
      price: newPriceId,
    },
  ],
  proration_behavior: "always_invoice", // Create invoice and charge immediately
  billing_cycle_anchor: "now", // Start new billing cycle immediately
});
```

**Downgrade Method:**

```typescript
// Downgrade with always_invoice to create invoice and charge immediately
const subscription = await this.stripe.subscriptions.update(subscriptionId, {
  items: [
    {
      id: subscriptionItemId,
      price: newPriceId,
    },
  ],
  proration_behavior: "always_invoice", // Create invoice and charge immediately
  billing_cycle_anchor: "now", // Start new billing cycle immediately
});
```

## Benefits

### ✅ Payment Method Validation

- **Before**: Users could attempt to upgrade/downgrade without a payment method, causing errors
- **After**: Clear error message prompts users to add payment method first

### ✅ Immediate Charging

- **Before**: `create_prorations` created pending invoice items that could accumulate
- **After**: `always_invoice` creates invoice immediately and charges the card

### ✅ Clean Billing Cycle

- **Before**: Proration charges could be delayed until next billing cycle
- **After**: New billing cycle starts immediately with the new plan

### ✅ No Pending Invoices

- **Before**: Pending invoice items could remain in Stripe
- **After**: Invoice is created and finalized immediately, no pending items

### ✅ Better User Experience

- Clear error messages when payment method is missing
- Immediate confirmation of plan change
- Transparent charging (invoice created right away)

## API Error Responses

### Upgrade/Downgrade Without Payment Method

**Request:**

```http
POST /subscriptions/upgrade
{
  "new_price_id": "price_xxxxx"
}
```

**Response (400 Bad Request):**

```json
{
  "success": false,
  "status_code": 400,
  "message": "Please add a payment method before upgrading your subscription",
  "timestamp": "2025-10-10T07:30:00.000Z"
}
```

## Flow Diagrams

### Upgrade Flow (New)

```
1. User requests upgrade
   ↓
2. Check if default payment method exists
   ↓ (Yes)
3. Validate new plan (must be higher price)
   ↓
4. Update subscription on Stripe
   - proration_behavior: "always_invoice"
   - billing_cycle_anchor: "now"
   ↓
5. Stripe creates invoice immediately
   ↓
6. Stripe charges the card automatically
   ↓
7. Update subscription in database
   ↓
8. Reset user quota (if applicable)
   ↓
9. Return success response
```

### If No Payment Method:

```
1. User requests upgrade/downgrade
   ↓
2. Check if default payment method exists
   ↓ (No)
3. Return 400 error with message:
   "Please add a payment method before upgrading your subscription"
```

## Stripe Proration Behaviors Comparison

| Behavior            | Description                               | When Invoice Created | Use Case                             |
| ------------------- | ----------------------------------------- | -------------------- | ------------------------------------ |
| `create_prorations` | Creates pending invoice items             | Next billing cycle   | Old approach (causes pending items)  |
| `always_invoice`    | Creates and finalizes invoice immediately | Immediately          | **New approach** (clean & immediate) |
| `none`              | No proration                              | N/A                  | Not suitable for mid-cycle changes   |

## Testing

### Test Upgrade Without Payment Method

```bash
# 1. Login as user without payment method
# 2. Attempt to upgrade
POST /subscriptions/upgrade
{
  "new_price_id": "price_higher_plan"
}

# Expected: 400 error with message to add payment method
```

### Test Upgrade With Payment Method

```bash
# 1. Login as user with payment method
# 2. Upgrade subscription
POST /subscriptions/upgrade
{
  "new_price_id": "price_higher_plan"
}

# Expected:
# - 200 success response
# - Immediate invoice created in Stripe
# - Card charged immediately
# - No pending invoice items
# - Subscription shows new plan active
```

### Test Downgrade

```bash
# 1. Login as user with payment method
# 2. Downgrade subscription
POST /subscriptions/downgrade
{
  "new_price_id": "price_lower_plan"
}

# Expected:
# - 200 success response
# - Credit issued for unused time on old plan
# - Immediate invoice created with prorated amount
# - Card charged for new plan (minus credit)
# - New billing cycle starts immediately
```

## Stripe Dashboard Verification

After upgrade/downgrade:

1. Check **Invoices** - should see a new finalized invoice
2. Check **Subscriptions** - should show new plan active immediately
3. Check **Customer** - no pending invoice items
4. Check **Payment Intents** - should show successful charge

## Log Output Examples

### Successful Upgrade

```
[SubscriptionService] Attempting to upgrade subscription for user: 68e8afd0... to price: price_xxxxx
[SubscriptionService] User 68e8afd0... has default payment method: pm_xxxxx
[SubscriptionService] Found subscription: sub_xxxxx, current price: 0
[SubscriptionService] Found new plan: Basic Plan, price: 1200
[StripeService] Upgraded Stripe subscription: sub_xxxxx to price: price_xxxxx with immediate invoice
[SubscriptionService] Successfully upgraded subscription sub_xxxxx from price_old to price_new (charged immediately)
```

### Upgrade Without Payment Method

```
[SubscriptionService] Attempting to upgrade subscription for user: 68e8afd0... to price: price_xxxxx
[SubscriptionService] User 68e8afd0... does not have a payment method set up
[SubscriptionService] Error upgrading subscription: Please add a payment method before upgrading your subscription
```

## Migration Notes

### For Existing Subscriptions

- Existing subscriptions are not affected
- Only applies to new upgrade/downgrade requests
- Users need to have payment method added before changing plans

### For Free Plan Users

- Free plan users must add a payment method before upgrading to paid plans
- This ensures smooth transition and prevents failed payments

## Related Files Modified

1. **`src/modules/subscription/subscription.service.ts`**
   - Added payment method validation in `upgradeSubscription()`
   - Added payment method validation in `downgradeSubscription()`
   - Updated log messages for clarity

2. **`src/common/services/stripe.service.ts`**
   - Changed `proration_behavior` from `create_prorations` to `always_invoice` in upgrade
   - Changed `proration_behavior` from `none` to `always_invoice` in downgrade
   - Added `billing_cycle_anchor: "now"` for immediate cycle reset
   - Updated log messages to reflect immediate invoicing

## User-Facing Impact

### Before

- Users could attempt plan changes without payment method
- Charges might be delayed or pending
- Billing cycles might not align with plan changes

### After

- Clear error if payment method is missing
- Immediate charging and invoice creation
- Clean billing cycle alignment
- Transparent pricing (invoice available immediately)

## Developer Notes

### Key Methods Used

- `getDefaultPaymentMethod(userId)` - Checks if user has a default payment method
- `stripe.subscriptions.update()` - Updates subscription with new proration behavior

### Error Handling

- Throws `BadRequestException` if no payment method found
- Preserves existing error handling for other cases
- Provides user-friendly error messages

## Success Criteria

✅ Users cannot upgrade/downgrade without payment method  
✅ Invoices are created immediately on plan change  
✅ Cards are charged automatically without delays  
✅ No pending invoice items remain in Stripe  
✅ Billing cycle starts immediately with new plan  
✅ Clear error messages guide users to add payment methods
