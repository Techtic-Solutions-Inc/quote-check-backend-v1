# Payment Methods Management - Implementation Guide

**Date:** October 8, 2025  
**Version:** 1.0  
**Status:** ✅ Complete Implementation

---

## 📋 Overview

This guide documents the full payment methods management system implementation, providing users with complete control over their payment methods without redirecting to Stripe's Customer Portal.

### **What Was Implemented**

✅ List payment methods  
✅ Add new payment method (via Setup Intent)  
✅ Set default payment method  
✅ Remove payment method  
✅ Payment method webhooks  
✅ Proper error handling and validation  
✅ Comprehensive Swagger documentation

---

## 🏗️ Architecture

### **Design Decision: Single Source of Truth**

We fetch payment method data from Stripe in real-time rather than storing it in the database. This approach:

✅ **Eliminates sync issues** - Data is always current  
✅ **Reduces complexity** - No database schema changes needed  
✅ **Ensures consistency** - Stripe is the source of truth  
✅ **Simplifies maintenance** - No sync logic required

---

## 📝 API Endpoints

### **1. List Payment Methods**

**Endpoint:** `GET /subscription/payment-methods`  
**Auth:** Required (JWT)  
**Roles:** `USER`, `VENDOR`

**Description:** Retrieves all saved payment methods for the authenticated user, including card details and indicates which is the default.

**Response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Payment methods retrieved successfully",
  "data": {
    "payment_methods": [
      {
        "id": "pm_1234567890",
        "type": "card",
        "card": {
          "brand": "visa",
          "last4": "4242",
          "exp_month": 12,
          "exp_year": 2025
        },
        "is_default": true
      },
      {
        "id": "pm_0987654321",
        "type": "card",
        "card": {
          "brand": "mastercard",
          "last4": "5555",
          "exp_month": 6,
          "exp_year": 2026
        },
        "is_default": false
      }
    ],
    "default_payment_method_id": "pm_1234567890"
  },
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

**Error Responses:**

```json
{
  "statusCode": 400,
  "message": "No Stripe customer ID found. Please create a subscription first.",
  "error": "Bad Request"
}
```

---

### **2. Create Setup Intent (Add Payment Method)**

**Endpoint:** `POST /subscription/payment-methods/setup-intent`  
**Auth:** Required (JWT)  
**Roles:** `USER`, `VENDOR`

**Description:** Creates a Stripe Setup Intent that can be used with Stripe.js to securely add a new payment method without charging the customer.

**Request Body:** None

**Response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Setup intent created successfully",
  "data": {
    "client_secret": "seti_1234567890_secret_abcdefghijklmnop"
  },
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

**Frontend Usage:**

```typescript
// Step 1: Get setup intent client secret
const response = await fetch("/subscription/payment-methods/setup-intent", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
});
const { data } = await response.json();

// Step 2: Confirm with Stripe.js
const { setupIntent, error } = await stripe.confirmCardSetup(
  data.client_secret,
  {
    payment_method: {
      card: cardElement,
      billing_details: {
        name: "Customer Name",
      },
    },
  }
);

if (error) {
  console.error(error.message);
} else {
  console.log("Card added successfully!");
  // Refresh payment methods list
}
```

---

### **3. Set Default Payment Method**

**Endpoint:** `POST /subscription/payment-methods/:paymentMethodId/set-default`  
**Auth:** Required (JWT)  
**Roles:** `USER`, `VENDOR`

**Description:** Sets the specified payment method as the default for future subscription payments and invoices.

**Parameters:**

- `paymentMethodId` (path) - Stripe Payment Method ID (e.g., `pm_1234567890`)

**Request Body:** None

**Response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Default payment method updated successfully",
  "data": {
    "message": "Default payment method updated successfully"
  },
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

**Error Responses:**

```json
{
  "statusCode": 400,
  "message": "Payment method does not belong to this user",
  "error": "Bad Request"
}
```

---

### **4. Remove Payment Method**

**Endpoint:** `DELETE /subscription/payment-methods/:paymentMethodId`  
**Auth:** Required (JWT)  
**Roles:** `USER`, `VENDOR`

**Description:** Removes the specified payment method from the user's account. Cannot remove the default payment method (must set another as default first).

**Parameters:**

- `paymentMethodId` (path) - Stripe Payment Method ID (e.g., `pm_1234567890`)

**Response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Payment method removed successfully",
  "data": {
    "message": "Payment method removed successfully"
  },
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

**Error Responses:**

```json
{
  "statusCode": 400,
  "message": "Cannot remove default payment method. Please set another payment method as default first.",
  "error": "Bad Request"
}
```

---

## 🔄 Webhook Events

### **Handled Events**

#### **1. `payment_method.attached`**

Triggered when a payment method is attached to a customer.

**Handler Logic:**

```typescript
this.logger.log(
  `Payment method attached: ${paymentMethod.id} to customer: ${paymentMethod.customer}`
);
// Payment method is now in Stripe - no database storage needed
```

#### **2. `payment_method.detached`**

Triggered when a payment method is detached from a customer.

**Handler Logic:**

```typescript
this.logger.log(`Payment method detached: ${paymentMethod.id}`);
// Payment method removed - no database cleanup needed
```

#### **3. `customer.updated`**

Triggered when customer information is updated (including default payment method).

**Handler Logic:**

```typescript
if (customer.invoice_settings?.default_payment_method) {
  this.logger.log(
    `Default payment method updated to: ${customer.invoice_settings.default_payment_method}`
  );
}
```

---

## 💻 Frontend Integration Examples

### **React/TypeScript Example**

```typescript
import React, { useState, useEffect } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';

const stripePromise = loadStripe('pk_test_YOUR_PUBLISHABLE_KEY');

// Component to add new payment method
function AddPaymentMethodForm({ onSuccess }: { onSuccess: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!stripe || !elements) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // Step 1: Create setup intent
      const response = await fetch('/subscription/payment-methods/setup-intent', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        }
      });

      const { data } = await response.json();

      // Step 2: Confirm setup intent with card details
      const { setupIntent, error: stripeError } = await stripe.confirmCardSetup(
        data.client_secret,
        {
          payment_method: {
            card: elements.getElement(CardElement)!,
            billing_details: {
              name: 'Customer Name'
            }
          }
        }
      );

      if (stripeError) {
        setError(stripeError.message!);
      } else {
        console.log('Payment method added:', setupIntent?.payment_method);
        onSuccess();
      }
    } catch (err) {
      setError('Failed to add payment method');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="p-4 border rounded">
        <CardElement options={{
          style: {
            base: {
              fontSize: '16px',
              color: '#424770',
              '::placeholder': {
                color: '#aab7c4',
              },
            },
          },
        }} />
      </div>

      {error && <div className="text-red-600">{error}</div>}

      <button
        type="submit"
        disabled={!stripe || loading}
        className="px-4 py-2 bg-blue-600 text-white rounded disabled:opacity-50"
      >
        {loading ? 'Adding...' : 'Add Payment Method'}
      </button>
    </form>
  );
}

// Component to list and manage payment methods
function PaymentMethodsList() {
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddCard, setShowAddCard] = useState(false);

  const fetchPaymentMethods = async () => {
    try {
      const response = await fetch('/subscription/payment-methods', {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      const { data } = await response.json();
      setPaymentMethods(data.payment_methods);
    } catch (error) {
      console.error('Failed to fetch payment methods:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPaymentMethods();
  }, []);

  const setDefault = async (paymentMethodId: string) => {
    try {
      await fetch(`/subscription/payment-methods/${paymentMethodId}/set-default`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      // Refresh list
      fetchPaymentMethods();
      alert('Default payment method updated!');
    } catch (error) {
      console.error('Failed to set default:', error);
      alert('Failed to update default payment method');
    }
  };

  const remove = async (paymentMethodId: string) => {
    if (!confirm('Are you sure you want to remove this payment method?')) {
      return;
    }

    try {
      const response = await fetch(`/subscription/payment-methods/${paymentMethodId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });

      if (response.ok) {
        fetchPaymentMethods();
        alert('Payment method removed successfully!');
      } else {
        const data = await response.json();
        alert(data.message);
      }
    } catch (error) {
      console.error('Failed to remove payment method:', error);
      alert('Failed to remove payment method');
    }
  };

  if (loading) {
    return <div>Loading payment methods...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">Payment Methods</h2>
        <button
          onClick={() => setShowAddCard(true)}
          className="px-4 py-2 bg-blue-600 text-white rounded"
        >
          Add New Card
        </button>
      </div>

      {showAddCard && (
        <div className="border p-6 rounded-lg bg-gray-50">
          <h3 className="text-lg font-semibold mb-4">Add New Payment Method</h3>
          <Elements stripe={stripePromise}>
            <AddPaymentMethodForm
              onSuccess={() => {
                setShowAddCard(false);
                fetchPaymentMethods();
              }}
            />
          </Elements>
        </div>
      )}

      <div className="space-y-4">
        {paymentMethods.length === 0 ? (
          <p className="text-gray-500">No payment methods saved</p>
        ) : (
          paymentMethods.map((pm) => (
            <div
              key={pm.id}
              className="flex items-center justify-between p-4 border rounded hover:bg-gray-50"
            >
              <div className="flex items-center space-x-4">
                <div className="text-2xl">
                  {pm.card.brand === 'visa' && '💳'}
                  {pm.card.brand === 'mastercard' && '💳'}
                  {pm.card.brand === 'amex' && '💳'}
                </div>
                <div>
                  <p className="font-medium capitalize">
                    {pm.card.brand} •••• {pm.card.last4}
                  </p>
                  <p className="text-sm text-gray-500">
                    Expires {pm.card.exp_month}/{pm.card.exp_year}
                  </p>
                  {pm.is_default && (
                    <span className="inline-block px-2 py-1 text-xs bg-green-100 text-green-800 rounded">
                      Default
                    </span>
                  )}
                </div>
              </div>

              <div className="flex space-x-2">
                {!pm.is_default && (
                  <button
                    onClick={() => setDefault(pm.id)}
                    className="px-3 py-1 text-sm border rounded hover:bg-gray-100"
                  >
                    Set as Default
                  </button>
                )}
                <button
                  onClick={() => remove(pm.id)}
                  disabled={pm.is_default}
                  className="px-3 py-1 text-sm text-red-600 border border-red-600 rounded hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  title={pm.is_default ? 'Cannot remove default payment method' : 'Remove payment method'}
                >
                  Remove
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default PaymentMethodsList;
```

---

## 🔒 Security Features

### **1. Payment Method Ownership Validation**

Every operation validates that the payment method belongs to the user:

```typescript
// Verify payment method belongs to customer
const paymentMethod =
  await this.stripeService.getPaymentMethod(paymentMethodId);

if (paymentMethod.customer !== user.stripe_customer_id) {
  throw new BadRequestException("Payment method does not belong to this user");
}
```

### **2. Default Payment Method Protection**

Cannot remove the default payment method:

```typescript
if (defaultPaymentMethodId === paymentMethodId) {
  throw new BadRequestException(
    "Cannot remove default payment method. Please set another payment method as default first."
  );
}
```

### **3. PCI Compliance**

✅ **Never store raw card numbers** - Only store payment method IDs  
✅ **Use Stripe.js for tokenization** - Card data never touches your server  
✅ **Setup Intents for card collection** - Secure off-session payment method storage  
✅ **Only display last 4 digits** - Minimal card data exposure

---

## 🧪 Testing Guide

### **Test Cards (Stripe Test Mode)**

```
Successful card:        4242 4242 4242 4242
Declined card:          4000 0000 0000 0002
Expired card:           4000 0000 0000 0069
Insufficient funds:     4000 0000 0000 9995
3D Secure required:     4000 0027 6000 3184
```

**Test Details:**

- CVC: Any 3 digits (e.g., `123`)
- Expiration: Any future date (e.g., `12/25`)
- ZIP: Any 5 digits (e.g., `12345`)

### **Testing Flow**

1. **Add Payment Method**

   ```bash
   POST /subscription/payment-methods/setup-intent
   # Use client_secret with Stripe.js
   ```

2. **List Payment Methods**

   ```bash
   GET /subscription/payment-methods
   # Should show newly added card
   ```

3. **Set as Default**

   ```bash
   POST /subscription/payment-methods/pm_123/set-default
   ```

4. **Try to Remove Default** (should fail)

   ```bash
   DELETE /subscription/payment-methods/pm_123
   # Should return error
   ```

5. **Add Another Card & Remove First**

   ```bash
   # Add second card
   POST /subscription/payment-methods/setup-intent

   # Set second as default
   POST /subscription/payment-methods/pm_456/set-default

   # Now can remove first
   DELETE /subscription/payment-methods/pm_123
   ```

### **Webhook Testing**

```bash
# Install Stripe CLI
stripe listen --forward-to localhost:3000/webhooks/stripe

# Trigger events
stripe trigger payment_method.attached
stripe trigger payment_method.detached
stripe trigger customer.updated
```

---

## 📊 API Response Examples

### **Success - List Payment Methods**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Payment methods retrieved successfully",
  "data": {
    "payment_methods": [
      {
        "id": "pm_1OFfKL2eZvKYlo2CXqwJ3d0I",
        "type": "card",
        "card": {
          "brand": "visa",
          "last4": "4242",
          "exp_month": 12,
          "exp_year": 2025
        },
        "is_default": true
      }
    ],
    "default_payment_method_id": "pm_1OFfKL2eZvKYlo2CXqwJ3d0I"
  },
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

### **Error - No Stripe Customer**

```json
{
  "statusCode": 400,
  "message": "No Stripe customer ID found. Please create a subscription first.",
  "error": "Bad Request"
}
```

### **Error - Cannot Remove Default**

```json
{
  "statusCode": 400,
  "message": "Cannot remove default payment method. Please set another payment method as default first.",
  "error": "Bad Request"
}
```

### **Error - Not Owner**

```json
{
  "statusCode": 400,
  "message": "Payment method does not belong to this user",
  "error": "Bad Request"
}
```

---

## 🔧 Troubleshooting

### **Issue: "No Stripe customer ID found"**

**Cause:** User hasn't created a subscription yet

**Solution:** User must have an active or past subscription to manage payment methods

```bash
# Check if user has stripe_customer_id
GET /subscription/current
```

### **Issue: Payment method not appearing**

**Cause:** Card not properly attached to customer

**Solution:**

1. Check Stripe Dashboard → Customers → [Customer ID] → Payment methods
2. Verify setup intent was confirmed successfully
3. Check webhook logs for `payment_method.attached` event

### **Issue: Cannot set as default**

**Cause:** Payment method doesn't belong to customer

**Solution:**

1. Verify payment method ID is correct
2. Check payment method belongs to the right customer
3. Ensure payment method is attached (check Stripe Dashboard)

### **Issue: Setup intent fails**

**Cause:** Various - check Stripe error message

**Common Solutions:**

- Use test card numbers in test mode
- Ensure Stripe.js is loaded correctly
- Check console for JavaScript errors
- Verify publishable key matches environment

---

## 📈 Best Practices

### **1. User Experience**

✅ **Show card icons** - Display brand logos (Visa, Mastercard, etc.)  
✅ **Clear default indicator** - Make it obvious which card will be charged  
✅ **Confirmation dialogs** - Ask before removing payment methods  
✅ **Loading states** - Show spinners during operations  
✅ **Error handling** - Display clear error messages

### **2. Error Messages**

Following user preferences [[memory:7997216]], all error messages are clear and actionable:

```typescript
// Good ✅
"Cannot remove default payment method. Please set another payment method as default first.";

// Bad ❌
"Invalid operation";
```

### **3. Logging**

Comprehensive logging for debugging:

```typescript
this.logger.log(
  `Set default payment method ${paymentMethodId} for user ${userId}`
);
this.logger.error(`Error setting default payment method: ${error.message}`);
```

---

## 🚀 Future Enhancements

### **Phase 1: Display Improvements**

- Add card brand icons/logos
- Show billing address associated with card
- Display creation date of payment method

### **Phase 2: Additional Payment Methods**

- Support for bank accounts (ACH)
- Support for digital wallets (Apple Pay, Google Pay)
- Support for SEPA debit (Europe)

### **Phase 3: Advanced Features**

- Payment method verification
- Card update notifications (for expiring cards)
- Automatic card updater (Stripe feature)
- Payment method preferences per subscription

---

## 📚 Related Documentation

- [Manual Subscription Management Guide](./MANUAL_SUBSCRIPTION_MANAGEMENT_GUIDE.md)
- [Swagger Documentation Improvements](./SWAGGER_DOCUMENTATION_IMPROVEMENTS.md)
- [Subscription Error Debugging Guide](./SUBSCRIPTION_ERROR_DEBUGGING_GUIDE.md)

---

## ✅ Summary

### **What Was Built**

1. **4 API Endpoints**
   - List payment methods
   - Create setup intent
   - Set default payment method
   - Remove payment method

2. **3 Webhook Handlers**
   - payment_method.attached
   - payment_method.detached
   - customer.updated

3. **Complete Validation**
   - Ownership verification
   - Default payment method protection
   - Proper error handling

4. **Full Swagger Documentation**
   - Request/response examples
   - Error scenarios
   - Authentication requirements

### **Benefits**

✅ **No database sync issues** - Stripe is single source of truth  
✅ **Better UX** - In-app payment method management  
✅ **Full control** - No redirect to external portal  
✅ **Secure** - PCI compliant, never store card numbers  
✅ **Well documented** - Comprehensive API docs

---

**Implementation Date:** October 8, 2025  
**Status:** ✅ Complete  
**Linter Errors:** ✅ None  
**Testing:** ⚠️ Pending manual testing  
**Documentation:** ✅ Complete
