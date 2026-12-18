# Stripe Customer Portal Implementation

## Overview

The Stripe Customer Portal is a hosted page where customers can manage their subscriptions, payment methods, and billing information without requiring custom UI development.

## What is Stripe Customer Portal?

A secure, Stripe-hosted page that allows customers to:

- ✅ **Cancel subscriptions** (immediately or at period end)
- ✅ **Upgrade or downgrade plans**
- ✅ **Reactivate canceled subscriptions**
- ✅ **Update payment methods**
- ✅ **View billing history and invoices**
- ✅ **Download receipts**
- ✅ **Update billing information**

## Benefits

### 1. No Custom UI Required

- Stripe handles all the UI/UX
- Responsive design works on all devices
- Automatically updated with new features
- Supports multiple languages

### 2. Security & Compliance

- PCI-compliant payment method updates
- Secure authentication
- Stripe handles all sensitive data

### 3. Reduced Development Time

- No need to build subscription management UI
- No need to handle payment method updates
- No need to build invoice viewing system

### 4. Automatic Synchronization

- Changes made in portal automatically sync to your database via webhooks
- No manual database updates needed

## Implementation

### API Endpoint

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
    "portal_url": "https://billing.stripe.com/session/bps_1234567890"
  },
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

### Frontend Integration

#### React/Next.js Example

```typescript
const openCustomerPortal = async () => {
  try {
    const response = await fetch('/api/subscription/customer-portal', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        return_url: window.location.origin + '/account/subscription',
      }),
    });

    const result = await response.json();

    if (result.success) {
      // Redirect user to Stripe Customer Portal
      window.location.href = result.data.portal_url;
    }
  } catch (error) {
    console.error('Error opening customer portal:', error);
  }
};

// Usage in component
<button onClick={openCustomerPortal}>
  Manage Subscription
</button>
```

#### Vue.js Example

```vue
<template>
  <button @click="openCustomerPortal">Manage Subscription</button>
</template>

<script>
export default {
  methods: {
    async openCustomerPortal() {
      try {
        const response = await this.$axios.post(
          "/api/subscription/customer-portal",
          {
            return_url: window.location.origin + "/account/subscription",
          }
        );

        if (response.data.success) {
          window.location.href = response.data.data.portal_url;
        }
      } catch (error) {
        console.error("Error opening customer portal:", error);
      }
    },
  },
};
</script>
```

#### Plain JavaScript Example

```html
<button id="manage-subscription-btn">Manage Subscription</button>

<script>
  document
    .getElementById("manage-subscription-btn")
    .addEventListener("click", async () => {
      try {
        const response = await fetch("/api/subscription/customer-portal", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + localStorage.getItem("token"),
            "Content-Type": "application/json",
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
        console.error("Error:", error);
      }
    });
</script>
```

## Configuration

### Stripe Dashboard Setup

1. **Enable Customer Portal**
   - Go to: https://dashboard.stripe.com/settings/billing/portal
   - Click "Activate test link" or "Activate"

2. **Configure Features**
   - **Subscription cancellation**: Allow customers to cancel
   - **Subscription updates**: Allow plan changes
   - **Payment method updates**: Allow customers to update cards
   - **Invoice history**: Show past invoices

3. **Branding**
   - Upload your logo
   - Set brand colors
   - Customize button text

4. **Business Information**
   - Set business name
   - Add support email
   - Add terms of service URL
   - Add privacy policy URL

### Portal Configuration Options

```typescript
// In Stripe Dashboard, you can configure:
{
  business_profile: {
    headline: "Manage your subscription",
    privacy_policy_url: "https://yourapp.com/privacy",
    terms_of_service_url: "https://yourapp.com/terms",
  },
  features: {
    customer_update: {
      enabled: true,
      allowed_updates: ["email", "address", "phone", "tax_id"],
    },
    invoice_history: {
      enabled: true,
    },
    payment_method_update: {
      enabled: true,
    },
    subscription_cancel: {
      enabled: true,
      mode: "at_period_end", // or "immediately"
      cancellation_reason: {
        enabled: true,
        options: [
          "too_expensive",
          "missing_features",
          "switched_service",
          "unused",
          "customer_service",
          "too_complex",
          "low_quality",
          "other",
        ],
      },
    },
    subscription_update: {
      enabled: true,
      default_allowed_updates: ["price", "quantity"],
      proration_behavior: "create_prorations",
      products: [
        {
          product: "prod_xxx", // Your product ID
          prices: ["price_basic", "price_premium"], // Available plans
        },
      ],
    },
  },
}
```

## User Flow

### 1. User Clicks "Manage Subscription"

```
User clicks button → Frontend calls API → Backend creates portal session → User redirected to Stripe
```

### 2. User Manages Subscription

```
User on Stripe portal → Makes changes (cancel, upgrade, etc.) → Stripe processes changes
```

### 3. User Returns to Your App

```
Stripe redirects to return_url → User back on your app → Changes already synced via webhooks
```

## Webhook Integration

The Customer Portal automatically triggers webhooks for all changes:

### Subscription Changes

- `customer.subscription.updated` - Plan changed, payment method updated
- `customer.subscription.deleted` - Subscription cancelled
- `customer.subscription.resumed` - Cancelled subscription reactivated

### Payment Method Changes

- `payment_method.attached` - New payment method added
- `payment_method.detached` - Payment method removed
- `customer.updated` - Default payment method changed

### Invoice Events

- `invoice.payment_succeeded` - Payment successful
- `invoice.payment_failed` - Payment failed

**All these events are already handled by your existing webhook handlers!**

## Testing

### Test in Development

```bash
# 1. Create portal session
curl -X POST http://localhost:3000/api/subscription/customer-portal \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "return_url": "http://localhost:3000/account"
  }'

# 2. Open the returned portal_url in browser
# 3. Test various actions (cancel, upgrade, etc.)
# 4. Verify webhooks are received
# 5. Check database for updates
```

### Test Scenarios

1. **Cancel Subscription**
   - Open portal
   - Click "Cancel subscription"
   - Choose reason
   - Confirm cancellation
   - Verify `customer.subscription.updated` webhook received
   - Check `cancel_at_period_end` flag in database

2. **Upgrade Plan**
   - Open portal
   - Click "Update plan"
   - Select higher tier
   - Confirm upgrade
   - Verify `customer.subscription.updated` webhook received
   - Check new `price_id` in database

3. **Update Payment Method**
   - Open portal
   - Click "Add payment method"
   - Enter test card: 4242 4242 4242 4242
   - Set as default
   - Verify `payment_method.attached` webhook received

4. **View Invoices**
   - Open portal
   - Click "Invoice history"
   - Download invoice
   - Verify invoice displays correctly

## Security Considerations

### Session Expiration

- Portal sessions expire after 1 hour
- Users must create new session to access portal again
- This prevents unauthorized access via old links

### Authentication

- Portal sessions are tied to specific Stripe customer
- Only authenticated users can create portal sessions
- JWT token required to call API endpoint

### Return URL Validation

- Stripe validates return URL against configured domains
- Add allowed domains in Stripe Dashboard
- Prevents redirect to malicious sites

## Error Handling

### Common Errors

1. **No Stripe Customer ID**

```json
{
  "success": false,
  "status_code": 400,
  "message": "No Stripe customer ID found. Please create a subscription first."
}
```

**Solution**: User needs to create a subscription first

2. **Invalid Return URL**

```json
{
  "success": false,
  "status_code": 400,
  "message": "Invalid return URL"
}
```

**Solution**: Add domain to Stripe Dashboard allowed domains

3. **User Not Found**

```json
{
  "success": false,
  "status_code": 400,
  "message": "User not found"
}
```

**Solution**: Verify user authentication

## Comparison: Custom UI vs Customer Portal

### Custom UI (Your Implementation)

```typescript
// Requires multiple endpoints
POST /api/subscription/change
POST /api/subscription/cancel
GET /api/subscription/invoices
POST /api/subscription/payment-methods

// Requires custom UI components
<SubscriptionManager />
<PaymentMethodForm />
<InvoiceList />
<CancellationModal />
```

### Customer Portal (Stripe Hosted)

```typescript
// Single endpoint
POST /api/subscription/customer-portal

// Single button
<button onClick={openCustomerPortal}>
  Manage Subscription
</button>
```

## Best Practices

1. **Use Both Approaches**
   - Customer Portal for full subscription management
   - Custom endpoints for specific workflows (e.g., onboarding)

2. **Clear Call-to-Action**
   - Place "Manage Subscription" button prominently
   - Use clear, action-oriented text
   - Example: "Manage Subscription", "Billing Settings", "Update Payment"

3. **Return URL Strategy**
   - Return to subscription/account page
   - Show success message after return
   - Refresh subscription data

4. **Error Handling**
   - Show friendly error messages
   - Provide fallback options
   - Log errors for debugging

5. **Loading States**
   - Show loading indicator while creating session
   - Disable button during API call
   - Prevent multiple clicks

## Example: Complete React Component

```typescript
import React, { useState } from 'react';

interface SubscriptionManagementProps {
  token: string;
}

const SubscriptionManagement: React.FC<SubscriptionManagementProps> = ({ token }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openCustomerPortal = async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/subscription/customer-portal', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          return_url: `${window.location.origin}/account/subscription?portal=success`,
        }),
      });

      const result = await response.json();

      if (result.success) {
        // Redirect to Stripe Customer Portal
        window.location.href = result.data.portal_url;
      } else {
        setError(result.message || 'Failed to open customer portal');
      }
    } catch (err) {
      setError('An error occurred. Please try again.');
      console.error('Error opening customer portal:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="subscription-management">
      <h2>Subscription Management</h2>
      <p>Manage your subscription, payment methods, and billing information.</p>

      {error && (
        <div className="error-message">
          {error}
        </div>
      )}

      <button
        onClick={openCustomerPortal}
        disabled={loading}
        className="btn-primary"
      >
        {loading ? 'Loading...' : 'Manage Subscription'}
      </button>

      <div className="features-list">
        <h3>You can:</h3>
        <ul>
          <li>✓ Cancel or reactivate your subscription</li>
          <li>✓ Upgrade or downgrade your plan</li>
          <li>✓ Update payment methods</li>
          <li>✓ View and download invoices</li>
          <li>✓ Update billing information</li>
        </ul>
      </div>
    </div>
  );
};

export default SubscriptionManagement;
```

## Monitoring & Analytics

### Key Metrics to Track

- Portal session creation rate
- Actions taken in portal (cancellations, upgrades, etc.)
- Time spent in portal
- Return rate after portal visit

### Logs to Monitor

```
[SubscriptionService] Created customer portal session for user 123: bps_xxx
[WebhookController] Received webhook event: customer.subscription.updated
[SubscriptionService] Updated subscription from portal action
```

## Support & Troubleshooting

### Common Issues

1. **Portal link doesn't work**
   - Check if Customer Portal is enabled in Stripe Dashboard
   - Verify user has Stripe customer ID
   - Check session hasn't expired (1 hour limit)

2. **Changes not reflecting in database**
   - Verify webhooks are configured correctly
   - Check webhook endpoint is accessible
   - Review webhook handler logs

3. **User can't see certain options**
   - Check Customer Portal configuration in Stripe Dashboard
   - Verify features are enabled (cancellation, updates, etc.)
   - Check product/price configuration

## Conclusion

The Stripe Customer Portal provides a complete, secure, and user-friendly solution for subscription management with minimal development effort. By implementing a single endpoint, you give users access to all subscription management features without building custom UI.
