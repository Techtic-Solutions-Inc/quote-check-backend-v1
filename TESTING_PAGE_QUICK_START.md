# Testing Page - Quick Start

**URL:** `http://localhost:5000/subscription-payment-test.html`

---

## ⚡ **Quick Setup (3 Steps)**

### **Step 1: Start Server**

```bash
npm run start:dev
```

Wait for: `🧪 Test page at: http://localhost:5000/subscription-payment-test.html`

### **Step 2: Open Test Page**

Open browser: **http://localhost:5000/subscription-payment-test.html**

### **Step 3: Configure (Already Pre-filled!)**

The page is pre-configured with:

✅ **API Base URL:** `http://localhost:5000/api` (includes `/api` prefix)  
⚠️ **JWT Token:** [You need to add this]  
⚠️ **Stripe Key:** [You need to add this]

**Click "Save Configuration"**

---

## 🔑 **How to Get JWT Token**

### **Option 1: Login via API**

```bash
# Login
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "your@email.com",
    "password": "yourpassword"
  }'

# Copy the token from response
```

### **Option 2: From Swagger**

1. Go to: `http://localhost:5000/api/docs`
2. Click **Authorize** button
3. Login and get token
4. Copy and paste into test page

---

## 🎨 **Stripe Publishable Key**

Get from your Stripe Dashboard:

1. Go to: https://dashboard.stripe.com/test/apikeys
2. Copy **Publishable key** (starts with `pk_test_...`)
3. Paste into test page

---

## 🧪 **Test Card**

Use this for all tests:

```
Card Number: 4242 4242 4242 4242
CVC:         123
Expiration:  12/26
Name:        Test User
```

---

## ✅ **Quick Test Checklist**

1. [ ] Configure API URL: `http://localhost:5000/api`
2. [ ] Add JWT token
3. [ ] Add Stripe key
4. [ ] Click "Save Configuration"
5. [ ] Click "Get Current Subscription" - Should work ✅
6. [ ] Click "Get All Plans" - Should show plans ✅
7. [ ] Click "Refresh Payment Methods" - Should show cards ✅
8. [ ] Add test card (4242...) - Should add successfully ✅

---

## ⚠️ **Common Issues**

### **Error: "Cannot GET /subscription/current"**

**Cause:** Missing `/api` prefix in API Base URL

**Fix:**

1. Go to Configuration section
2. Change API Base URL to: `http://localhost:5000/api`
3. Click "Save Configuration"
4. Try again ✅

### **Error: "Please set JWT token"**

**Cause:** No JWT token configured

**Fix:**

1. Login via API or Swagger
2. Copy JWT token
3. Paste in "JWT Token" field
4. Click "Save Configuration"

### **Error: "Stripe is not defined"**

**Cause:** No Stripe publishable key

**Fix:**

1. Get key from Stripe dashboard
2. Paste in "Stripe Publishable Key" field
3. Click "Save Configuration"
4. Page should show "✅ Stripe initialized successfully"

---

## 🚀 **Ready to Test!**

Once configured, you can:

✅ Add cards  
✅ Set default payment method  
✅ Remove cards  
✅ Upgrade/downgrade subscription  
✅ Cancel/reactivate subscription  
✅ See all responses in real-time

**Everything saves to database automatically!**

---

**URL:** http://localhost:5000/subscription-payment-test.html  
**API Prefix:** `/api` (Important!)  
**Test Card:** 4242 4242 4242 4242
