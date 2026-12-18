# How to Add New Payment Method - Complete Guide

**Date:** October 8, 2025  
**Status:** ✅ Complete

---

## 🎯 **The Complete Flow (Backend + Frontend)**

### **Summary**

Your API is ALREADY complete! The `/subscription/payment-methods/setup-intent` endpoint is what adds new cards. Here's the full flow:

---

## 📝 **Step-by-Step: Adding a New Card**

### **Step 1: Frontend - Get Setup Intent from Backend**

```typescript
// Call your backend API
const response = await fetch(
  "http://localhost:3000/subscription/payment-methods/setup-intent",
  {
    method: "POST",
    headers: {
      Authorization: `Bearer ${userToken}`,
      "Content-Type": "application/json",
    },
  }
);

const data = await response.json();
const clientSecret = data.data.client_secret;
// Example: "seti_1234567890_secret_abcdefghijklmnop"
```

### **Step 2: Frontend - Use Stripe.js to Collect Card**

```typescript
import { loadStripe } from "@stripe/stripe-js";

// Initialize Stripe
const stripe = await loadStripe("pk_test_YOUR_PUBLISHABLE_KEY");

// Create Stripe CardElement (secure input field)
const cardElement = elements.create("card");
cardElement.mount("#card-element");

// When user submits the form
const { setupIntent, error } = await stripe.confirmCardSetup(clientSecret, {
  payment_method: {
    card: cardElement,
    billing_details: {
      name: "John Doe",
      email: "john@example.com",
    },
  },
});

if (error) {
  // Show error to user
  console.error(error.message);
} else {
  // ✅ SUCCESS! Card is now added and saved!
  console.log("Card added:", setupIntent.payment_method);

  // The payment method is NOW:
  // ✅ Created in Stripe
  // ✅ Attached to the customer automatically
  // ✅ Webhook fired (payment_method.attached)
  // ✅ Saved to your database

  // Refresh payment methods list
  fetchPaymentMethods();
}
```

### **Step 3: Backend - Webhook Automatically Saves to Database**

```typescript
// This happens automatically via webhook
// webhook.controller.ts handles: payment_method.attached

// Webhook receives the event
→ Calls: subscriptionService.syncPaymentMethodFromWebhook()
→ Saves to PaymentMethod collection in MongoDB
→ Updates user's payment_methods list
```

---

## ✅ **Your API is Complete!**

### **Available Endpoints:**

| Endpoint                                             | Purpose            | Frontend Action    |
| ---------------------------------------------------- | ------------------ | ------------------ |
| `POST /subscription/payment-methods/setup-intent`    | **Add new card**   | Use with Stripe.js |
| `POST /subscription/payment-methods/attach`          | Attach existing PM | Rarely used        |
| `GET /subscription/payment-methods`                  | List all cards     | Display cards      |
| `POST /subscription/payment-methods/:id/set-default` | Set default card   | Change default     |
| `DELETE /subscription/payment-methods/:id`           | Remove card        | Delete card        |

---

## 🔥 **Complete React/TypeScript Example**

### **Full Working Component**

```typescript
import React, { useState, useEffect } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';

const stripePromise = loadStripe('pk_test_YOUR_KEY');

// ==================== Add Card Form ====================
function AddCardForm({ onSuccess }: { onSuccess: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = localStorage.getItem('auth_token');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!stripe || !elements) return;

    setLoading(true);
    setError(null);

    try {
      // STEP 1: Get setup intent from your backend
      const response = await fetch('/subscription/payment-methods/setup-intent', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      const { data } = await response.json();
      const clientSecret = data.client_secret;

      // STEP 2: Confirm setup intent with Stripe.js
      // This sends card details DIRECTLY to Stripe (never touches your server)
      const { setupIntent, error: stripeError } = await stripe.confirmCardSetup(
        clientSecret,
        {
          payment_method: {
            card: elements.getElement(CardElement)!,
            billing_details: {
              name: document.getElementById('cardholder-name')?.value || '',
            }
          }
        }
      );

      if (stripeError) {
        setError(stripeError.message!);
      } else {
        // ✅ SUCCESS! Card is automatically:
        // - Created in Stripe
        // - Attached to customer
        // - Saved to your database (via webhook)
        console.log('✅ Card added successfully!', setupIntent.payment_method);
        alert('Card added successfully!');
        onSuccess(); // Refresh the list
      }
    } catch (err: any) {
      setError(err.message || 'Failed to add card');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium mb-2">
          Cardholder Name
        </label>
        <input
          id="cardholder-name"
          type="text"
          placeholder="John Doe"
          className="w-full px-3 py-2 border rounded"
          required
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">
          Card Information
        </label>
        <div className="p-3 border rounded bg-white">
          <CardElement
            options={{
              style: {
                base: {
                  fontSize: '16px',
                  color: '#424770',
                  '::placeholder': {
                    color: '#aab7c4',
                  },
                },
                invalid: {
                  color: '#9e2146',
                },
              },
            }}
          />
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded text-red-700">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={!stripe || loading}
        className="w-full px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {loading ? 'Adding Card...' : 'Add Card'}
      </button>

      <p className="text-xs text-gray-500 text-center">
        Your card details are securely handled by Stripe. We never see your full card number.
      </p>
    </form>
  );
}

// ==================== List Cards ====================
function PaymentMethodsList() {
  const [cards, setCards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddCard, setShowAddCard] = useState(false);
  const token = localStorage.getItem('auth_token');

  const fetchCards = async () => {
    try {
      const response = await fetch('/subscription/payment-methods', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const { data } = await response.json();
      setCards(data.payment_methods);
    } catch (error) {
      console.error('Failed to fetch cards:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCards();
  }, []);

  const setDefault = async (cardId: string) => {
    try {
      await fetch(`/subscription/payment-methods/${cardId}/set-default`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      fetchCards();
      alert('Default card updated!');
    } catch (error) {
      alert('Failed to update default card');
    }
  };

  const removeCard = async (cardId: string) => {
    if (!confirm('Remove this card?')) return;

    try {
      const response = await fetch(`/subscription/payment-methods/${cardId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (response.ok) {
        fetchCards();
        alert('Card removed!');
      } else {
        const data = await response.json();
        alert(data.message);
      }
    } catch (error) {
      alert('Failed to remove card');
    }
  };

  if (loading) return <div>Loading...</div>;

  return (
    <div className="max-w-2xl mx-auto p-6">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-bold">Payment Methods</h2>
        <button
          onClick={() => setShowAddCard(!showAddCard)}
          className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          {showAddCard ? 'Cancel' : 'Add New Card'}
        </button>
      </div>

      {showAddCard && (
        <div className="mb-6 p-6 bg-gray-50 border rounded-lg">
          <h3 className="text-lg font-semibold mb-4">Add New Card</h3>
          <Elements stripe={stripePromise}>
            <AddCardForm onSuccess={() => {
              setShowAddCard(false);
              fetchCards();
            }} />
          </Elements>
        </div>
      )}

      <div className="space-y-3">
        {cards.length === 0 ? (
          <p className="text-gray-500 text-center py-8">No cards saved</p>
        ) : (
          cards.map(card => (
            <div key={card.id} className="flex items-center justify-between p-4 bg-white border rounded-lg hover:shadow-md transition">
              <div className="flex items-center gap-4">
                <div className="text-3xl">
                  {card.card?.brand === 'visa' && '💳'}
                  {card.card?.brand === 'mastercard' && '💳'}
                  {card.card?.brand === 'amex' && '💳'}
                </div>
                <div>
                  <p className="font-medium capitalize">
                    {card.card?.brand} •••• {card.card?.last4}
                  </p>
                  <p className="text-sm text-gray-500">
                    Expires {card.card?.exp_month}/{card.card?.exp_year}
                  </p>
                  {card.is_default && (
                    <span className="inline-block mt-1 px-2 py-0.5 text-xs bg-green-100 text-green-800 rounded">
                      Default
                    </span>
                  )}
                </div>
              </div>

              <div className="flex gap-2">
                {!card.is_default && (
                  <button
                    onClick={() => setDefault(card.id)}
                    className="px-3 py-1 text-sm border rounded hover:bg-gray-50"
                  >
                    Set Default
                  </button>
                )}
                <button
                  onClick={() => removeCard(card.id)}
                  disabled={card.is_default}
                  className="px-3 py-1 text-sm text-red-600 border border-red-600 rounded hover:bg-red-50 disabled:opacity-50"
                  title={card.is_default ? 'Cannot remove default card' : ''}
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

## 🔒 **Why This is the ONLY Secure Way**

### **❌ NEVER Do This (Security Risk)**

```typescript
// ❌ BAD - Sending card details to your backend
POST /subscription/payment-methods/add
{
  "card_number": "4242424242424242",  // ❌ NEVER!
  "exp_month": 12,
  "exp_year": 2025,
  "cvc": "123"
}
```

**Why NOT:**

- ❌ Requires PCI DSS compliance (costs $50k-$200k/year)
- ❌ Major security risk if breached
- ❌ Legal liability
- ❌ Not allowed by Stripe TOS

### **✅ Correct Way (What We Built)**

```typescript
// ✅ GOOD - Card details go directly to Stripe
// Step 1: Backend
POST /subscription/payment-methods/setup-intent
→ Returns client_secret

// Step 2: Frontend with Stripe.js
stripe.confirmCardSetup(client_secret, { payment_method: { card } })
→ Card goes directly to Stripe (never touches your server)
→ Stripe creates payment method
→ Stripe attaches to customer automatically
→ Webhook saves to your database
```

**Benefits:**

- ✅ PCI compliant automatically
- ✅ No security risk
- ✅ No legal liability
- ✅ Card details never touch your server

---

## 📋 **Complete API Flow Diagram**

```
┌─────────────┐
│  Frontend   │
└──────┬──────┘
       │
       │ 1. POST /subscription/payment-methods/setup-intent
       ▼
┌─────────────┐
│Your Backend │
└──────┬──────┘
       │
       │ 2. Returns client_secret
       ▼
┌─────────────┐
│  Frontend   │
└──────┬──────┘
       │
       │ 3. stripe.confirmCardSetup(client_secret, {card})
       │    (Card details go DIRECTLY to Stripe)
       ▼
┌─────────────┐
│   Stripe    │
└──────┬──────┘
       │
       │ 4a. Creates payment method: pm_123
       │ 4b. Attaches to customer automatically
       │ 4c. Sends webhook: payment_method.attached
       │
       ▼
┌─────────────┐
│Your Backend │ ← Webhook handler
└──────┬──────┘
       │
       │ 5. Saves to PaymentMethod collection in MongoDB
       │    with all card details (brand, last4, exp, etc.)
       ▼
┌─────────────┐
│  Database   │ ✅ Card is now saved!
└─────────────┘
```

---

## 🎨 **Frontend Implementation Options**

### **Option 1: React with Stripe Elements (Recommended)**

```bash
npm install @stripe/stripe-js @stripe/react-stripe-js
```

```typescript
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';

const stripePromise = loadStripe('pk_test_YOUR_KEY');

function AddCardPage() {
  return (
    <Elements stripe={stripePromise}>
      <AddCardForm />
    </Elements>
  );
}
```

### **Option 2: Vanilla JavaScript with Stripe.js**

```html
<!-- Include Stripe.js -->
<script src="https://js.stripe.com/v3/"></script>

<form id="payment-form">
  <div id="card-element"></div>
  <button id="submit">Add Card</button>
  <div id="card-errors"></div>
</form>

<script>
  const stripe = Stripe("pk_test_YOUR_KEY");
  const elements = stripe.elements();
  const cardElement = elements.create("card");
  cardElement.mount("#card-element");

  document
    .getElementById("payment-form")
    .addEventListener("submit", async (e) => {
      e.preventDefault();

      // Step 1: Get setup intent
      const response = await fetch(
        "/subscription/payment-methods/setup-intent",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );
      const { data } = await response.json();

      // Step 2: Confirm with card
      const { setupIntent, error } = await stripe.confirmCardSetup(
        data.client_secret,
        {
          payment_method: {
            card: cardElement,
          },
        }
      );

      if (error) {
        document.getElementById("card-errors").textContent = error.message;
      } else {
        alert("Card added successfully!");
        window.location.reload();
      }
    });
</script>
```

### **Option 3: Vue.js with Stripe Elements**

```bash
npm install @stripe/stripe-js vue-stripe-elements-plus
```

```vue
<template>
  <div>
    <StripeElement
      ref="cardElement"
      :pk="publishableKey"
      @token="handleToken"
    />
    <button @click="addCard">Add Card</button>
  </div>
</template>

<script>
export default {
  data() {
    return {
      publishableKey: "pk_test_YOUR_KEY",
      clientSecret: null,
    };
  },
  methods: {
    async addCard() {
      // Get setup intent
      const response = await fetch(
        "/subscription/payment-methods/setup-intent",
        {
          method: "POST",
          headers: { Authorization: `Bearer ${this.token}` },
        }
      );
      const { data } = await response.json();

      // Confirm with Stripe
      const { setupIntent, error } =
        await this.$refs.cardElement.confirmCardSetup(data.client_secret);

      if (!error) {
        alert("Card added!");
      }
    },
  },
};
</script>
```

---

## 📝 **Alternative: Attach Endpoint (Advanced)**

The attach endpoint is for when you ALREADY have a payment method ID (rare use case):

### **When to Use:**

1. Payment method created outside your app
2. Migration from another system
3. Admin manually creating payment methods

### **API:**

```typescript
POST /subscription/payment-methods/attach
{
  "payment_method_id": "pm_1234567890",
  "set_as_default": true
}
```

**Response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Payment method added successfully and set as default",
  "data": {
    "message": "Payment method added successfully and set as default",
    "payment_method": {
      "id": "pm_1234567890",
      "type": "card",
      "card": {
        "brand": "visa",
        "last4": "4242",
        "exp_month": 12,
        "exp_year": 2025
      },
      "is_default": true
    }
  },
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

---

## 🧪 **Testing with Stripe Test Cards**

### **Test Card Numbers:**

```
✅ Successful card:    4242 4242 4242 4242
❌ Declined card:      4000 0000 0000 0002
⚠️  Requires 3D Secure: 4000 0027 6000 3184
💳 Expired card:       4000 0000 0000 0069
```

**Fill in:**

- CVC: Any 3 digits (e.g., `123`)
- Expiration: Any future date (e.g., `12/26`)

### **Testing Flow:**

1. **Start your backend**

   ```bash
   npm run start:dev
   ```

2. **Test setup intent endpoint**

   ```bash
   curl -X POST http://localhost:3000/subscription/payment-methods/setup-intent \
     -H "Authorization: Bearer YOUR_JWT_TOKEN"

   # Should return client_secret
   ```

3. **Test in frontend** with Stripe.js
4. **Check database** - Payment method should be saved
   ```javascript
   db.paymentmethods.find({ user_id: "YOUR_USER_ID" });
   ```

---

## ✅ **What Happens Behind the Scenes**

### **When You Call Setup Intent:**

1. **Your Backend:**
   - Creates Stripe Setup Intent
   - Returns `client_secret`

2. **Frontend (Stripe.js):**
   - Collects card details securely
   - Sends to Stripe (not your server!)
   - Confirms setup intent

3. **Stripe:**
   - Validates card
   - Creates payment method: `pm_123`
   - Attaches to customer automatically
   - Sends webhook to your backend

4. **Your Backend (Webhook):**
   - Receives `payment_method.attached` event
   - Saves to `PaymentMethod` collection
   - Stores all card details (brand, last4, exp, etc.)
   - Updates `User.default_payment_method_id`

5. **Database:**
   ```javascript
   // PaymentMethod collection
   {
     _id: ObjectId("..."),
     stripe_payment_method_id: "pm_123",
     user_id: ObjectId("..."),
     stripe_customer_id: "cus_abc",
     type: "card",
     card: {
       brand: "visa",
       last4: "4242",
       exp_month: 12,
       exp_year: 2025,
       fingerprint: "abc123",
       funding: "credit",
       country: "US"
     },
     billing_details: { ... },
     is_default: false,
     is_active: true,
     created_at: "2025-10-08T12:00:00Z"
   }
   ```

---

## 📊 **Database Storage**

### **PaymentMethod Collection**

All payment methods are stored in the separate `paymentmethods` collection with:

✅ **Card Details:**

- brand (visa, mastercard, amex)
- last4 digits
- expiration month/year
- fingerprint (unique identifier)
- funding type (credit, debit, prepaid)
- country

✅ **Billing Details:**

- name
- email
- phone
- address (line1, line2, city, state, postal_code, country)

✅ **Metadata:**

- is_default flag
- is_active flag (for soft delete)
- stripe_created_at
- user_id reference
- stripe_customer_id

### **User Collection**

User has quick reference field:

```javascript
{
  stripe_customer_id: "cus_abc123",
  default_payment_method_id: "pm_123"  // Quick lookup
}
```

---

## 🔄 **How Payment Methods Are Used**

### **For Upgrades/Downgrades:**

When user upgrades or downgrades, Stripe automatically uses their **default payment method** stored in Stripe. Your database has a copy for display purposes.

```typescript
// Upgrade subscription
POST /subscription/upgrade
{
  "price_id": "price_premium"
}

// Behind the scenes:
// 1. Stripe uses user's default payment method from invoice_settings
// 2. Your database has this info for display: user.default_payment_method_id
// 3. Proration invoice is charged to that card
```

### **For Renewals:**

Stripe automatically charges the default payment method on renewal.

---

## 🎯 **Summary**

### **Your Complete API for Adding Cards:**

1. **`POST /subscription/payment-methods/setup-intent`** ← THIS IS THE API FOR ADDING NEW CARDS
   - Creates setup intent
   - Returns client_secret
   - Use with Stripe.js on frontend

2. **`POST /subscription/payment-methods/attach`** ← OPTIONAL (for advanced use)
   - Attaches existing payment method
   - Rarely needed

3. **Webhook: `payment_method.attached`** ← AUTOMATIC
   - Saves to database automatically
   - No action needed

### **The Flow:**

```
Backend creates setup intent
→ Frontend uses Stripe.js with card details
→ Stripe creates + attaches payment method
→ Webhook saves to your database
→ ✅ DONE!
```

---

**Status:** ✅ Complete - API is ready for adding cards!  
**Security:** ✅ PCI Compliant - card details never touch your server  
**Database:** ✅ All card info saved automatically via webhooks

The setup intent endpoint IS your API for adding new cards! It just requires Stripe.js on the frontend for security.
