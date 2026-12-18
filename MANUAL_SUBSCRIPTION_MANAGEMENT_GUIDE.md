# Manual Subscription Management Implementation Guide

**Date:** October 8, 2025  
**Version:** 2.0  
**Status:** ✅ Complete

## Overview

This document outlines the implementation of manual subscription management, replacing the previous Stripe Customer Portal and Checkout Session flows with direct Stripe API integration for upgrade, downgrade, cancel, and reactivation operations.

---

## What Was Changed

### 🗑️ Removed Components

#### 1. **Customer Portal Flow**

- **Removed from:** `subscription.controller.ts`, `subscription.service.ts`, `stripe.service.ts`
- **Endpoints removed:**
  - `POST /subscription/customer-portal` - Customer portal session creation
- **Methods removed:**
  - `StripeService.createCustomerPortalSession()`
  - `SubscriptionService.createCustomerPortalSession()`

#### 2. **Checkout Session Flow**

- **Removed from:** `subscription.controller.ts`, `subscription.service.ts`, `stripe.service.ts`
- **Endpoints removed:**
  - `POST /subscription/checkout/:priceId` - Checkout session creation
- **Methods removed:**
  - `StripeService.createCheckoutSession()`
  - `StripeService.retrieveCheckoutSession()`
  - `SubscriptionService.createCheckoutSession()`
- **DTOs removed:**
  - `dto/checkout-session.dto.ts` (deleted)

### ✅ Added Components

#### 1. **New DTOs** (`dto/manage-subscription.dto.ts`)

```typescript
export class UpgradeSubscriptionDto {
  price_id: string;
}

export class DowngradeSubscriptionDto {
  price_id: string;
}

export enum CancellationType {
  IMMEDIATE = "immediate",
  AT_PERIOD_END = "at_period_end",
}

export class CancelSubscriptionDto {
  cancellation_type: CancellationType;
  reason?: string;
}

export class SubscriptionResponseDto {
  _id: string;
  sub_id: string;
  status: string;
  current_period_start: string;
  current_period_end: string;
  price: number;
  currency: string;
  cancel_at_period_end: boolean;
  type: string;
  previous_subscription?: {
    price_id: string;
    type: string;
    name: string;
  };
}
```

#### 2. **Stripe Service Methods** (`stripe.service.ts`)

##### **Upgrade Subscription**

```typescript
async upgradeSubscription(
  subscriptionId: string,
  newPriceId: string
): Promise<Stripe.Subscription>
```

- **Behavior:** Upgrades subscription with immediate proration
- **Proration:** `create_prorations` - User is charged immediately for the difference

##### **Downgrade Subscription**

```typescript
async downgradeSubscription(
  subscriptionId: string,
  newPriceId: string
): Promise<Stripe.Subscription>
```

- **Behavior:** Downgrades subscription without proration
- **Proration:** `none` - Change takes effect at end of current period
- **Billing Cycle:** `unchanged` - Maintains current billing cycle

##### **Cancel Subscription At Period End**

```typescript
async cancelSubscriptionAtPeriodEnd(
  subscriptionId: string
): Promise<Stripe.Subscription>
```

- **Behavior:** Sets `cancel_at_period_end: true`
- **Access:** User retains access until current period ends

##### **Cancel Subscription Immediately**

```typescript
async cancelSubscriptionImmediately(
  subscriptionId: string
): Promise<Stripe.Subscription>
```

- **Behavior:** Cancels subscription immediately
- **Access:** User loses access immediately

##### **Reactivate Subscription**

```typescript
async reactivateSubscription(
  subscriptionId: string
): Promise<Stripe.Subscription>
```

- **Behavior:** Sets `cancel_at_period_end: false`
- **Use Case:** Undo a scheduled cancellation

#### 3. **Subscription Service Methods** (`subscription.service.ts`)

##### **Upgrade Subscription**

```typescript
async upgradeSubscription(
  userId: string,
  newPriceId: string
): Promise<any>
```

**Features:**

- ✅ Validates user has active subscription
- ✅ Validates new price is higher than current price
- ✅ Tracks subscription history in `previous_subscription` field
- ✅ Updates database with new plan details
- ✅ Applies immediate proration via Stripe

**Error Handling:**

- `NotFoundException`: No active subscription found
- `BadRequestException`: Invalid price ID or not an upgrade

##### **Downgrade Subscription**

```typescript
async downgradeSubscription(
  userId: string,
  newPriceId: string
): Promise<any>
```

**Features:**

- ✅ Validates user has active subscription
- ✅ Validates new price is lower than current price
- ✅ Tracks subscription history in `previous_subscription` field
- ✅ Updates database with new plan details
- ✅ Change takes effect at period end (no immediate proration)

**Error Handling:**

- `NotFoundException`: No active subscription found
- `BadRequestException`: Invalid price ID or not a downgrade

##### **Cancel Subscription**

```typescript
async cancelSubscription(
  userId: string,
  cancellationType: "immediate" | "at_period_end",
  reason?: string
): Promise<any>
```

**Features:**

- ✅ Supports both immediate and at-period-end cancellation
- ✅ Logs cancellation reason for analytics
- ✅ Updates database status accordingly
- ✅ Returns clear message with period end date

**Error Handling:**

- `NotFoundException`: No active subscription found

##### **Reactivate Subscription**

```typescript
async reactivateSubscription(
  userId: string
): Promise<any>
```

**Features:**

- ✅ Reactivates subscription set to cancel at period end
- ✅ Sets `cancel_at_period_end: false` on Stripe
- ✅ Updates database

**Error Handling:**

- `NotFoundException`: No subscription found with `cancel_at_period_end: true`

#### 4. **Controller Endpoints** (`subscription.controller.ts`)

##### **POST /subscription/upgrade**

```typescript
Body: { price_id: string }
Response: {
  success: true,
  status_code: 200,
  message: "Subscription upgraded successfully",
  data: SubscriptionResponseDto,
  timestamp: string
}
```

**Roles:** `USER`, `VENDOR`  
**Auth:** JWT required

##### **POST /subscription/downgrade**

```typescript
Body: { price_id: string }
Response: {
  success: true,
  status_code: 200,
  message: "Subscription downgraded successfully. Change will take effect at the end of current period.",
  data: SubscriptionResponseDto,
  timestamp: string
}
```

**Roles:** `USER`, `VENDOR`  
**Auth:** JWT required

##### **POST /subscription/cancel**

```typescript
Body: {
  cancellation_type: "immediate" | "at_period_end",
  reason?: string
}
Response: {
  success: true,
  status_code: 200,
  message: "Subscription cancelled successfully",
  data: {
    message: string,
    current_period_end: string,
    cancel_at_period_end: boolean
  },
  timestamp: string
}
```

**Roles:** `USER`, `VENDOR`  
**Auth:** JWT required

##### **POST /subscription/reactivate**

```typescript
Response: {
  success: true,
  status_code: 200,
  message: "Subscription reactivated successfully",
  data: SubscriptionResponseDto,
  timestamp: string
}
```

**Roles:** `USER`, `VENDOR`  
**Auth:** JWT required

---

## Key Features Implemented

### ✅ Subscription History Tracking

The `previous_subscription` field is now properly populated during upgrades and downgrades:

```typescript
previous_subscription: {
  price_id: oldPlan.price_id,
  type: oldPlan.type,
  name: oldPlan.name,
}
```

**Benefits:**

- Track user subscription journey
- Support for customer support queries
- Analytics on upgrade/downgrade patterns

### ✅ Smart Proration Logic

#### **Upgrades:**

- Immediate proration applied
- User charged immediately for difference
- Access to new plan features immediately

#### **Downgrades:**

- No proration
- Change takes effect at period end
- User keeps current plan until period ends
- Prevents revenue loss

### ✅ Flexible Cancellation

#### **At Period End:**

```typescript
cancellation_type: "at_period_end";
```

- User retains access until period end
- Better user experience
- Reduces chargebacks
- Can be reactivated before period end

#### **Immediate:**

```typescript
cancellation_type: "immediate";
```

- Instant cancellation
- Immediate access revocation
- Use for policy violations or user request

### ✅ Cancellation Reason Tracking

```typescript
{
  cancellation_type: "at_period_end",
  reason: "Too expensive"
}
```

- Logged for analytics
- Helps improve product
- Track churn reasons

### ✅ Proper Error Messages

Following user preference for proper error and success messages:

```typescript
// Success messages
"Subscription upgraded successfully";
"Subscription downgraded successfully. Change will take effect at the end of current period.";
"Subscription cancelled successfully";
"Subscription reactivated successfully";

// Error messages
"No active subscription found";
"Invalid price ID";
"New plan price must be higher than current plan for upgrade";
"New plan price must be lower than current plan for downgrade";
```

---

## API Usage Examples

### 1. **Upgrade Subscription**

```bash
POST /subscription/upgrade
Authorization: Bearer <jwt_token>
Content-Type: application/json

{
  "price_id": "price_1234567890"
}
```

**Response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Subscription upgraded successfully",
  "data": {
    "_id": "507f1f77bcf86cd799439011",
    "sub_id": "sub_1234567890",
    "status": "active",
    "price": 2999,
    "currency": "usd",
    "cancel_at_period_end": false,
    "type": "premium",
    "previous_subscription": {
      "price_id": "price_0987654321",
      "type": "basic",
      "name": "Basic Plan"
    }
  },
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

### 2. **Downgrade Subscription**

```bash
POST /subscription/downgrade
Authorization: Bearer <jwt_token>
Content-Type: application/json

{
  "price_id": "price_0987654321"
}
```

**Response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Subscription downgraded successfully. Change will take effect at the end of current period.",
  "data": {
    "_id": "507f1f77bcf86cd799439011",
    "sub_id": "sub_1234567890",
    "status": "active",
    "price": 999,
    "currency": "usd",
    "cancel_at_period_end": false,
    "type": "basic",
    "previous_subscription": {
      "price_id": "price_1234567890",
      "type": "premium",
      "name": "Premium Plan"
    }
  },
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

### 3. **Cancel Subscription (At Period End)**

```bash
POST /subscription/cancel
Authorization: Bearer <jwt_token>
Content-Type: application/json

{
  "cancellation_type": "at_period_end",
  "reason": "Too expensive"
}
```

**Response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Subscription cancelled successfully",
  "data": {
    "message": "Subscription will be cancelled at the end of the current period",
    "current_period_end": "2025-11-08T12:00:00.000Z",
    "cancel_at_period_end": true
  },
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

### 4. **Cancel Subscription (Immediate)**

```bash
POST /subscription/cancel
Authorization: Bearer <jwt_token>
Content-Type: application/json

{
  "cancellation_type": "immediate",
  "reason": "Not using the service"
}
```

**Response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Subscription cancelled successfully",
  "data": {
    "message": "Subscription cancelled immediately",
    "current_period_end": "2025-11-08T12:00:00.000Z",
    "cancel_at_period_end": false
  },
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

### 5. **Reactivate Subscription**

```bash
POST /subscription/reactivate
Authorization: Bearer <jwt_token>
Content-Type: application/json
```

**Response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Subscription reactivated successfully",
  "data": {
    "_id": "507f1f77bcf86cd799439011",
    "sub_id": "sub_1234567890",
    "status": "active",
    "price": 2999,
    "currency": "usd",
    "cancel_at_period_end": false,
    "type": "premium"
  },
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

---

## Webhook Integration

### ✅ Automatic History Tracking

The webhook handler (`webhook.controller.ts`) already integrates with `updateSubscriptionFromWebhook()`, which:

1. **Tracks subscription changes** via `previous_subscription` field
2. **Updates database** with latest Stripe data
3. **Handles all subscription events:**
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_succeeded`
   - `invoice.payment_failed`

### Event Flow Example

```
User upgrades → Frontend calls /subscription/upgrade
                ↓
              Stripe updates subscription
                ↓
              Stripe sends webhook: customer.subscription.updated
                ↓
              Webhook handler calls updateSubscriptionFromWebhook()
                ↓
              Database updated with latest subscription data
```

---

## Migration Guide

### For Existing Code Using Customer Portal

**Before:**

```typescript
// Old customer portal flow
const portalUrl = await this.subscriptionService.createCustomerPortalSession(
  userId,
  returnUrl
);
// Redirect user to portalUrl
```

**After:**

```typescript
// New manual management
// Upgrade
await this.subscriptionService.upgradeSubscription(userId, newPriceId);

// Downgrade
await this.subscriptionService.downgradeSubscription(userId, newPriceId);

// Cancel
await this.subscriptionService.cancelSubscription(
  userId,
  "at_period_end",
  reason
);

// Reactivate
await this.subscriptionService.reactivateSubscription(userId);
```

### For Existing Code Using Checkout Session

**Before:**

```typescript
// Old checkout session flow
const session = await this.subscriptionService.createCheckoutSession(
  userId,
  priceId,
  successUrl,
  cancelUrl
);
// Redirect user to session.session_url
```

**After:**

```typescript
// You'll need to implement your own subscription creation flow
// Or use Stripe's Payment Element for direct subscription creation
// Contact system admin for implementation details
```

**Note:** Checkout session removal means you'll need to implement an alternative subscription creation method. Consider:

1. Using Stripe Payment Element directly in frontend
2. Creating subscriptions via Stripe API after payment method setup
3. Re-implementing a custom checkout flow if needed

---

## Testing Checklist

### Unit Tests

- [ ] Test `upgradeSubscription()` with valid price
- [ ] Test `upgradeSubscription()` with lower price (should fail)
- [ ] Test `downgradeSubscription()` with valid price
- [ ] Test `downgradeSubscription()` with higher price (should fail)
- [ ] Test `cancelSubscription()` with immediate type
- [ ] Test `cancelSubscription()` with at_period_end type
- [ ] Test `reactivateSubscription()` on cancelled subscription
- [ ] Test subscription history tracking

### Integration Tests

- [ ] Upgrade subscription and verify Stripe proration invoice
- [ ] Downgrade subscription and verify change at period end
- [ ] Cancel subscription at period end and verify access retained
- [ ] Cancel subscription immediately and verify access revoked
- [ ] Reactivate cancelled subscription and verify cancellation removed
- [ ] Verify webhook updates database correctly
- [ ] Test with $0 free plans

### Manual Testing

Use Stripe test cards:

- **Successful payment:** `4242 4242 4242 4242`
- **Declined payment:** `4000 0000 0000 0002`

---

## Benefits of Manual Management

### ✅ **Full Control**

- Custom upgrade/downgrade flows
- Custom UI/UX
- Business logic control

### ✅ **Better UX**

- No redirect to external portal
- Seamless in-app experience
- Custom confirmation flows

### ✅ **Analytics**

- Track cancellation reasons
- Monitor upgrade/downgrade patterns
- Build custom reporting

### ✅ **Flexibility**

- Implement custom rules (e.g., "upgrade only once per month")
- Add promotional logic
- Implement grace periods

### ✅ **History Tracking**

- `previous_subscription` field populated
- Full audit trail
- Support team visibility

---

## Security Considerations

### ✅ **Authentication**

- All endpoints protected by JWT
- Role-based access control (`USER`, `VENDOR`)

### ✅ **Validation**

- Price ID validation against active plans
- Subscription ownership verification
- Upgrade/downgrade price validation

### ✅ **Error Handling**

- Proper error messages (following user preference)
- No sensitive data exposure
- Stripe errors caught and logged

---

## Next Steps

### Recommended Enhancements

1. **Add Webhook Logging**

   ```typescript
   // Create webhook log schema for debugging
   interface WebhookLog {
     event_id: string;
     type: string;
     status: "success" | "failed";
     processed_at: Date;
   }
   ```

2. **Add Subscription Analytics**

   ```typescript
   // Track metrics
   - MRR (Monthly Recurring Revenue)
   - Churn rate
   - Upgrade/downgrade rates
   ```

3. **Implement Renewal Reminders**

   ```typescript
   // Send email 3-7 days before renewal
   @Cron('0 0 * * *')
   async sendRenewalReminders() {
     // Implementation
   }
   ```

4. **Add Grace Period**

   ```typescript
   // Allow access for X days after cancellation
   async checkAccess(userId: string): Promise<boolean> {
     // Check if subscription is canceled but within grace period
   }
   ```

5. **Create Subscription Change Endpoint**
   ```typescript
   // Single endpoint for all subscription changes
   POST /subscription/change
   {
     "action": "upgrade" | "downgrade" | "cancel" | "reactivate",
     "price_id"?: string,
     "cancellation_type"?: string,
     "reason"?: string
   }
   ```

---

## Support

### Common Issues

**Issue:** "New plan price must be higher than current plan for upgrade"  
**Solution:** Verify you're calling the correct endpoint. Use `/downgrade` for lower prices.

**Issue:** "No active subscription found"  
**Solution:** Verify user has an active subscription with status `active` or `trialing`.

**Issue:** Proration charge not applied  
**Solution:** Check Stripe dashboard. Upgrades create immediate proration invoices.

**Issue:** Downgrade takes effect immediately  
**Solution:** This is a bug. Downgrades should take effect at period end. Verify `billing_cycle_anchor: 'unchanged'` is set.

### Logging

All methods log detailed information:

```
Upgraded subscription sub_123 from price_abc to price_xyz
Downgraded subscription sub_123 from price_xyz to price_abc (takes effect at period end)
Cancelled subscription sub_123 immediately. Reason: Too expensive
Reactivated subscription sub_123
```

---

## Changelog

### Version 2.0 (October 8, 2025)

**Removed:**

- Customer Portal flow
- Checkout Session flow
- `checkout-session.dto.ts`

**Added:**

- Manual upgrade subscription
- Manual downgrade subscription
- Manual cancel subscription (immediate and at period end)
- Manual reactivate subscription
- `manage-subscription.dto.ts`
- Subscription history tracking
- Cancellation reason logging

**Modified:**

- `stripe.service.ts` - Added manual subscription management methods
- `subscription.service.ts` - Added manual subscription management methods
- `subscription.controller.ts` - Added new endpoints

---

## Conclusion

The manual subscription management implementation provides full control over subscription lifecycle, better user experience, and comprehensive tracking capabilities. All changes follow user preferences for error handling and code formatting (no camelCase, proper exceptions, clear messages).

For questions or issues, contact the development team.

---

**Implementation Status:** ✅ Complete  
**Linter Errors:** ✅ None  
**Tests Required:** ⚠️ Pending  
**Documentation:** ✅ Complete
