# ME Endpoint - Subscription Details Implementation

## Overview

This document describes the implementation of subscription and plan details in the `/auth/me` endpoint for both users and vendors.

## Changes Made

### 1. New DTOs Created

#### `/src/modules/auth/dto/subscription-profile.dto.ts`

Created new DTOs to represent subscription and plan information:

- **SubscriptionProfileDto**: Contains subscription details including:
  - Subscription ID and Stripe IDs
  - Status, type, and billing period dates
  - Price, currency, and collection method
  - Cancellation status and scheduled downgrade info

- **PlanProfileDto**: Contains plan details including:
  - Plan name, description, and Stripe IDs
  - Pricing information (amount, interval, billing scheme)
  - Feature limits (quote uploads, vendor submissions)
  - Plan status

- **UserSubscriptionProfileDto**: Combines subscription and plan details

### 2. Updated Profile Response DTO

#### `/src/modules/auth/dto/profile-response.dto.ts`

- Added `subscription_details` field to `ProfileResponseDto`
- This field is optional and will be populated for users and vendors with active subscriptions

### 3. Updated Auth Service

#### `/src/modules/auth/auth.service.ts`

- Injected `Subscription` and `Plan` models into the service
- Modified `getCurrentUser()` method to:
  - Fetch active subscription for users and vendors (not for admins or guests)
  - Fetch corresponding plan details using the subscription's `price_id`
  - Include subscription and plan details in the response
  - Return `null` for `subscription_details` if no subscription exists

### 4. Updated Auth Module

#### `/src/modules/auth/auth.module.ts`

- Already had `Subscription` and `Plan` models imported
- No changes needed as the models were already available

## API Response Structure

### For Users with Subscription

```json
{
  "user": {
    "id": "...",
    "email": "user@example.com",
    "first_name": "John",
    "last_name": "Doe",
    "role": "USER",
    "status": "ACTIVE",
    ...
  },
  "subscription_details": {
    "subscription": {
      "id": "...",
      "sub_id": "sub_xxxxx",
      "customer_id": "cus_xxxxx",
      "price_id": "price_xxxxx",
      "status": "active",
      "type": "customer",
      "current_period_start": "2024-01-01T00:00:00.000Z",
      "current_period_end": "2024-02-01T00:00:00.000Z",
      "start_date": "2024-01-01T00:00:00.000Z",
      "price": 2999,
      "currency": "usd",
      "cancel_at_period_end": false,
      "collection_method": "charge_automatically",
      "latest_invoice": "in_xxxxx",
      "subscription_item_id": "si_xxxxx",
      "scheduled_downgrade": null
    },
    "plan": {
      "id": "...",
      "name": "Premium Plan",
      "description": "Premium subscription plan",
      "product_id": "prod_xxxxx",
      "price_id": "price_xxxxx",
      "recurring_interval": "month",
      "unit_amount": 2999,
      "currency": "usd",
      "billing_scheme": "per_unit",
      "quote_uploads_count": 50,
      "vendor_quote_submissions_count": 0,
      "status": "active"
    }
  }
}
```

### For Vendors with Subscription

```json
{
  "user": {
    "id": "...",
    "email": "vendor@example.com",
    "first_name": "Jane",
    "last_name": "Smith",
    "role": "VENDOR",
    "status": "ACTIVE",
    ...
  },
  "vendor": {
    "id": "...",
    "user_id": "...",
    "business_name": "ABC Services",
    "business_license_number": "12345",
    "service_categories": ["plumbing", "electrical"],
    "service_zip_codes": ["12345", "67890"],
    "address": "123 Main St",
    "service_area": "City",
    "business_documents": [],
    "rating": 4.5,
    "status": "VERIFIED",
    "rejection_note": null,
    "created_at": "2024-01-01T00:00:00.000Z",
    "updated_at": "2024-01-01T00:00:00.000Z"
  },
  "subscription_details": {
    "subscription": { ... },
    "plan": { ... }
  }
}
```

### For Users without Subscription

```json
{
  "user": {
    "id": "...",
    "email": "user@example.com",
    ...
  },
  "subscription_details": null
}
```

### For Admins

```json
{
  "user": {
    "id": "...",
    "email": "admin@example.com",
    "role": "ADMIN",
    ...
  },
  "subscription_details": null
}
```

### For Guests

```json
{
  "guest": {
    "id": "...",
    "guest_ip": "192.168.1.1",
    "user_agent": "...",
    "role": "GUEST",
    ...
  }
}
```

## Key Features

1. **Automatic Subscription Fetching**: The endpoint automatically fetches subscription and plan details for users and vendors
2. **Role-Based Logic**: Only users and vendors get subscription details; admins and guests do not
3. **Null Handling**: Returns `null` for `subscription_details` if no subscription exists
4. **Complete Information**: Includes both subscription status and plan features
5. **Type Safety**: Uses proper DTOs with Swagger documentation

## Testing

### Test the Endpoint

1. **For a User with Subscription**:

   ```bash
   curl -X GET http://localhost:3000/auth/me \
     -H "Authorization: Bearer <user_access_token>"
   ```

2. **For a Vendor with Subscription**:

   ```bash
   curl -X GET http://localhost:3000/auth/me \
     -H "Authorization: Bearer <vendor_access_token>"
   ```

3. **For an Admin**:
   ```bash
   curl -X GET http://localhost:3000/auth/me \
     -H "Authorization: Bearer <admin_access_token>"
   ```

## Benefits

1. **Single Request**: Clients can get user profile and subscription details in one API call
2. **Reduced API Calls**: No need for separate subscription endpoint calls
3. **Better UX**: Frontend can immediately display subscription status and plan features
4. **Consistent Data**: Subscription and plan data are always in sync
5. **Performance**: Single database query for subscription and plan details

## Notes

- The implementation follows the existing code patterns and conventions
- All DTOs are properly documented with Swagger annotations
- The code handles edge cases (no subscription, deleted users, etc.)
- The build completes successfully with no errors
- The implementation is backward compatible (existing clients will receive the new field)

## Future Enhancements

1. Add caching for subscription and plan data
2. Add pagination for users with multiple subscriptions (if needed)
3. Add subscription history in the response
4. Add upcoming billing date and amount information
