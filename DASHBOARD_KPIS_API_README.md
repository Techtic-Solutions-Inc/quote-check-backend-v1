# Dashboard KPIs API Documentation

## Overview

This API provides comprehensive dashboard KPI (Key Performance Indicators) data for Super Admin users. It returns real-time statistics about quotes, users, vendors, and revenue.

## Endpoint

```
GET /api/admin/dashboard/kpis
```

## Authentication & Authorization

- **Authentication**: JWT Bearer Token required
- **Authorization**: Super Admin only (ADMIN role)
- **Headers**: `Authorization: Bearer <access_token>`

## Response Format

### Success Response (200 OK)

```json
{
  "quote_stats": {
    "today": 25,
    "weekly": 150,
    "monthly": 680,
    "lifetime": 5420,
    "by_free_users": 3200,
    "by_premium_users": 2220
  },
  "user_stats": {
    "free_users_count": 1250,
    "premium_users_count": 320,
    "total_active_users": 1570
  },
  "vendor_stats": {
    "total_onboarded": 85,
    "pending_approval": 12,
    "active": 78,
    "suspended": 5,
    "rejected": 8
  },
  "revenue_stats": {
    "mtd": 125000,
    "ytd": 1450000,
    "user_subscription_revenue": 850000,
    "vendor_subscription_revenue": 550000,
    "refunds_issued": 0,
    "currency": "usd"
  },
  "timestamp": "2025-09-30T10:30:00.000Z",
  "message": "Dashboard KPIs fetched successfully"
}
```

## Response Fields

### Quote Statistics (`quote_stats`)

| Field              | Type   | Description                            |
| ------------------ | ------ | -------------------------------------- |
| `today`            | number | Total quotes uploaded today            |
| `weekly`           | number | Total quotes uploaded this week        |
| `monthly`          | number | Total quotes uploaded this month       |
| `lifetime`         | number | Total quotes uploaded (all time)       |
| `by_free_users`    | number | Total quotes uploaded by free users    |
| `by_premium_users` | number | Total quotes uploaded by premium users |

### User Statistics (`user_stats`)

| Field                 | Type   | Description                                   |
| --------------------- | ------ | --------------------------------------------- |
| `free_users_count`    | number | Total number of active free users             |
| `premium_users_count` | number | Total number of active premium users          |
| `total_active_users`  | number | Total number of active users (free + premium) |

### Vendor Statistics (`vendor_stats`)

| Field              | Type   | Description                         |
| ------------------ | ------ | ----------------------------------- |
| `total_onboarded`  | number | Total number of verified vendors    |
| `pending_approval` | number | Number of vendors awaiting approval |
| `active`           | number | Number of active verified vendors   |
| `suspended`        | number | Number of suspended vendors         |
| `rejected`         | number | Number of rejected vendors          |

### Revenue Statistics (`revenue_stats`)

| Field                         | Type   | Description                                        |
| ----------------------------- | ------ | -------------------------------------------------- |
| `mtd`                         | number | Month-To-Date revenue (in cents)                   |
| `ytd`                         | number | Year-To-Date revenue (in cents)                    |
| `user_subscription_revenue`   | number | Total revenue from user subscriptions (in cents)   |
| `vendor_subscription_revenue` | number | Total revenue from vendor subscriptions (in cents) |
| `refunds_issued`              | number | Total refunds issued (in cents)                    |
| `currency`                    | string | Currency code (e.g., "usd")                        |

**Note**: Revenue amounts are in cents. To convert to dollars, divide by 100.

### Additional Fields

| Field       | Type   | Description                                       |
| ----------- | ------ | ------------------------------------------------- |
| `timestamp` | string | ISO 8601 timestamp of when the data was generated |
| `message`   | string | Success message                                   |

## Error Responses

### 401 Unauthorized

```json
{
  "statusCode": 401,
  "message": "Unauthorized",
  "error": "Unauthorized"
}
```

**Cause**: Missing or invalid JWT token

### 403 Forbidden

```json
{
  "statusCode": 403,
  "message": "Access denied. Required roles: ADMIN",
  "error": "Forbidden"
}
```

**Cause**: User does not have Super Admin (ADMIN) role

## Usage Examples

### cURL

```bash
curl -X GET 'http://localhost:5000/api/admin/dashboard/kpis' \
  -H 'Authorization: Bearer YOUR_ACCESS_TOKEN'
```

### JavaScript (Axios)

```javascript
const axios = require("axios");

async function getDashboardKPIs() {
  try {
    const response = await axios.get(
      "http://localhost:5000/api/admin/dashboard/kpis",
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    console.log("Dashboard KPIs:", response.data);
    return response.data;
  } catch (error) {
    console.error("Error fetching KPIs:", error.response?.data);
  }
}
```

### TypeScript (Fetch)

```typescript
interface DashboardKPIsResponse {
  quote_stats: {
    today: number;
    weekly: number;
    monthly: number;
    lifetime: number;
    by_free_users: number;
    by_premium_users: number;
  };
  user_stats: {
    free_users_count: number;
    premium_users_count: number;
    total_active_users: number;
  };
  vendor_stats: {
    total_onboarded: number;
    pending_approval: number;
    active: number;
    suspended: number;
    rejected: number;
  };
  revenue_stats: {
    mtd: number;
    ytd: number;
    user_subscription_revenue: number;
    vendor_subscription_revenue: number;
    refunds_issued: number;
    currency: string;
  };
  timestamp: string;
  message: string;
}

async function getDashboardKPIs(): Promise<DashboardKPIsResponse> {
  const response = await fetch(
    "http://localhost:5000/api/admin/dashboard/kpis",
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }

  return await response.json();
}
```

## Business Logic

### Free vs Premium User Classification

- **Free Users**: Users with subscription type `customer_trial` or `vendor_trial`
- **Premium Users**: Users with subscription types other than trial types

### Active Vendors

Active vendors are those with:

- Vendor status: `VERIFIED`
- User status: `ACTIVE`
- Not deleted (`deleted_at` is null)

### Revenue Calculation

**Current Implementation**:

- Revenue is calculated from subscription data in the database
- MTD: Sum of subscription prices started this month
- YTD: Sum of subscription prices started this year
- User/Vendor revenue: Sum of prices by subscription type

**Future Enhancement**:
When Stripe integration is implemented, the revenue data will be fetched in real-time from the Stripe API for more accurate tracking including:

- Actual payments received
- Real-time refund tracking
- Failed payment tracking
- Subscription renewals

### Quote Statistics Time Ranges

- **Today**: Quotes uploaded from 00:00:00 today to now
- **Weekly**: Quotes uploaded from start of current week (Sunday) to now
- **Monthly**: Quotes uploaded from 1st of current month to now
- **Lifetime**: All quotes that are not soft-deleted

## Performance Optimization

The API is optimized for performance:

1. **Parallel Processing**: All KPI calculations run in parallel using `Promise.all()`
2. **Efficient Queries**: Uses MongoDB aggregation and indexes
3. **Selective Field Loading**: Uses `.select()` and `.lean()` to minimize data transfer
4. **Caching Ready**: Response structure supports caching implementation

## API Access in Swagger

Once the server is running, you can access the interactive API documentation at:

```
http://localhost:5000/api/docs
```

The endpoint will be listed under the "Dashboard" tag.

## Security

- **JWT Authentication**: All requests must include a valid JWT token
- **Role-Based Access Control**: Only users with ADMIN role can access this endpoint
- **Token Validation**: Tokens are validated using the JwtAuthGuard
- **Role Validation**: Roles are validated using the RolesGuard

## Database Collections Used

1. **users** - For user counts and status
2. **vendors** - For vendor statistics
3. **quote_uploads** - For quote statistics
4. **subscriptions** - For user/revenue statistics

## Notes

- All revenue amounts are in cents (smallest currency unit)
- Timestamps are in ISO 8601 format (UTC)
- The API follows the user's preference for snake_case naming [[memory:7997202]]
- Proper error and success messages are used [[memory:7997216]]
- Service layer uses exceptions for error handling [[memory:7997196]]

## Future Enhancements

1. **Date Range Filtering**: Add optional query parameters for custom date ranges
2. **Stripe Integration**: Real-time revenue data from Stripe API
3. **Caching**: Implement Redis caching for frequently accessed data
4. **Export Feature**: Add CSV/PDF export functionality
5. **Scheduled Reports**: Email daily/weekly KPI reports to admins
6. **Trend Analysis**: Add comparison with previous periods
7. **Real-time Updates**: WebSocket support for live dashboard updates
