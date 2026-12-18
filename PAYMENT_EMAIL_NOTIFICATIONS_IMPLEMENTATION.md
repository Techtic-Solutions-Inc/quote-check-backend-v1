# Payment Email Notifications Implementation

## Overview

This document describes the implementation of email notifications for payment success and failure events, including customer notifications and admin notifications with configurable preferences.

## Features Implemented

### 1. Customer Email Notifications

#### Payment Success Email

- **Trigger**: When `invoice.payment_succeeded` webhook is received
- **Recipient**: Customer who made the payment
- **Template**: `payment-success.hbs`
- **Content Includes**:
  - Customer name
  - Plan name
  - Payment amount
  - Transaction ID
  - Payment date
  - Professional branding with logo and footer

#### Payment Failure Emails

- **Upgrade/Downgrade Payment Failed**: When payment fails during plan upgrade/downgrade
- **Recurring Payment Failed**: When recurring subscription payment fails
- **Templates**: `upgrade-payment-failed.hbs`, `recurring-payment-failed.hbs`
- **Content Includes**:
  - Customer name
  - Payment error message
  - Professional branding with logo and footer

### 2. Admin Email Notifications

#### Payment Success Admin Notification

- **Trigger**: When `invoice.payment_succeeded` webhook is received
- **Recipient**: All admin users (if notification enabled)
- **Template**: `payment-success-admin-notification.hbs`
- **Content Includes**:
  - Customer details (name, email)
  - Plan name
  - Payment amount
  - Transaction ID
  - Payment date
  - Payment type (Upgrade/Downgrade, Renewal, etc.)
  - Link to admin dashboard
  - Professional branding with logo and footer

#### Payment Failure Admin Notification

- **Trigger**: When `invoice.payment_failed` webhook is received
- **Recipient**: All admin users (if notification enabled)
- **Template**: `payment-failure-admin-notification.hbs`
- **Content Includes**:
  - Customer details (name, email)
  - Plan name
  - Payment amount
  - Transaction ID
  - Payment date
  - Payment type (Upgrade/Downgrade, Renewal, etc.)
  - Error message
  - Warning about action required
  - Link to admin dashboard
  - Professional branding with logo and footer

### 3. Admin Notification Preferences

#### New Preference Added

- **Field**: `payment_failure` (boolean)
- **Purpose**: Control whether admin receives payment failure notifications
- **Default**: `false`
- **Works with**: Master toggle `send_email_enabled`

#### Existing Preferences

- `send_email_enabled`: Master toggle for all email notifications
- `customer_registration`: Notifications for customer registrations
- `vendor_registration`: Notifications for vendor registrations
- `successful_payment`: Notifications for successful payments

## Implementation Details

### Files Created

1. **Email Templates**:
   - `src/common/templates/payment-success.hbs`
   - `src/common/templates/payment-success-admin-notification.hbs`
   - `src/common/templates/payment-failure-admin-notification.hbs`

2. **Documentation**:
   - `PAYMENT_EMAIL_NOTIFICATIONS_IMPLEMENTATION.md` (this file)

### Files Modified

1. **Email Service** (`src/common/services/email.service.ts`):
   - Added `PaymentSuccessData` interface
   - Added `PaymentSuccessAdminNotificationData` interface
   - Added `PaymentFailureAdminNotificationData` interface
   - Added `sendPaymentSuccessEmail()` method
   - Added `sendPaymentSuccessAdminNotificationEmail()` method
   - Added `sendPaymentFailureAdminNotificationEmail()` method

2. **Webhook Controller** (`src/modules/subscription/webhook.controller.ts`):
   - Imported `AdminNotificationPreferencesService`
   - Added `sendPaymentSuccessEmails()` method
   - Added `sendPaymentFailureAdminEmails()` method
   - Updated `handleInvoicePaymentSucceeded()` to send emails
   - Updated `handleInvoicePaymentFailed()` to send admin notifications

3. **Subscription Service** (`src/modules/subscription/subscription.service.ts`):
   - Added `getAllAdminUsers()` method
   - Added `getPlanByPriceId()` method

4. **Admin Notification Preferences Schema** (`src/database/schemas/admin-notification-preferences.schema.ts`):
   - Added `payment_failure` field to `notification_preferences`

5. **Admin Notification Preferences DTO** (`src/modules/auth/dto/admin-notification-preferences.dto.ts`):
   - Added `payment_failure` field to `NotificationPreferencesDto`

6. **Admin Notification Preferences Service** (`src/modules/auth/admin-notification-preferences.service.ts`):
   - Updated `getAdminNotificationPreferencesForEmail()` return type
   - Updated `validateNotificationPreferences()` to include `payment_failure`

7. **Seeders**:
   - Updated `admin-seeder.service.ts` to include `payment_failure` default
   - Updated `admin-notification-preferences-seeder.service.ts` to include `payment_failure` default

## Email Template Design

All email templates follow a consistent design pattern:

### Design Elements

- **Header**: Branded header with QuoteCheckIt.com logo
- **Color Scheme**:
  - Primary: #D82F44 (red)
  - Success: #28a745 (green)
  - Failure: #dc3545 (red)
  - Background: #f8f9fa (light gray)
  - Text: #333333 (dark gray)
- **Footer**: Black footer with logo, copyright, and disclaimer
- **Responsive**: Mobile-friendly design
- **Outlook Compatible**: Includes MSO-specific styles

### Template Variables

#### Payment Success Template

```handlebars
{ firstName: string; lastName: string; planName: string; amount: string;
transactionId: string; paymentDate: string; currentYear: number; logoUrl:
string; }
```

#### Payment Success Admin Notification Template

```handlebars
{ adminName: string; customerName: string; customerEmail: string; planName:
string; amount: string; transactionId: string; paymentDate: string; paymentType:
string; adminDashboardUrl: string; currentYear: number; logoUrl: string; }
```

#### Payment Failure Admin Notification Template

```handlebars
{ adminName: string; customerName: string; customerEmail: string; planName:
string; amount: string; transactionId: string; paymentDate: string; paymentType:
string; errorMessage: string; adminDashboardUrl: string; currentYear: number;
logoUrl: string; }
```

## Configuration

### Environment Variables

The following environment variables are used:

- `LOGO_URL`: URL to the logo image (optional, defaults to `/static/full_logo.svg`)
- `BACKEND_URL`: Backend URL for logo fallback
- `ADMIN_DASHBOARD_URL`: Admin dashboard URL for links
- `FRONTEND_URL`: Frontend URL for fallback

### Admin Notification Preferences

Admins can configure their notification preferences via the API:

```typescript
POST / auth / admin / notification - preferences;
```

Request body:

```json
{
  "admin_id": "admin_user_id",
  "notification_preferences": {
    "send_email_enabled": true,
    "customer_registration": true,
    "vendor_registration": true,
    "successful_payment": true,
    "payment_failure": true
  }
}
```

## Email Flow

### Payment Success Flow

1. Stripe sends `invoice.payment_succeeded` webhook
2. Webhook controller processes the payment
3. Subscription and quota are updated
4. `sendPaymentSuccessEmails()` is called:
   - Sends email to customer
   - Gets all admin users
   - For each admin:
     - Checks notification preferences
     - If `send_email_enabled` and `successful_payment` are true:
       - Sends admin notification email

### Payment Failure Flow

1. Stripe sends `invoice.payment_failed` webhook
2. Webhook controller processes the failure
3. Appropriate action is taken (downgrade, etc.)
4. Customer failure email is sent
5. `sendPaymentFailureAdminEmails()` is called:
   - Gets all admin users
   - For each admin:
     - Checks notification preferences
     - If `send_email_enabled` and `payment_failure` are true:
       - Sends admin notification email

## Error Handling

- All email sending operations are wrapped in try-catch blocks
- Email failures are logged but don't affect webhook processing
- Fallback console logging is implemented for development/testing
- If user/subscription/plan not found, emails are skipped with warnings

## Testing

### Manual Testing

1. **Payment Success**:
   - Make a test payment
   - Check customer email inbox
   - Check admin email inbox (if notification enabled)
   - Verify email content and formatting

2. **Payment Failure**:
   - Use a test card that will fail (e.g., `4000000000000002`)
   - Check customer email inbox
   - Check admin email inbox (if notification enabled)
   - Verify email content and formatting

3. **Admin Preferences**:
   - Update admin notification preferences
   - Toggle `payment_failure` on/off
   - Verify emails are sent/not sent accordingly

### Stripe Test Mode

Use Stripe test cards for testing:

- Success: `4242424242424242`
- Decline: `4000000000000002`
- Insufficient funds: `4000000000009995`

## Future Enhancements

1. **Email Templates**:
   - Add more payment types (refunds, disputes, etc.)
   - Add localized templates for different languages
   - Add HTML/text versions

2. **Notification Preferences**:
   - Add granular control (daily digest, immediate, etc.)
   - Add multiple admin emails per admin
   - Add notification channels (email, SMS, webhook)

3. **Analytics**:
   - Track email open rates
   - Track email click rates
   - Track payment success rates

## Troubleshooting

### Emails Not Sending

1. Check email service configuration (SMTP settings)
2. Check environment variables
3. Check admin notification preferences
4. Check server logs for errors
5. Verify webhook is being received

### Emails Not Formatted Correctly

1. Check email client compatibility
2. Verify template variables are being passed correctly
3. Check logo URL is accessible
4. Test in multiple email clients

### Admin Not Receiving Emails

1. Verify admin notification preferences are enabled
2. Check `send_email_enabled` is true
3. Check specific notification type is enabled
4. Verify admin email address is correct
5. Check spam/junk folder

## Support

For issues or questions about payment email notifications, please contact the development team or refer to the main project documentation.
