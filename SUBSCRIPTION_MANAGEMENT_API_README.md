# Subscription Plan Management API

This document describes the subscription plan management API that allows administrators to create, read, update, and delete subscription plans with Stripe integration.

## Overview

The subscription management module provides a complete CRUD interface for managing subscription plans. It includes automatic Stripe integration for creating products and prices, with proper error handling and validation.

## Features

- **Complete CRUD Operations**: Create, read, update, and delete subscription plans
- **Stripe Integration**: Automatic synchronization with Stripe products and prices
- **Admin Authentication**: All endpoints require admin role authentication
- **Pagination Support**: List endpoints support pagination
- **Plan Type Support**: Separate plans for customers and vendors with proper filtering
- **Type Filtering**: Filter plans by customer/vendor type
- **Plan Statistics**: Overview of plan counts by type
- **Comprehensive Validation**: Input validation with proper error messages
- **Swagger Documentation**: Complete API documentation

## API Endpoints

### Base URL

```
/api/admin/subscription-plans
```

### Authentication

All endpoints require:

- Valid JWT token in Authorization header
- Admin role permissions

### Endpoints

#### 1. Create Plan

```http
POST /api/admin/subscription-plans
```

**Request Body:**

```json
{
  "name": "Basic Plan",
  "description": "Basic plan for small businesses",
  "product_id": "plan_basic_001",
  "price_id": "price_basic_001",
  "recurring_interval": "month",
  "unit_amount": 2999,
  "unit_amount_decimal": "29.99",
  "billing_scheme": "per_unit",
  "currency": "usd",
  "quote_uploads_count": 10,
  "type": "customer"
}
```

**Note:** `product_id` and `price_id` are optional. If not provided, they will be auto-generated based on the plan name and type.

**Response:**

```json
{
  "_id": "507f1f77bcf86cd799439011",
  "name": "Basic Plan",
  "description": "Basic plan for small businesses",
  "product_id": "prod_stripe_id",
  "price_id": "price_stripe_id",
  "recurring_interval": "month",
  "unit_amount": 2999,
  "unit_amount_decimal": "29.99",
  "billing_scheme": "per_unit",
  "currency": "usd",
  "quote_uploads_count": 10,
  "type": "customer",
  "created_at": "2024-01-01T00:00:00.000Z",
  "updated_at": "2024-01-01T00:00:00.000Z"
}
```

#### 2. Get All Plans

```http
GET /api/admin/subscription-plans?page=1&limit=10&type=customer
```

**Query Parameters:**

- `page` (optional): Page number (default: 1)
- `limit` (optional): Items per page (default: 10)
- `type` (optional): Filter by plan type (customer/vendor)

**Response:**

```json
{
  "plans": [...],
  "total": 25,
  "page": 1,
  "limit": 10
}
```

#### 3. Get Plans by Type

```http
GET /api/admin/subscription-plans/type/customer
```

**Response:**

```json
[
  {
    "_id": "507f1f77bcf86cd799439011",
    "name": "Basic Plan",
    ...
  }
]
```

#### 4. Get Plan by ID

```http
GET /api/admin/subscription-plans/507f1f77bcf86cd799439011
```

#### 5. Update Plan

```http
PATCH /api/admin/subscription-plans/507f1f77bcf86cd799439011
```

**Request Body:**

```json
{
  "name": "Updated Basic Plan",
  "unit_amount": 3999,
  "quote_uploads_count": 20
}
```

#### 6. Delete Plan

```http
DELETE /api/admin/subscription-plans/507f1f77bcf86cd799439011
```

**Response:**

```json
{
  "message": "Plan deleted successfully"
}
```

#### 7. Get Plan Statistics

```http
GET /api/admin/subscription-plans/stats/overview
```

**Response:**

```json
{
  "total_plans": 15,
  "customer_plans": 8,
  "vendor_plans": 7,
  "active_plans": 15
}
```

## Plan ID Generation

### How Plan IDs are Generated

The system supports two approaches for plan IDs:

#### 1. **Manual Plan ID (Recommended for Production)**

Provide your own plan ID when creating a plan:

```json
{
  "name": "Basic Plan",
  "product_id": "plan_basic_001", // You provide this
  "type": "customer"
}
```

#### 2. **Auto-Generated Plan ID**

If you don't provide a product_id, the system will auto-generate one:

```json
{
  "name": "Basic Plan",
  "type": "customer"
  // product_id will be auto-generated as: plan_customer_basic_plan_1703123456789
}
```

**Auto-Generation Format:** `plan_{type}_{name_slug}_{timestamp}`

Examples:

- `"Basic Plan"` + `"customer"` → `plan_customer_basic_plan_1703123456789`
- `"Pro Plan"` + `"vendor"` → `plan_vendor_pro_plan_1703123456789`

### Best Practices

1. **For Production**: Use manual plan IDs for better control
2. **For Development**: Let the system auto-generate IDs
3. **Naming Convention**: Use descriptive, unique identifiers
4. **Uniqueness**: Ensure plan IDs are unique across your system

## Stripe Integration

### Automatic Stripe Operations

When creating a plan:

1. Creates a product in Stripe with the plan name and description
2. Creates a price in Stripe with the specified amount and interval
3. Stores the Stripe IDs in the database

When updating a plan:

1. Updates the Stripe product if name/description changed
2. Creates a new price if amount/interval changed
3. Archives the old price

When deleting a plan:

1. Archives the Stripe product and price
2. Removes the plan from the database

### Error Handling

- If Stripe integration fails, the operation continues with database-only changes
- Detailed error messages are provided for Stripe failures
- All operations are logged for debugging

## Environment Variables

Add the following environment variable for Stripe integration:

```env
STRIPE_SECRET_KEY=sk_test_your_stripe_secret_key
```

If `STRIPE_SECRET_KEY` is not provided, the module will work without Stripe integration (database-only mode).

## Dependencies

The module requires the following packages:

```bash
npm install stripe
```

## Usage Examples

### Creating a Customer Plan

```typescript
const customerPlan = {
  name: "Starter Plan",
  description: "Perfect for small businesses",
  product_id: "plan_starter_customer",
  price_id: "price_starter_customer",
  recurring_interval: "month",
  unit_amount: 1999, // $19.99
  currency: "usd",
  quote_uploads_count: 5,
  type: "customer",
};
```

### Creating a Vendor Plan

```typescript
const vendorPlan = {
  name: "Professional Plan",
  description: "For established vendors",
  product_id: "plan_pro_vendor",
  price_id: "price_pro_vendor",
  recurring_interval: "month",
  unit_amount: 4999, // $49.99
  currency: "usd",
  quote_uploads_count: 50,
  type: "vendor",
};
```

## Error Responses

### 400 Bad Request

```json
{
  "statusCode": 400,
  "message": "Plan with this planId already exists",
  "error": "Bad Request"
}
```

### 401 Unauthorized

```json
{
  "statusCode": 401,
  "message": "Unauthorized",
  "error": "Unauthorized"
}
```

### 403 Forbidden

```json
{
  "statusCode": 403,
  "message": "Forbidden resource",
  "error": "Forbidden"
}
```

### 404 Not Found

```json
{
  "statusCode": 404,
  "message": "Plan not found",
  "error": "Not Found"
}
```

## Security

- All endpoints require admin authentication
- JWT token validation
- Role-based access control
- Input validation and sanitization
- Proper error handling without information leakage

## Monitoring and Logging

- All operations are logged with appropriate log levels
- Stripe integration status is logged
- Error details are captured for debugging
- Performance metrics can be added for monitoring
