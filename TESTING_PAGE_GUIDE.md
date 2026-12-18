# Testing Page Quick Start Guide

**File:** `static/subscription-payment-test.html`  
**Date:** October 8, 2025  
**Status:** ✅ Ready to Use

---

## 🚀 Quick Start

### **Step 1: Open the Test Page**

```bash
# Option 1: Open directly in browser
open static/subscription-payment-test.html

# Option 2: Or navigate to
http://localhost:3000/subscription-payment-test.html
```

### **Step 2: Configure Settings**

In the **Configuration** section, fill in:

1. **API Base URL:** `http://localhost:3000/api`
2. **JWT Token:** Your authentication token (get from login)
3. **Stripe Publishable Key:** `pk_test_...` (from your Stripe dashboard)
4. Click **Save Configuration**

### **Step 3: Test Features**

Now you can test everything with one click!

---

## 🎯 **Available Features**

### **1. Subscription Management**

✅ **Get Current Subscription**

- Shows your active subscription details
- Displays current plan, price, period

✅ **Get Available Plans**

- Lists all active plans
- Shows price_id for upgrade/downgrade

✅ **Upgrade Subscription**

- Enter higher-priced plan's price_id
- Applies immediate proration
- Charges difference immediately

✅ **Downgrade Subscription**

- Enter lower-priced plan's price_id
- Takes effect at period end
- No immediate charge

✅ **Cancel Subscription**

- Choose immediate or at-period-end
- Add optional reason
- Tracks cancellation reason

✅ **Reactivate Subscription**

- Undo scheduled cancellation
- One-click reactivation

### **2. Payment Method Management**

✅ **List Payment Methods**

- Shows all saved cards
- Indicates default card
- Displays card brand, last4, expiry

✅ **Add New Card**

- Secure Stripe.js integration
- Test cards provided
- Automatically saved to database

✅ **Set Default Card**

- Click "Set Default" button
- Updates immediately
- Used for future payments

✅ **Remove Card**

- Click "Remove" button
- Cannot remove default (must set another first)
- Soft deleted in database

---

## 🧪 **Testing Workflow**

### **Complete Test Flow:**

#### **1. Initial Setup**

```
1. Configure API URL, JWT token, Stripe key
2. Click "Save Configuration"
3. Page auto-loads current subscription and payment methods
```

#### **2. Test Payment Methods**

```
1. Click "Add New Card"
2. Use test card: 4242 4242 4242 4242
3. CVC: 123, Exp: 12/26, ZIP: 12345
4. Name: Test User
5. Click "Add Card"
6. Wait 2 seconds for webhook
7. Card appears in list ✅
```

#### **3. Test Upgrade**

```
1. Click "Get All Plans" to see available plans
2. Copy a higher-priced plan's price_id
3. Paste into "Upgrade Subscription" > "New Price ID"
4. Click "Upgrade Subscription"
5. See success message with updated subscription ✅
6. Check that previous_subscription is populated
```

#### **4. Test Downgrade**

```
1. Get current subscription price
2. Find a lower-priced plan
3. Paste price_id into "Downgrade" field
4. Click "Downgrade Subscription"
5. See message: "Change will take effect at period end" ✅
```

#### **5. Test Cancel & Reactivate**

```
1. Select "At Period End" cancellation
2. Add reason: "Just testing"
3. Click "Cancel Subscription"
4. See confirmation ✅
5. Click "Reactivate Subscription"
6. See subscription reactivated ✅
```

---

## 💳 **Stripe Test Cards**

### **Test Different Scenarios:**

```
✅ Success:              4242 4242 4242 4242
❌ Declined:             4000 0000 0000 0002
💳 Expired:              4000 0000 0000 0069
💰 Insufficient Funds:   4000 0000 0000 9995
🔒 3D Secure Required:   4000 0027 6000 3184
```

**For all cards:**

- **CVC:** Any 3 digits (e.g., `123`)
- **Expiration:** Any future date (e.g., `12/26`)
- **ZIP:** Any 5 digits (e.g., `12345`)

---

## 📊 **What Gets Logged**

The **Response Log** section shows:

- ✅ All successful API calls
- ❌ All errors
- 🕐 Timestamps
- 📝 Full request/response data

This helps you:

- Debug issues
- See exact API responses
- Track what happened
- Copy response data

---

## 🔍 **Troubleshooting**

### **Issue: "Please set JWT token"**

**Solution:**

1. Login to your app via API
2. Copy the JWT token from response
3. Paste into "JWT Token" field
4. Click "Save Configuration"

### **Issue: "Stripe is not defined"**

**Solution:**

1. Make sure you entered Stripe publishable key
2. Key should start with `pk_test_` (test mode) or `pk_live_` (live mode)
3. Click "Save Configuration"
4. Page should show "✅ Stripe initialized successfully"

### **Issue: Card not appearing after adding**

**Solution:**

1. Wait 2-3 seconds (webhook processing time)
2. Click "Refresh Payment Methods"
3. Check your backend logs for webhook events
4. Verify webhook endpoint is configured in Stripe dashboard

### **Issue: "Invalid price ID" on upgrade/downgrade**

**Solution:**

1. Click "Get All Plans" first
2. Copy the exact `price_id` from response
3. Make sure the plan is ACTIVE
4. For upgrade: new price must be HIGHER
5. For downgrade: new price must be LOWER

### **Issue: "Cannot remove default payment method"**

**Solution:**

1. Add another card first
2. Set the new card as default
3. Now you can remove the old one

---

## 🎨 **Features of the Test Page**

### **1. Beautiful UI**

- Modern gradient design
- Responsive layout
- Card-based sections
- Clear visual feedback

### **2. Easy to Use**

- One-click testing
- Pre-filled examples
- Test cards provided
- Clear error messages

### **3. Complete Coverage**

- All subscription endpoints
- All payment method endpoints
- Full Stripe.js integration
- Real-time response display

### **4. Developer Friendly**

- Response log with timestamps
- JSON formatted responses
- Copy/paste friendly
- Color-coded success/error

---

## 📝 **Testing Checklist**

### **Payment Methods:**

- [ ] Add card with test card 4242
- [ ] Add second card
- [ ] Set second card as default
- [ ] Remove first card
- [ ] Try to remove default (should fail)
- [ ] List payment methods shows correct info

### **Subscription Management:**

- [ ] View current subscription
- [ ] Get all available plans
- [ ] Upgrade to higher plan (immediate charge)
- [ ] Downgrade to lower plan (at period end)
- [ ] Cancel at period end
- [ ] Reactivate subscription
- [ ] Cancel immediately

### **Database Verification:**

- [ ] Check PaymentMethod collection has card data
- [ ] Check User has default_payment_method_id
- [ ] Check Subscription has previous_subscription history
- [ ] Verify is_default flags are correct

---

## 🔗 **API Endpoints Tested**

### **Subscription Endpoints:**

1. `GET /subscription/current`
2. `GET /subscription/plans`
3. `POST /subscription/upgrade`
4. `POST /subscription/downgrade`
5. `POST /subscription/cancel`
6. `POST /subscription/reactivate`

### **Payment Method Endpoints:**

7. `GET /subscription/payment-methods`
8. `POST /subscription/payment-methods/setup-intent`
9. `POST /subscription/payment-methods/:id/set-default`
10. `DELETE /subscription/payment-methods/:id`

---

## 📚 **Related Documentation**

- **[ADD_PAYMENT_METHOD_COMPLETE_FLOW.md](./ADD_PAYMENT_METHOD_COMPLETE_FLOW.md)** - How payment methods work
- **[MANUAL_SUBSCRIPTION_MANAGEMENT_GUIDE.md](./MANUAL_SUBSCRIPTION_MANAGEMENT_GUIDE.md)** - Subscription features
- **[PAYMENT_METHODS_IMPLEMENTATION_GUIDE.md](./PAYMENT_METHODS_IMPLEMENTATION_GUIDE.md)** - Implementation details

---

## ✅ **Summary**

**What You Can Test:**

- ✅ Add new cards with Stripe.js
- ✅ List all payment methods
- ✅ Set default payment method
- ✅ Remove payment methods
- ✅ Upgrade subscriptions
- ✅ Downgrade subscriptions
- ✅ Cancel subscriptions
- ✅ Reactivate subscriptions

**How to Use:**

1. Open `static/subscription-payment-test.html`
2. Configure API URL, JWT, and Stripe key
3. Test all features with one click
4. See real-time responses
5. Verify in database

**Test Cards:** 4242 4242 4242 4242 (or others provided)

---

**Created:** October 8, 2025  
**Status:** ✅ Ready for Testing  
**File:** `static/subscription-payment-test.html`
