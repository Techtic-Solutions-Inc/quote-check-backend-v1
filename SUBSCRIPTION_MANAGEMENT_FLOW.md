# Subscription Management Flow

## Overview

This document describes the complete subscription management system using Stripe Checkout for new subscriptions and Stripe Customer Portal for all subscription management (upgrades, downgrades, cancellations, etc.).

## Architecture

### Two-Part System

1. **Stripe Checkout** - For new subscriptions only
2. **Stripe Customer Portal** - For all subscription management

This approach provides:

- ✅ **No duplicate subscriptions** - Checkout only for new users
- ✅ **Professional UI** - Stripe-hosted, secure, and maintained
- ✅ **Reduced development** - No custom UI for subscription management
- ✅ **Automatic sync** - Webhooks handle all updates

## Flow Diagram

```
New User (No Subscription)
    ↓
Stripe Checkout Session
    ↓
Payment Complete
    ↓
Subscription Created
    ↓
[User now has subscription]
    ↓
Stripe Customer Portal
    ↓
(Upgrade/Downgrade/Cancel/Update Payment)
```

## API Endpoints

### 1. Get Available Plans

```
GET /api/subscription/plans
Authorization: Bearer <token>
```

Returns all active subscription plans available for purchase.

### 2. Create Checkout Session (New Subscriptions Only)

```
POST /api/subscription/checkout/:priceId
Authorization: Bearer <token>
```

**Request Body:**

```json
{
  "success_url": "https://yourapp.com/success",
  "cancel_url": "https://yourapp.com/cancel"
}
```

**Behavior:**

- ✅ **If user has NO subscription** → Creates checkout session
- ❌ **If user has active subscription** → Returns error directing to Customer Portal

**Response (Success):**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Checkout session created successfully",
  "data": {
    "session_id": "cs_test_...",
    "session_url": "https://checkout.stripe.com/c/pay/cs_test_..."
  }
}
```

**Response (Has Subscription):**

```json
{
  "success": false,
  "status_code": 400,
  "message": "You already have an active subscription. Please use the Customer Portal to manage your subscription."
}
```

### 3. Open Customer Portal (Manage Subscription)

```
POST /api/subscription/customer-portal
Authorization: Bearer <token>
```

**Request Body:**

```json
{
  "return_url": "https://yourapp.com/account/subscription"
}
```

**Response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Customer portal session created successfully",
  "data": {
    "portal_url": "https://billing.stripe.com/session/bps_..."
  }
}
```

### 4. Get Current Subscription

```
GET /api/subscription/current
Authorization: Bearer <token>
```

Returns the user's current subscription details.

## User Flows

### Flow 1: New User Subscribes

```
1. User registers → Gets free plan automatically
2. User wants to upgrade → Clicks "Upgrade to Premium"
3. Frontend checks if user has subscription
4. If yes → Redirect to Customer Portal
5. If no → Create checkout session
6. User completes payment
7. Webhook updates database
8. User has active paid subscription
```

### Flow 2: Existing User Upgrades

```
1. User has active subscription (Free or Paid)
2. User clicks "Manage Subscription" or "Upgrade"
3. Frontend calls Customer Portal API
4. User redirected to Stripe Customer Portal
5. User selects new plan
6. Stripe handles proration and payment
7. Webhook updates database
8. User redirected back to app
9. Subscription updated (only 1 subscription exists)
```

### Flow 3: User Cancels Subscription

```
1. User has active PAID subscription
2. User clicks "Cancel Subscription"
3. Frontend opens Customer Portal (or calls cancel API)
4. User clicks "Cancel subscription"
5. User chooses cancellation reason
6. User confirms cancellation
7. Stripe marks subscription for cancellation
8. Webhook updates database
9. User keeps access until period end
10. Subscription auto-cancels at period end
11. User automatically moved to Free Plan
```

**Important**: Users **cannot cancel free plan subscriptions**. Free plans are the base tier and serve as the default subscription level.

### Flow 4: User Tries to Cancel Free Plan (Blocked)

```
1. User has active FREE subscription (price = $0)
2. User clicks "Cancel Subscription"
3. API returns error: "Cannot cancel free plan subscription"
4. User remains on Free Plan
5. Frontend should hide/disable cancel button for free plans
```

## Frontend Implementation

### React/Next.js Example

```typescript
import { useState, useEffect } from 'react';

interface SubscriptionManagementProps {
  token: string;
}

const SubscriptionManagement: React.FC<SubscriptionManagementProps> = ({ token }) => {
  const [subscription, setSubscription] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  // Load current subscription
  useEffect(() => {
    loadSubscription();
  }, []);

  const loadSubscription = async () => {
    try {
      const response = await fetch('/api/subscription/current', {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const result = await response.json();
      if (result.success) {
        setSubscription(result.data.subscription);
      }
    } catch (error) {
      console.error('Error loading subscription:', error);
    }
  };

  const openCustomerPortal = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/subscription/customer-portal', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          return_url: window.location.href,
        }),
      });

      const result = await response.json();
      if (result.success) {
        window.location.href = result.data.portal_url;
      }
    } catch (error) {
      console.error('Error opening portal:', error);
    } finally {
      setLoading(false);
    }
  };

  const createCheckout = async (priceId: string) => {
    setLoading(true);
    try {
      const response = await fetch(`/api/subscription/checkout/${priceId}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          success_url: `${window.location.origin}/success`,
          cancel_url: `${window.location.origin}/cancel`,
        }),
      });

      const result = await response.json();
      if (result.success) {
        window.location.href = result.data.session_url;
      } else if (result.message.includes('Customer Portal')) {
        // User has subscription, direct to portal
        alert('You already have a subscription. Opening Customer Portal...');
        openCustomerPortal();
      }
    } catch (error) {
      console.error('Error creating checkout:', error);
    } finally {
      setLoading(false);
    }
  };

  // Check if current plan is free (price = 0)
  const isFreePlan = subscription && subscription.price === 0;

  return (
    <div className="subscription-management">
      {subscription ? (
        <div>
          <h2>Your Subscription</h2>
          <p>Plan: {subscription.type}</p>
          <p>Status: {subscription.status}</p>
          <p>Price: ${(subscription.price / 100).toFixed(2)}</p>

          {isFreePlan ? (
            <>
              <p className="info-message">
                You're on the Free Plan. Upgrade anytime to access more features!
              </p>
              <button onClick={openCustomerPortal} disabled={loading}>
                {loading ? 'Loading...' : 'Upgrade Plan'}
              </button>
            </>
          ) : (
            <>
              <button onClick={openCustomerPortal} disabled={loading}>
                {loading ? 'Loading...' : 'Manage Subscription'}
              </button>

              <p className="help-text">
                Use the Customer Portal to:
                • Upgrade or downgrade your plan
                • Cancel your subscription
                • Update payment methods
                • View invoices
              </p>
            </>
          )}
        </div>
      ) : (
        <div>
          <h2>Choose a Plan</h2>
          <button onClick={() => createCheckout('price_premium')} disabled={loading}>
            Subscribe to Premium
          </button>
        </div>
      )}
    </div>
  );
};

export default SubscriptionManagement;
```

## Stripe Dashboard Configuration

### 1. Enable Customer Portal

1. Go to: https://dashboard.stripe.com/settings/billing/portal
2. Click "Activate test link" (for testing) or "Activate" (for production)

### 2. Configure Portal Features

```
✅ Customer information updates
✅ Payment method management
✅ Subscription cancellation
✅ Subscription plan changes
✅ Invoice history
```

### 3. Set Up Plan Changes

1. Go to "Subscription updates" section
2. Enable "Customers can switch plans"
3. Add your products and prices
4. Set proration behavior: "Charge for time used"

### 4. Configure Cancellation

1. Go to "Subscription cancellation" section
2. Enable "Customers can cancel subscriptions"
3. Choose: "Cancel at period end" (recommended)
4. Enable cancellation reasons (optional)

## Webhook Events

All subscription changes made in the Customer Portal trigger webhooks:

### Handled Events

- `checkout.session.completed` - New subscription created
- `customer.subscription.created` - Subscription created
- `customer.subscription.updated` - Plan changed, payment updated
- `customer.subscription.deleted` - Subscription canceled
- `invoice.payment_succeeded` - Payment successful
- `invoice.payment_failed` - Payment failed

All these events are automatically handled by your webhook controller and update the database accordingly.

## Testing

### Test New Subscription

1. Load test page: `http://localhost:3000/static/subscription-test.html`
2. Enter JWT token
3. Load available plans
4. Create checkout session
5. Complete payment with test card: `4242 4242 4242 4242`
6. Verify subscription created in database

### Test Customer Portal

1. Ensure user has active subscription
2. Click "Open Customer Portal"
3. Test various actions:
   - Change plan (upgrade/downgrade)
   - Cancel subscription
   - Update payment method
   - View invoices
4. Return to app
5. Verify changes reflected in database

### Test Duplicate Prevention

1. User with active subscription
2. Try to create checkout session
3. Should receive error directing to Customer Portal
4. Verify no duplicate subscription created

## Benefits of This Approach

### 1. Simplicity

- **Single endpoint** for all subscription management
- **No custom UI** for upgrades/downgrades/cancellations
- **Less code** to maintain

### 2. Security

- **Stripe handles** all sensitive operations
- **PCI compliant** payment method updates
- **Secure authentication** via portal sessions

### 3. Features

- **Professional UI** maintained by Stripe
- **Automatic updates** as Stripe adds features
- **Multi-language** support
- **Mobile responsive** design

### 4. Reliability

- **Automatic webhook** synchronization
- **No race conditions** from simultaneous updates
- **Consistent state** between Stripe and database

## Error Handling

### Common Scenarios

1. **User tries to checkout with existing subscription**

   ```
   Error: "You already have an active subscription. Please use the Customer Portal."
   Action: Direct user to Customer Portal
   ```

2. **User tries to cancel free plan**

   ```
   Error: "Cannot cancel free plan subscription. Free plans are the base tier and cannot be canceled."
   Action: Hide cancel option for free plan users in UI
   Prevention: Check subscription.price === 0 before showing cancel button
   ```

3. **User has no Stripe customer ID**

   ```
   Error: "No Stripe customer ID found."
   Action: User needs to create subscription first
   ```

4. **Portal session expires**
   ```
   Error: Portal link expired (1 hour limit)
   Action: Create new portal session
   ```

## Migration from Old System

If you had custom upgrade/downgrade endpoints:

### Old Approach (Removed)

```typescript
POST / api / subscription / change;
POST / api / subscription / cancel;
```

### New Approach (Current)

```typescript
POST / api / subscription / customer - portal;
```

All subscription management now happens through the Customer Portal.

## Monitoring

### Key Metrics

- New subscriptions created
- Portal sessions created
- Subscription changes (via webhooks)
- Cancellation rate
- Upgrade/downgrade rate

### Logs to Monitor

```
[SubscriptionService] Created checkout session for user (new subscription)
[SubscriptionService] Created customer portal session for user
[WebhookController] Received webhook event: customer.subscription.updated
[SubscriptionService] Updated subscription from webhook
```

## Summary

### Checkout Session

- **Purpose**: Create new subscriptions only
- **When**: User has NO active subscription
- **Prevents**: Duplicate subscriptions

### Customer Portal

- **Purpose**: Manage existing subscriptions
- **When**: User has active subscription
- **Features**: Upgrade, downgrade, cancel, payment updates, invoices

This two-part system ensures clean subscription management with no duplicates and minimal custom code!
