# Subscription Purchase Flow Implementation

This document describes the complete subscription purchase flow implementation with Stripe integration, webhook handling, and frontend testing capabilities.

## 🚀 Features Implemented

### 1. **Purchase APIs**

- ✅ Create checkout session for plan purchase using **Stripe Price IDs**
- ✅ Get user-specific plans (customers see customer plans, vendors see vendor plans)
- ✅ Role-based plan filtering
- ✅ Support for multiple prices per product

### 2. **Stripe Integration**

- ✅ Checkout session creation
- ✅ Customer management
- ✅ Subscription handling

### 3. **Webhook Handling**

- ✅ Stripe webhook endpoint (`/webhooks/stripe`)
- ✅ Event processing for subscription lifecycle
- ✅ Database synchronization

### 4. **Frontend Testing**

- ✅ Complete testing interface at `/static/subscription-test.html`
- ✅ Authentication testing
- ✅ Plan browsing and selection
- ✅ Checkout session creation
- ✅ Webhook testing instructions

## 📋 API Endpoints

### Admin Endpoints (Existing)

- `GET /admin/subscription-plans` - Get all plans (admin only)
- `POST /admin/subscription-plans` - Create new plan (admin only)
- `GET /admin/subscription-plans/:id` - Get specific plan
- `PATCH /admin/subscription-plans/:id` - Update plan (admin only)
- `DELETE /admin/subscription-plans/:id` - Delete plan (admin only)

### User Endpoints (New)

- `GET /subscription/plans` - Get available plans for user type
- `GET /subscription/plans/product/:productId` - Get all prices for a specific product
- `POST /subscription/checkout/:priceId` - Create checkout session using Stripe Price ID

### Webhook Endpoints (New)

- `POST /webhooks/stripe` - Handle Stripe webhook events

## 🔄 Complete Purchase Flow

### 1. **User Authentication**

```bash
POST /auth/login
# Returns JWT token for authenticated requests
```

### 2. **Browse Available Plans**

```bash
GET /subscription/plans
Authorization: Bearer <jwt_token>
```

**Response:**

```json
[
  {
    "_id": "plan_id",
    "name": "Basic Plan",
    "description": "Basic plan for customers",
    "unit_amount": 2999,
    "currency": "usd",
    "recurring_interval": "month",
    "quote_uploads_count": 10,
    "type": "customer",
    "status": "ACTIVE"
  }
]
```

### 3. **Create Checkout Session**

```bash
POST /subscription/checkout/{priceId}
Authorization: Bearer <jwt_token>
Content-Type: application/json

{
  "success_url": "https://yourapp.com/success",
  "cancel_url": "https://yourapp.com/cancel"
}
```

**Response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Checkout session created successfully",
  "data": {
    "session_id": "cs_test_1234567890",
    "session_url": "https://checkout.stripe.com/pay/cs_test_1234567890"
  },
  "timestamp": "2024-01-01T00:00:00.000Z"
}
```

### 4. **User Completes Payment**

- User is redirected to Stripe checkout page
- User enters payment details and completes purchase
- Stripe processes payment and creates subscription

### 5. **Webhook Processing**

Stripe sends webhook events to `/webhooks/stripe`:

- `checkout.session.completed` - Payment successful
- `customer.subscription.created` - New subscription created
- `customer.subscription.updated` - Subscription modified
- `customer.subscription.deleted` - Subscription cancelled
- `invoice.payment_succeeded` - Payment processed
- `invoice.payment_failed` - Payment failed

### 6. **Database Updates**

Webhook events automatically update the local database:

- Create/update subscription records
- Sync subscription status
- Update billing periods
- Handle payment failures

## 🧪 Testing

### Frontend Testing Interface

1. Navigate to `http://localhost:3000/subscription-test.html`
2. Enter your API base URL and JWT token
3. Select your user role (Customer/Vendor)
4. Test authentication
5. Load available plans
6. Select a plan and create checkout session
7. Complete test purchase

### Stripe CLI Testing

```bash
# Install Stripe CLI
npm install -g stripe

# Login to Stripe
stripe login

# Listen for webhooks
stripe listen --forward-to localhost:3000/api/webhooks/stripe

# Test specific events
stripe trigger checkout.session.completed
stripe trigger customer.subscription.created
stripe trigger customer.subscription.updated
```

### Manual Testing

1. **Create test plans** using admin endpoints
2. **Authenticate** as customer or vendor
3. **Browse plans** - verify role-based filtering
4. **Create checkout session** - verify Stripe integration
5. **Complete payment** - verify webhook processing
6. **Check database** - verify subscription creation

## 🔧 Configuration

### Environment Variables

```env
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

### Webhook Configuration

Configure your Stripe webhook endpoint:

- **URL**: `https://yourdomain.com/api/webhooks/stripe`
- **Events**:
  - `checkout.session.completed`
  - `customer.subscription.created`
  - `customer.subscription.updated`
  - `customer.subscription.deleted`
  - `invoice.payment_succeeded`
  - `invoice.payment_failed`

## 📊 Database Schema

### Plans Collection

```javascript
{
  _id: ObjectId,
  name: String,
  description: String,
  product_id: String, // Stripe product ID
  price_id: String,   // Stripe price ID
  unit_amount: Number,
  currency: String,
  recurring_interval: String,
  quote_uploads_count: Number,        // For customer plans
  vendor_quote_submissions_count: Number, // For vendor plans
  type: String, // "customer" or "vendor"
  status: String, // "ACTIVE" or "INACTIVE"
  bullet_points: [String],
  created_at: Date,
  updated_at: Date
}
```

### Subscriptions Collection

```javascript
{
  _id: ObjectId,
  sub_id: String, // Stripe subscription ID
  user_id: ObjectId,
  customer_id: String, // Stripe customer ID
  price_id: String,
  status: String,
  current_period_start: String,
  current_period_end: String,
  start_date: String,
  type: String,
  price: Number,
  currency: String,
  cancel_at_period_end: Boolean,
  created_at: Date,
  updated_at: Date
}
```

## 🔐 Security Features

- ✅ JWT authentication required for all endpoints
- ✅ Role-based access control
- ✅ Webhook signature verification
- ✅ Input validation with DTOs
- ✅ Error handling with proper HTTP status codes

## 📝 Error Handling

The implementation includes comprehensive error handling:

- **400 Bad Request**: Invalid input data, plan not found
- **401 Unauthorized**: Missing or invalid JWT token
- **403 Forbidden**: Insufficient permissions
- **500 Internal Server Error**: Stripe API errors, database errors

## 🎯 Next Steps

1. **Add subscription management endpoints**:
   - Cancel subscription
   - Update payment method
   - View subscription history

2. **Add usage tracking**:
   - Track quote uploads for customers
   - Track quote submissions for vendors
   - Implement usage limits

3. **Add billing features**:
   - Invoice management
   - Payment method updates
   - Billing history

4. **Add analytics**:
   - Subscription metrics
   - Revenue tracking
   - User behavior analytics

## 🚨 Important Notes

1. **Webhook Security**: Always verify webhook signatures in production
2. **Error Handling**: Implement proper error logging and monitoring
3. **Testing**: Use Stripe test mode for development and testing
4. **Rate Limiting**: Consider implementing rate limiting for webhook endpoints
5. **Database Transactions**: Consider using database transactions for webhook processing
