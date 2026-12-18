# Payment Failure Email Notifications Implementation

This document describes the implementation of email notifications for payment failures in the subscription system.

## Overview

The system now handles two types of payment failures with appropriate email notifications:

1. **Upgrade Payment Failure**: When a user attempts to upgrade their plan but the payment fails
2. **Recurring Payment Failure**: When a user's recurring subscription payment fails

## Key Features

### 1. Upgrade Payment Failure Handling

**Behavior:**

- Payment fails during an upgrade attempt
- Subscription is automatically reverted to the previous plan
- **No changes to subscription data** (reverted automatically)
- **Quota is NOT reset** - user's current quota usage is preserved
- User receives an email notification about the failed upgrade

**Email Template:** `upgrade-payment-failed.hbs`

- Informs user that upgrade payment failed
- Explains that they remain on their current plan
- Details what happened and suggests next steps
- Matches existing email template styling with logo and footer

### 2. Recurring Payment Failure Handling

**Behavior:**

- Recurring payment fails (subscription renewal)
- User is automatically downgraded to the Free Plan
- **Quota is NOT reset** - user's current quota usage is preserved
- User receives an email notification about the downgrade

**Email Template:** `recurring-payment-failed.hbs`

- Informs user that recurring payment failed
- Explains that they've been moved to the Free Plan
- Clarifies that quota is preserved
- Provides guidance on restoring paid subscription
- Matches existing email template styling with logo and footer

## Implementation Details

### Email Templates

Both templates are located in `/src/common/templates/` and follow the same design pattern as existing templates:

- **Logo**: QuoteCheckIt.com logo at top and in footer
- **Color Scheme**: Primary brand color (#D82F44) for headers and accents
- **Responsive Design**: Works on all email clients including Outlook
- **Professional Layout**: Clean, modern design with clear sections

**Template Variables:**

- `firstName` - User's first name
- `lastName` - User's last name
- `payment_error_message` - Optional payment error message from Stripe
- `logoUrl` - Company logo URL
- `currentYear` - Current year for copyright

### Email Service Methods

Added to `/src/common/services/email.service.ts`:

#### `sendUpgradePaymentFailedEmail(data: UpgradePaymentFailedData)`

Sends notification when upgrade payment fails.

**Parameters:**

```typescript
{
  email: string;
  firstName: string;
  lastName: string;
  payment_error_message?: string;
}
```

#### `sendRecurringPaymentFailedEmail(data: RecurringPaymentFailedData)`

Sends notification when recurring payment fails and user is moved to free plan.

**Parameters:**

```typescript
{
  email: string;
  firstName: string;
  lastName: string;
  payment_error_message?: string;
}
```

### Webhook Handler Updates

Updated `/src/modules/subscription/webhook.controller.ts`:

#### Upgrade Payment Failure (`invoice.billing_reason === "subscription_update"`)

```typescript
// Existing behavior:
1. Card-related errors mark payment method as inactive
2. Subscription reverted to previous plan in Stripe
3. Database updated to reflect reversion

// New behavior:
4. Quota is PRESERVED (not reset)
5. Email sent to user about failed upgrade
```

#### Recurring Payment Failure (`invoice.billing_reason === "subscription_cycle"`)

```typescript
// New behavior:
1. User moved to free plan
2. Quota is PRESERVED (not reset)
3. Email sent to user about downgrade
```

### Subscription Service Updates

Added to `/src/modules/subscription/subscription.service.ts`:

#### `getUserByCustomerId(customerId: string)`

Fetches user document by Stripe customer ID for email notifications.

**Returns:** `UserDocument | null`

### Module Configuration

Updated `/src/modules/subscription/subscription.module.ts`:

- Added `EmailService` to module imports
- Added `EmailService` to providers array
- EmailService now available in WebhookController

## Quota Preservation

**Important:** In both payment failure scenarios, the user's quota is **NOT reset**:

### Upgrade Payment Failure

- Subscription reverts to previous plan
- Previous quota usage is maintained
- User can continue using service with existing quota
- Log message: `✅ [invoice.payment_failed] Quota preserved - not reset on upgrade failure`

### Recurring Payment Failure

- User moved to free plan
- Current quota usage is maintained
- User can continue using service within free plan limits
- Log message: `✅ [invoice.payment_failed] Quota preserved - not reset on recurring payment failure`

## Error Handling

All email sending operations are wrapped in try-catch blocks:

- If email sending fails, error is logged but webhook processing continues
- Fallback console logging for debugging
- Webhook never fails due to email issues

## Logging

Comprehensive logging for debugging:

```
❌ [invoice.payment_failed] 💳 PAYMENT FAILED - Upgrade/renewal did not complete
📨 [invoice.payment_failed] Invoice: inv_xxx, Reason: subscription_update
📨 [invoice.payment_failed] Customer: cus_xxx, Subscription: sub_xxx
💳 [invoice.payment_failed] Payment error: Your card was declined (Code: card_declined)
🔄 [invoice.payment_failed] This was an upgrade/downgrade attempt
⬅️  [invoice.payment_failed] Reverting to previous plan: Premium Plan (price_xxx)
✅ [invoice.payment_failed] Reverted to previous plan in Stripe
✅ [invoice.payment_failed] Database updated to reflect previous plan
✅ [invoice.payment_failed] Quota preserved - not reset on upgrade failure
📧 [invoice.payment_failed] Upgrade payment failed email sent to user@example.com
```

## Testing Scenarios

### Test Upgrade Payment Failure

1. User on Free Plan attempts to upgrade to Premium
2. Payment fails (declined card, insufficient funds, etc.)
3. Expected outcomes:
   - User reverted to Free Plan
   - Quota unchanged
   - Email received: "Upgrade Payment Failed"

### Test Recurring Payment Failure

1. User on Premium Plan with recurring billing
2. Renewal payment fails
3. Expected outcomes:
   - User moved to Free Plan
   - Quota unchanged
   - Email received: "Subscription Payment Failed - Moved to Free Plan"

## Email Subjects

- **Upgrade Failure**: "Upgrade Payment Failed - QuoteCheckIt.com"
- **Recurring Failure**: "Subscription Payment Failed - Moved to Free Plan - QuoteCheckIt.com"

## Benefits

1. **User Experience**: Users are immediately informed about payment issues
2. **Transparency**: Clear explanation of what happened and why
3. **Guidance**: Users know what steps to take next
4. **Data Preservation**: Quota is maintained, minimizing disruption
5. **Professional Communication**: Branded, professional email templates
6. **Reliable**: Webhook continues processing even if email fails

## Technical Notes

- Email templates use Handlebars (`.hbs`) format
- Compatible with all major email clients including Outlook
- Logo served from configured `LOGO_URL` or fallback to backend static folder
- All templates follow the same brand guidelines and color scheme (#D82F44)
- Templates are responsive and mobile-friendly

## Future Enhancements

Potential improvements for future iterations:

1. Add retry payment link directly in email
2. Include payment method details in email
3. Add one-click upgrade link in recurring failure email
4. Implement SMS notifications for critical payment failures
5. Add admin notification for recurring payment failures
