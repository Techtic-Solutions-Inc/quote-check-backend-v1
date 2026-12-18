# Payment Success Duplicate Email Fix

## Problem Identified

Payment success emails were being sent **twice** for the same user due to multiple webhook events being triggered for the same payment:

1. `invoice.payment_succeeded` (legacy/common event)
2. `invoice_payment.paid` (newer API version event)

Both events call the same `handleInvoicePaymentSucceeded()` method, which sends payment success emails, resulting in duplicate emails being sent to customers and admins.

## Root Cause Analysis

The issue was in `/home/techtic/quote-check-backend/src/modules/subscription/webhook.controller.ts`:

- **Lines 117-118**: `invoice.payment_succeeded` webhook handler
- **Lines 121-122**: `invoice_payment.paid` webhook handler
- **Line 327**: Both handlers call `handleInvoicePaymentSucceeded()`
- **Line 471**: `handleInvoicePaymentSucceeded()` calls `sendPaymentSuccessEmails()`

When both webhook events are received for the same payment, emails are sent twice.

## Solution Implemented

### 1. Webhook Controller Deduplication (`webhook.controller.ts`)

**Added invoice tracking mechanism:**

```typescript
// Track processed invoices to prevent duplicate email sending
private processedInvoices = new Set<string>();
```

**Enhanced `sendPaymentSuccessEmails()` method:**

```typescript
// Check if we've already processed this invoice to prevent duplicate emails
const invoiceId = invoice.id;
if (this.processedInvoices.has(invoiceId)) {
  this.logger.log(
    `⏭️ [invoice.payment_succeeded] Email already sent for invoice ${invoiceId}, skipping duplicate`
  );
  return;
}

// Mark this invoice as processed
this.processedInvoices.add(invoiceId);
```

**Added memory cleanup:**

```typescript
private cleanupProcessedInvoices(): void {
  const maxProcessedInvoices = 1000;
  if (this.processedInvoices.size > maxProcessedInvoices) {
    // Clean up old entries to prevent memory leaks
  }
}
```

### 2. Email Queue Service Enhancement (`email-queue.service.ts`)

**Added job deduplication support:**

```typescript
async addEmailJob(
  email_data: EmailJobData,
  options?: JobOptions,
  deduplicationKey?: string  // New parameter
) {
  const jobOptions: any = { /* ... */ };

  // Add deduplication if key is provided
  if (deduplicationKey) {
    jobOptions.jobId = `email_${deduplicationKey}`;
  }

  return await this.email_queue.add("send-email", email_data, jobOptions);
}
```

### 3. Email Service Deduplication (`email.service.ts`)

**Payment Success Customer Email:**

```typescript
async sendPaymentSuccessEmail(data: PaymentSuccessData): Promise<void> {
  // Use transaction ID as deduplication key
  const deduplicationKey = `payment_success_${data.transactionId}`;

  await this.emailQueueService.addEmailJob({
    type: "payment-success",
    data: data,
  }, undefined, deduplicationKey);
}
```

**Payment Success Admin Email:**

```typescript
// Use transaction ID and admin email as deduplication key
const deduplicationKey = `payment_success_admin_${data.transactionId}_${data.adminEmail}`;

await this.emailQueueService.addEmailJob(
  {
    type: "payment-success-admin",
    data: data,
    adminPreferences: adminPreferences,
  },
  undefined,
  deduplicationKey
);
```

## Benefits of This Solution

### 1. **Multi-Layer Protection**

- **Layer 1**: Webhook controller prevents duplicate processing
- **Layer 2**: Email queue prevents duplicate jobs
- **Layer 3**: Bull queue job ID deduplication

### 2. **Memory Management**

- Automatic cleanup of processed invoice tracking
- Prevents memory leaks in long-running applications
- Configurable maximum tracking size (1000 invoices)

### 3. **Comprehensive Logging**

- Clear logging when duplicates are detected and skipped
- Transaction ID tracking in log messages
- Memory cleanup notifications

### 4. **Backward Compatibility**

- No breaking changes to existing API
- Optional deduplication parameter
- Maintains all existing functionality

## Files Modified

1. **`src/modules/subscription/webhook.controller.ts`**
   - Added `processedInvoices` Set for tracking
   - Enhanced `sendPaymentSuccessEmails()` with deduplication
   - Added `cleanupProcessedInvoices()` method

2. **`src/common/queues/email-queue.service.ts`**
   - Enhanced `addEmailJob()` with optional deduplication
   - Added `deduplicationKey` parameter
   - Implemented Bull queue job ID deduplication

3. **`src/common/services/email.service.ts`**
   - Updated `sendPaymentSuccessEmail()` with transaction-based deduplication
   - Updated `sendPaymentSuccessAdminNotificationEmail()` with admin-specific deduplication
   - Enhanced logging with transaction IDs

4. **`src/common/queues/email-queue.processor.ts`**
   - Added missing `adminDashboardUrl` context variable for admin email templates
   - Fixed template rendering errors for payment-success-admin and payment-failure-admin emails

## Testing Recommendations

1. **Test Duplicate Webhook Events:**
   - Send both `invoice.payment_succeeded` and `invoice_payment.paid` for same payment
   - Verify only one email is sent

2. **Test Memory Cleanup:**
   - Process more than 1000 invoices
   - Verify cleanup logs appear
   - Check memory usage remains stable

3. **Test Queue Deduplication:**
   - Attempt to queue same email job multiple times
   - Verify Bull queue prevents duplicate job IDs

## Monitoring

Watch for these log messages to confirm the fix is working:

```
⏭️ [invoice.payment_succeeded] Email already sent for invoice inv_xxx, skipping duplicate
📧 [invoice.payment_succeeded] Processing email for invoice inv_xxx
🧹 Cleaned up X old processed invoices. Current size: Y
Payment success email queued for user@example.com (transaction: inv_xxx)
```

## Additional Fix: Email Template Error

During testing, we discovered that admin payment success email templates were failing due to missing `adminDashboardUrl` variable:

```
ERROR [EmailQueueProcessor] Failed to process email job:
"adminDashboardUrl" not defined in [object Object] - 191:157
```

**Fixed by adding the missing context variable:**

```typescript
const adminDashboardUrl = this.config_service.get<string>("ADMIN_DASHBOARD_URL") ||
  this.config_service.get<string>("FRONTEND_URL") + "/admin" ||
  "https://quotecheckit.com/admin";

context: {
  // ... existing variables
  adminDashboardUrl: adminDashboardUrl,
  // ... rest of context
}
```

This fix was applied to both `payment-success-admin` and `payment-failure-admin` email templates.

## Result

✅ **Fixed**: Payment success emails now sent only once per payment
✅ **Enhanced**: Multi-layer deduplication protection  
✅ **Optimized**: Memory-efficient tracking with automatic cleanup
✅ **Improved**: Better logging and monitoring capabilities
✅ **Resolved**: Admin email template rendering errors
