# Invoice Payment Webhook Fix - invoice_payment.paid Support

## 🐛 Problem

The database was not updating the `price_id` and `price` after an upgrade, even though the `latest_invoice` field was updated.

### Root Cause

Stripe was sending `invoice_payment.paid` webhook events instead of `invoice.payment_succeeded`, but the webhook controller only had handlers for the latter. This meant:

- Payments were being processed by Stripe
- Invoices were being created
- But the subscription plan updates were **not being applied** in the database

### Evidence from Database

```json
{
  "price_id": "price_1SGeXUHPUGxOInJMdY80eLDW", // Old plan
  "price": 1200, // Old price
  "latest_invoice": "in_1SHPaNHPUGxOInJMDaG6AzpJ", // New invoice ✅
  "status": "active"
}
```

The `latest_invoice` was updated but `price_id` and `price` remained unchanged.

### Webhook Received

```json
{
  "type": "invoice_payment.paid", // ⚠️ Different event type!
  "data": {
    "object": {
      "id": "inpay_1SHPaNHPUGxOInJMZ0EKcBmn",
      "amount_paid": 1799, // New plan amount
      "invoice": "in_1SHPaNHPUGxOInJMDaG6AzpJ"
    }
  }
}
```

---

## ✅ Solution

### 1. Added `invoice_payment.paid` Event Handler

**File**: `src/modules/subscription/webhook.controller.ts`

Added new case in webhook switch statement:

```typescript
case "invoice_payment.paid":
  await this.handleInvoicePaymentPaid(event.data.object);
  break;
```

### 2. Created `handleInvoicePaymentPaid` Method

This method:

1. Receives the `invoice_payment` object (which only contains invoice ID)
2. Fetches the **full invoice details** from Stripe
3. Delegates to `handleInvoicePaymentSucceeded` to process the upgrade

```typescript
private async handleInvoicePaymentPaid(invoicePayment: any): Promise<void> {
  this.logger.log(
    `✅ [invoice_payment.paid] 🎉 PAYMENT CONFIRMED via invoice_payment event`
  );

  // Fetch full invoice from Stripe
  const invoice = await this.stripeService.getInvoice(invoicePayment.invoice);

  if (!invoice) {
    this.logger.error(
      `[invoice_payment.paid] Could not fetch invoice ${invoicePayment.invoice} from Stripe`
    );
    return;
  }

  // Process the invoice the same way as invoice.payment_succeeded
  await this.handleInvoicePaymentSucceeded(invoice);
}
```

### 3. Added `getInvoice` Method to StripeService

**File**: `src/common/services/stripe.service.ts`

```typescript
async getInvoice(invoiceId: string): Promise<Stripe.Invoice> {
  try {
    const invoice = await this.stripe.invoices.retrieve(invoiceId);
    return invoice;
  } catch (error) {
    this.logger.error(
      "Failed to retrieve Stripe invoice:",
      error.message
    );
    throw error;
  }
}
```

---

## 🔄 Processing Flow

### Before Fix

```
invoice_payment.paid webhook received
    ↓
No handler → Event ignored ❌
    ↓
Database not updated
```

### After Fix

```
invoice_payment.paid webhook received
    ↓
handleInvoicePaymentPaid() called
    ↓
Fetch full invoice from Stripe
    ↓
handleInvoicePaymentSucceeded() called
    ↓
Extract subscription ID from invoice.parent.subscription_details.subscription
    ↓
Update subscription in database
    ↓
Reset quota based on new plan limits ✅
```

---

## 🎯 What Gets Updated

When `invoice_payment.paid` is processed, it triggers the same logic as `invoice.payment_succeeded`:

### For Upgrades (subscription_update)

- ✅ Update `price_id` to new plan
- ✅ Update `price` to new amount
- ✅ Update `current_period_start` and `current_period_end`
- ✅ Update `latest_invoice`
- ✅ Clear `previous_subscription`
- ✅ Reset quota to new plan limits

### For Renewals (subscription_cycle)

- ✅ Update billing period dates
- ✅ Update `latest_invoice`
- ✅ Reset quota for new billing cycle
- ✅ Apply scheduled downgrades if any

---

## 🔍 Why Two Different Event Types?

Stripe may send different webhook events depending on:

- **API Version**: Newer Stripe API versions use `invoice_payment.paid`
- **Webhook Configuration**: Which events you've enabled in Stripe Dashboard
- **Payment Method**: Some payment methods trigger different events

The fix ensures **both event types are supported**, making the system more robust.

---

## 📋 Testing

To test the fix:

1. **Trigger an upgrade** in your application
2. **Check Stripe Dashboard** → Webhooks → Recent events
3. Look for either:
   - `invoice.payment_succeeded` ✅
   - `invoice_payment.paid` ✅
4. Verify database is updated with:
   - New `price_id`
   - New `price`
   - Updated `latest_invoice`
   - Reset quota

---

## ❓ Do We Need Both Event Handlers?

### Yes! Both are required.

**Why?**

1. **Different Stripe API versions** send different events:
   - Legacy API → `invoice.payment_succeeded`
   - API 2025-08-27.basil+ → `invoice_payment.paid`

2. **Different webhook configurations** - some accounts have one enabled, some have both

3. **They share the same processing logic**:
   - `invoice_payment.paid` fetches the full invoice, then calls `handleInvoicePaymentSucceeded()`
   - `invoice.payment_succeeded` calls `handleInvoicePaymentSucceeded()` directly
   - All business logic (upgrades, downgrades, quota resets) is in one place

**Event Flow:**

```
invoice_payment.paid ──→ Fetch Invoice ──┐
                                         ├──→ handleInvoicePaymentSucceeded()
invoice.payment_succeeded ───────────────┘         (Core Processing)
```

### ⚠️ Important

- **DO NOT remove either handler**
- Removing one will break subscriptions for users on that API version
- Both handlers are lightweight - they delegate to the same core logic

---

## 🚀 Result

Now the system handles **both** webhook event types:

- ✅ `invoice.payment_succeeded` (legacy/common event)
- ✅ `invoice_payment.paid` (newer API version event)

This ensures that subscription upgrades, downgrades, and renewals are **always processed correctly**, regardless of which webhook event Stripe sends! 🎉
