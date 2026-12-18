# Payment History API Documentation

## Overview

The Payment History API allows users, vendors, admins, and sub-admins to retrieve payment history from Stripe invoices. The API provides different access levels based on user roles.

## Features

- **Role-based access**: Different access levels for admin, sub-admin, vendor, and user roles
- **Search functionality**: Search by invoice number, plan name, or user email
- **Advanced filtering**: Filter by payment status, amount range, currency, and date range
- **Pagination**: Efficient handling of large datasets with pagination support
- **Real-time data**: Fetches payment history directly from Stripe
- **Comprehensive data**: Includes invoice details, user information, and subscription data
- **CSV Export**: Export filtered payment history to CSV format for analysis and reporting

## Endpoints

### Get Payment History (JSON)

```
GET /api/admin/subscription-plans/payment-history
```

### Export Payment History (CSV)

```
GET /api/admin/subscription-plans/payment-history/export
```

## Authentication

All endpoints require JWT authentication. Include the Bearer token in the Authorization header:

```
Authorization: Bearer <your-jwt-token>
```

## Access Control

### Admin & Sub-Admin

- **With `user_id` parameter**: View payment history for a specific user
- **Without `user_id` parameter**: View payment history for all users
- **With `role` filter**: Filter by USER or VENDOR role

### Regular Users (USER/VENDOR)

- Can only view their own payment history
- `user_id` parameter is ignored (automatically uses their own ID)
- Cannot access other users' payment history

## Query Parameters

| Parameter    | Type   | Required | Description                                                                              | Example                                 |
| ------------ | ------ | -------- | ---------------------------------------------------------------------------------------- | --------------------------------------- |
| `user_id`    | string | No       | User ID to fetch payment history for (required for admin/subadmin to view specific user) | `507f1f77bcf86cd799439011`              |
| `role`       | enum   | No       | Filter by user role (USER or VENDOR)                                                     | `USER` or `VENDOR`                      |
| `search`     | string | No       | Search term to filter by invoice number, plan name, or user email                        | `INV-2024-001`                          |
| `status`     | enum   | No       | Filter by payment status                                                                 | `paid`, `open`, `void`, `uncollectible` |
| `min_amount` | number | No       | Filter by minimum amount (in cents)                                                      | `1000`                                  |
| `max_amount` | number | No       | Filter by maximum amount (in cents)                                                      | `5000`                                  |
| `currency`   | string | No       | Filter by currency                                                                       | `usd`                                   |
| `date_from`  | string | No       | Filter by date from (ISO 8601 format)                                                    | `2024-01-01T00:00:00.000Z`              |
| `date_to`    | string | No       | Filter by date to (ISO 8601 format)                                                      | `2024-12-31T23:59:59.999Z`              |
| `page`       | number | No       | Page number for pagination (default: 1)                                                  | `1`                                     |
| `limit`      | number | No       | Number of items per page (default: 10)                                                   | `10`                                    |

## Response Format

### Success Response (200 OK)

```json
{
  "success": true,
  "status_code": 200,
  "message": "Payment history retrieved successfully",
  "data": [
    {
      "invoice_id": "in_1234567890",
      "invoice_number": "INV-2024-001",
      "status": "paid",
      "amount_paid": 2999,
      "currency": "usd",
      "created_at": "2024-01-15T10:30:00.000Z",
      "paid_at": "2024-01-15T10:35:00.000Z",
      "subscription_id": "sub_1234567890",
      "plan_name": "Premium Plan",
      "period_start": "2024-01-01T00:00:00.000Z",
      "period_end": "2024-02-01T00:00:00.000Z",
      "hosted_invoice_url": "https://invoice.stripe.com/i/acct_123/test",
      "invoice_pdf": "https://pay.stripe.com/invoice/test/pdf",
      "user": {
        "user_id": "507f1f77bcf86cd799439011",
        "email": "user@example.com",
        "first_name": "John",
        "last_name": "Doe",
        "role": "USER"
      }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 25,
    "total_pages": 3
  },
  "timestamp": "2024-01-15T10:40:00.000Z"
}
```

### Error Responses

#### 400 Bad Request

```json
{
  "statusCode": 400,
  "message": "Failed to fetch payment history. Please try again later.",
  "error": "Bad Request"
}
```

#### 401 Unauthorized

```json
{
  "statusCode": 401,
  "message": "Unauthorized",
  "error": "Unauthorized"
}
```

#### 403 Forbidden

```json
{
  "statusCode": 403,
  "message": "Access denied. Required roles: ADMIN, SUB_ADMIN, VENDOR, USER",
  "error": "Forbidden"
}
```

## Usage Examples

### 1. Admin Viewing All Payment History

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history?page=1&limit=10" \
  -H "Authorization: Bearer <admin-token>"
```

### 2. Admin Viewing Specific User's Payment History

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history?user_id=507f1f77bcf86cd799439011&page=1&limit=10" \
  -H "Authorization: Bearer <admin-token>"
```

### 3. Admin Filtering by Role

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history?role=USER&page=1&limit=10" \
  -H "Authorization: Bearer <admin-token>"
```

### 4. Regular User Viewing Own Payment History

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history?page=1&limit=10" \
  -H "Authorization: Bearer <user-token>"
```

### 5. Pagination Example

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history?page=2&limit=20" \
  -H "Authorization: Bearer <admin-token>"
```

### 6. Search by Invoice Number

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history?search=INV-2024-001" \
  -H "Authorization: Bearer <admin-token>"
```

### 7. Filter by Payment Status

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history?status=paid" \
  -H "Authorization: Bearer <admin-token>"
```

### 8. Filter by Amount Range

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history?min_amount=1000&max_amount=5000" \
  -H "Authorization: Bearer <admin-token>"
```

### 9. Filter by Date Range

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history?date_from=2024-01-01T00:00:00.000Z&date_to=2024-12-31T23:59:59.999Z" \
  -H "Authorization: Bearer <admin-token>"
```

### 10. Filter by Currency

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history?currency=usd" \
  -H "Authorization: Bearer <admin-token>"
```

### 11. Combined Search and Filter

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history?search=Premium&status=paid&min_amount=2000&currency=usd&date_from=2024-01-01T00:00:00.000Z" \
  -H "Authorization: Bearer <admin-token>"
```

## CSV Export Examples

### 12. Export All Payment History to CSV

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history/export" \
  -H "Authorization: Bearer <admin-token>" \
  -o payment-history.csv
```

### 13. Export Filtered Payment History to CSV

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history/export?status=paid&min_amount=1000&currency=usd" \
  -H "Authorization: Bearer <admin-token>" \
  -o paid-payments.csv
```

### 14. Export Payment History for Specific User

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history/export?user_id=507f1f77bcf86cd799439011" \
  -H "Authorization: Bearer <admin-token>" \
  -o user-payments.csv
```

### 15. Export Payment History by Date Range

```bash
curl -X GET "https://api.example.com/api/admin/subscription-plans/payment-history/export?date_from=2024-01-01T00:00:00.000Z&date_to=2024-12-31T23:59:59.999Z" \
  -H "Authorization: Bearer <admin-token>" \
  -o yearly-payments.csv
```

## CSV Export Format

The CSV export includes the following columns:

| Column                | Description                                      |
| --------------------- | ------------------------------------------------ |
| Invoice ID            | Stripe invoice ID                                |
| Invoice Number        | Human-readable invoice number                    |
| Status                | Payment status (paid, open, void, uncollectible) |
| Amount Paid (Cents)   | Amount in cents                                  |
| Amount Paid (Dollars) | Amount in dollars (calculated)                   |
| Currency              | Currency code                                    |
| Created At            | Invoice creation date (ISO 8601)                 |
| Paid At               | Payment date (ISO 8601) or empty                 |
| Subscription ID       | Associated subscription ID                       |
| Plan Name             | Name of the subscription plan                    |
| Period Start          | Billing period start date (ISO 8601)             |
| Period End            | Billing period end date (ISO 8601)               |
| User ID               | User's unique ID                                 |
| User Email            | User's email address                             |
| User First Name       | User's first name                                |
| User Last Name        | User's last name                                 |
| User Role             | User's role (USER, VENDOR, etc.)                 |
| Hosted Invoice URL    | URL to view invoice in Stripe                    |
| Invoice PDF URL       | URL to download invoice PDF                      |

## Response Fields

### Payment History Item

| Field                | Type   | Description                             |
| -------------------- | ------ | --------------------------------------- |
| `invoice_id`         | string | Stripe invoice ID                       |
| `invoice_number`     | string | Human-readable invoice number           |
| `status`             | string | Invoice status (paid, open, void, etc.) |
| `amount_paid`        | number | Amount paid in cents                    |
| `currency`           | string | Currency code (e.g., usd)               |
| `created_at`         | string | Invoice creation date (ISO 8601)        |
| `paid_at`            | string | Payment date (ISO 8601) or null         |
| `subscription_id`    | string | Associated subscription ID              |
| `plan_name`          | string | Name of the subscription plan           |
| `period_start`       | string | Billing period start date (ISO 8601)    |
| `period_end`         | string | Billing period end date (ISO 8601)      |
| `hosted_invoice_url` | string | URL to view invoice in Stripe           |
| `invoice_pdf`        | string | URL to download invoice PDF             |
| `user`               | object | User information (see below)            |

### User Object

| Field        | Type   | Description                                  |
| ------------ | ------ | -------------------------------------------- |
| `user_id`    | string | User's unique ID                             |
| `email`      | string | User's email address                         |
| `first_name` | string | User's first name                            |
| `last_name`  | string | User's last name                             |
| `role`       | string | User's role (USER, VENDOR, ADMIN, SUB_ADMIN) |

### Pagination Object

| Field         | Type   | Description              |
| ------------- | ------ | ------------------------ |
| `page`        | number | Current page number      |
| `limit`       | number | Number of items per page |
| `total`       | number | Total number of items    |
| `total_pages` | number | Total number of pages    |

## Notes

1. **Data Source**: Payment history is fetched from Stripe invoices in real-time
2. **Performance**: The API retrieves invoices from Stripe, so response time depends on the number of subscriptions
3. **Sorting**: Results are sorted by creation date in descending order (newest first)
4. **Empty Results**: If no payment history is found, an empty array is returned with pagination metadata
5. **Error Handling**: If Stripe API fails for a specific subscription, the error is logged but doesn't stop processing of other subscriptions

## Implementation Details

### Service Method

The payment history is retrieved through the `SubscriptionService.getPaymentHistory()` method, which:

1. Determines the target user(s) based on the requester's role
2. Queries subscriptions from the database
3. Fetches invoices from Stripe for each subscription
4. Enriches invoice data with plan and user information
5. Sorts and paginates the results

### Authorization Logic

```typescript
// Admin/Sub-admin with user_id: View specific user's history
if (role === ADMIN || role === SUB_ADMIN) && user_id {
  targetUserId = user_id;
}
// Admin/Sub-admin without user_id: View all users' history
else if (role === ADMIN || role === SUB_ADMIN) {
  targetUserId = undefined;
}
// Regular user: View own history only
else {
  targetUserId = requestingUserId;
}
```

## Testing

### Test Scenarios

1. **Admin accessing all payment history**
   - Should return all users' payment history
   - Should support pagination

2. **Admin accessing specific user's payment history**
   - Should return only that user's payment history
   - Should validate user_id exists

3. **Regular user accessing payment history**
   - Should return only their own payment history
   - Should ignore user_id parameter if provided

4. **Role filtering**
   - Should filter by USER or VENDOR role
   - Should work in combination with user_id

5. **Pagination**
   - Should handle different page sizes
   - Should return correct total counts

### Test Commands

```bash
# Test as admin (view all)
curl -X GET "http://localhost:5000/api/admin/subscription-plans/payment-history" \
  -H "Authorization: Bearer <admin-token>"

# Test as admin (view specific user)
curl -X GET "http://localhost:5000/api/admin/subscription-plans/payment-history?user_id=<user-id>" \
  -H "Authorization: Bearer <admin-token>"

# Test as regular user
curl -X GET "http://localhost:5000/api/admin/subscription-plans/payment-history" \
  -H "Authorization: Bearer <user-token>"

# Test pagination
curl -X GET "http://localhost:5000/api/admin/subscription-plans/payment-history?page=1&limit=5" \
  -H "Authorization: Bearer <admin-token>"
```

## Swagger Documentation

The API is fully documented in Swagger UI at:

```
http://localhost:5000/api/docs
```

Navigate to "Subscription Plan Management" section and find the "Get payment history" endpoint.

## Support

For issues or questions, please contact the development team or create an issue in the project repository.
