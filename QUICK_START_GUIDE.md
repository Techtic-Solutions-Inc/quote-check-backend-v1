# Subscription System - Quick Start Guide

## Prerequisites

1. **Stripe Account** - Sign up at https://stripe.com
2. **Stripe CLI** - Install: `npm install -g stripe`
3. **MongoDB** - Running and accessible
4. **Node.js** - Version 16 or higher

## Setup Steps

### 1. Configure Environment Variables

Create/update `.env` file:

```bash
# Stripe Configuration
STRIPE_SECRET_KEY=sk_test_your_key_here
STRIPE_WEBHOOK_SECRET=whsec_your_webhook_secret_here

# Database
MONGODB_URI=mongodb://localhost:27017/quote-check

# Server
PORT=3000

# JWT
JWT_SECRET=your-jwt-secret
```

### 2. Start Stripe CLI

```bash
# Login to Stripe
stripe login

# Forward webhooks to your local server
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

Copy the webhook signing secret from the output and add it to your `.env` file.

### 3. Enable Stripe Customer Portal

1. Go to: https://dashboard.stripe.com/test/settings/billing/portal
2. Click "Activate test link"
3. Configure features:
   - ✅ Enable subscription cancellation
   - ✅ Enable subscription updates
   - ✅ Enable payment method updates
   - ✅ Enable invoice history

### 4. Create Database Indexes

```javascript
// In MongoDB shell or Compass:
use quote-check

db.subscriptions.createIndex({ "sub_id": 1 }, { unique: true });
db.subscriptions.createIndex({ "user_id": 1, "status": 1 });
db.subscriptions.createIndex({ "user_id": 1, "price_id": 1 });
```

### 5. Seed Plans (Optional)

If you don't have plans yet, run the seeder:

```bash
npm run seed
```

## Testing the System

### 1. Get JWT Token

**Option A: Register a new user**

```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "Test123!@#",
    "confirm_password": "Test123!@#",
    "first_name": "Test",
    "last_name": "User",
    "phone_number": "1234567890",
    "country_code": "+1"
  }'
```

**Option B: Login with existing user**

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "Test123!@#"
  }'
```

Copy the `access_token` from the response.

### 2. Open Test Page

```
http://localhost:3000/static/subscription-test.html
```

### 3. Test Workflow

1. **Enter JWT Token** - Paste the token from step 1
2. **Test Authentication** - Click "Test Authentication" button
3. **Load Plans** - Click "Load Available Plans"
4. **Create Subscription** - Select a plan and create checkout session
5. **Complete Payment** - Use test card: `4242 4242 4242 4242`
6. **Verify Subscription** - Click "Get Current Subscription"
7. **Manage Subscription** - Click "Open Customer Portal"

## API Endpoints Reference

### Public Endpoints

- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user

### User Endpoints (Requires JWT)

- `GET /api/subscription/plans` - Get available plans
- `POST /api/subscription/checkout/:priceId` - Create checkout session
- `GET /api/subscription/current` - Get current subscription
- `POST /api/subscription/customer-portal` - Open Customer Portal

### Admin Endpoints (Requires Admin JWT)

- `POST /api/admin/subscription-plans` - Create plan
- `GET /api/admin/subscription-plans` - List all plans
- `PATCH /api/admin/subscription-plans/:id` - Update plan
- `DELETE /api/admin/subscription-plans/:id` - Delete plan

### Webhook Endpoint

- `POST /api/webhooks/stripe` - Stripe webhook handler

## Common Test Cards

```
Success: 4242 4242 4242 4242
Decline: 4000 0000 0000 0002
Insufficient Funds: 4000 0000 0000 9995

Expiry: Any future date
CVC: Any 3 digits
ZIP: Any 5 digits
```

## Troubleshooting

### "Authentication failed"

- Check if token is entered
- Verify token hasn't expired (15 min default)
- Ensure server is running on correct port

### "Error loading plans"

- Check if plans exist in database
- Run seeder if needed: `npm run seed`
- Verify JWT token is valid

### "Webhooks not received"

- Check Stripe CLI is running
- Verify webhook URL: `localhost:3000/api/webhooks/stripe`
- Check server logs for webhook events

### "Customer Portal error"

- Enable portal in Stripe Dashboard
- Ensure user has active subscription
- Verify Stripe customer ID exists

## Workflow Summary

### New Subscription

```
1. User registers → Gets free plan automatically
2. User wants paid plan → Clicks upgrade
3. Frontend creates checkout session
4. User completes payment
5. Webhook creates subscription in database
6. User has active paid subscription
```

### Manage Subscription

```
1. User has active subscription
2. User clicks "Manage Subscription"
3. Frontend opens Customer Portal
4. User makes changes (upgrade/downgrade/cancel)
5. Stripe processes changes
6. Webhooks sync to database
7. User returns to app
```

## Key Features

- ✅ **No Duplicate Subscriptions** - Unique constraints and validation
- ✅ **UTC Timestamps** - Consistent date handling
- ✅ **Webhook Integration** - Automatic synchronization
- ✅ **Customer Portal** - Professional subscription management
- ✅ **Proration Support** - Fair billing for mid-cycle changes
- ✅ **Error Handling** - Comprehensive validation and logging

## Support

For issues or questions:

1. Check server logs for detailed error messages
2. Review webhook events in Stripe Dashboard
3. Check database for subscription entries
4. Review documentation files in project root

## Documentation Files

- `SUBSCRIPTION_MANAGEMENT_FLOW.md` - Complete flow documentation
- `STRIPE_CUSTOMER_PORTAL.md` - Customer Portal guide
- `DUPLICATE_SUBSCRIPTION_FIX.md` - Duplicate prevention
- `SUBSCRIPTION_FIXES_SUMMARY.md` - All fixes applied
- `QUICK_START_GUIDE.md` - This file

Happy testing! 🚀
