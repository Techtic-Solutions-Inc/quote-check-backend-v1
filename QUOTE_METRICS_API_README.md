# Quote Metrics API Documentation

## Overview

This API provides total quotes uploaded metrics across different timeframes and user types for the Admin Dashboard. It returns real-time statistics to monitor platform usage and performance.

## Endpoint

```
GET /api/admin/dashboard/quotes/metrics
```

## Authentication & Authorization

- **Authentication**: JWT Bearer Token required
- **Authorization**: Super Admin only (ADMIN role)
- **Headers**: `Authorization: Bearer <access_token>`

## Response Format

### Success Response (200 OK)

```json
{
  "total": 5420,
  "today": 25,
  "weekly": 150,
  "monthly": 680,
  "lifetime": 5420,
  "free_users": 3200,
  "premium_users": 2220,
  "message": "Quote metrics fetched successfully"
}
```

## Response Fields

| Field           | Type   | Description                      |
| --------------- | ------ | -------------------------------- |
| `total`         | number | Total quotes uploaded (lifetime) |
| `today`         | number | Quotes uploaded today            |
| `weekly`        | number | Quotes uploaded this week        |
| `monthly`       | number | Quotes uploaded this month       |
| `lifetime`      | number | Lifetime quotes uploaded         |
| `free_users`    | number | Quotes uploaded by free users    |
| `premium_users` | number | Quotes uploaded by premium users |
| `message`       | string | Success message                  |

## Field Definitions

### Timeframe Calculations

- **Today**: Quotes uploaded from 00:00:00 (midnight) of current day to now
- **Weekly**: Quotes uploaded from start of current week (Sunday 00:00:00) to now
- **Monthly**: Quotes uploaded from 1st day of current month (00:00:00) to now
- **Lifetime/Total**: All quotes that are not soft-deleted

### User Type Classification

- **Free Users**: Users with subscription types `customer_trial` or `vendor_trial`
- **Premium Users**: Users with paid subscription types (non-trial)

## Error Responses

### 400 Bad Request

```json
{
  "statusCode": 400,
  "message": "Bad request - Invalid parameters",
  "error": "Bad Request"
}
```

**Cause**: Invalid request parameters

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

### 500 Internal Server Error

```json
{
  "statusCode": 500,
  "message": "Internal server error",
  "error": "Internal Server Error"
}
```

**Cause**: Server-side error during processing

## Usage Examples

### cURL

```bash
curl -X GET 'http://localhost:5000/api/admin/dashboard/quotes/metrics' \
  -H 'Authorization: Bearer YOUR_ACCESS_TOKEN'
```

### JavaScript (Axios)

```javascript
const axios = require("axios");

async function getQuoteMetrics() {
  try {
    const response = await axios.get(
      "http://localhost:5000/api/admin/dashboard/quotes/metrics",
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    console.log("Quote Metrics:", response.data);
    return response.data;
  } catch (error) {
    if (error.response) {
      // Server responded with error
      console.error("Error:", error.response.status, error.response.data);
    } else {
      // Network error
      console.error("Network Error:", error.message);
    }
  }
}
```

### TypeScript (Fetch)

```typescript
interface QuoteMetricsResponse {
  total: number;
  today: number;
  weekly: number;
  monthly: number;
  lifetime: number;
  free_users: number;
  premium_users: number;
  message: string;
}

async function getQuoteMetrics(): Promise<QuoteMetricsResponse> {
  const response = await fetch(
    "http://localhost:5000/api/admin/dashboard/quotes/metrics",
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

### React Example

```typescript
import { useEffect, useState } from "react";

function QuoteMetrics() {
  const [metrics, setMetrics] = useState<QuoteMetricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchMetrics() {
      try {
        const response = await fetch(
          "http://localhost:5000/api/admin/dashboard/quotes/metrics",
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          }
        );

        if (!response.ok) {
          throw new Error("Failed to fetch metrics");
        }

        const data = await response.json();
        setMetrics(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    fetchMetrics();
  }, []);

  if (loading) return <div>Loading...</div>;
  if (error) return <div>Error: {error}</div>;
  if (!metrics) return null;

  return (
    <div className="quote-metrics">
      <h2>Quote Upload Statistics</h2>
      <div className="metrics-grid">
        <div className="metric">
          <span className="label">Total Quotes</span>
          <span className="value">{metrics.total.toLocaleString()}</span>
        </div>
        <div className="metric">
          <span className="label">Today</span>
          <span className="value">{metrics.today.toLocaleString()}</span>
        </div>
        <div className="metric">
          <span className="label">This Week</span>
          <span className="value">{metrics.weekly.toLocaleString()}</span>
        </div>
        <div className="metric">
          <span className="label">This Month</span>
          <span className="value">{metrics.monthly.toLocaleString()}</span>
        </div>
        <div className="metric">
          <span className="label">Free Users</span>
          <span className="value">{metrics.free_users.toLocaleString()}</span>
        </div>
        <div className="metric">
          <span className="label">Premium Users</span>
          <span className="value">
            {metrics.premium_users.toLocaleString()}
          </span>
        </div>
      </div>
    </div>
  );
}
```

## Business Logic

### Quote Counting

- **Only Active Quotes**: Only quotes that are not soft-deleted (`deleted_at` is `null`) are counted
- **Real-Time Data**: Metrics are calculated in real-time from the database on each request
- **Timezone**: All time calculations use server timezone (UTC recommended)

### User Type Determination

The system determines user type based on their active subscription:

1. **Free Users**:
   - Users with subscription type containing `trial` (e.g., `customer_trial`, `vendor_trial`)
   - Users with free plans

2. **Premium Users**:
   - Users with paid subscription plans
   - Users with subscription types that don't include `trial`

### Performance Optimization

- **Parallel Queries**: All metrics are fetched in parallel using `Promise.all()` for optimal performance
- **Efficient Counting**: Uses MongoDB's `countDocuments()` for fast aggregation
- **Indexed Fields**: Queries use indexed fields (`created_at`, `deleted_at`) for better performance

## Database Collections Used

1. **quote_uploads** - Stores all quote upload records
   - Fields used: `created_at`, `deleted_at`, `uploader_id`
2. **subscriptions** - Stores user subscription data
   - Fields used: `user_id`, `type`, `status`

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

## Notes

- All counts are integers (no decimal values)
- The API returns counts, not the actual quote data
- Metrics are updated in near real-time (no caching by default)
- The `total` and `lifetime` fields return the same value (both represent all-time count)
- Follows snake_case naming convention as per project standards

## Future Enhancements

1. **Date Range Filtering**: Add optional query parameters for custom date ranges

   ```
   GET /api/admin/dashboard/quotes/metrics?start_date=2025-01-01&end_date=2025-01-31
   ```

2. **Caching**: Implement Redis caching for frequently accessed metrics
   - Cache duration: 5-15 minutes
   - Cache invalidation on new quote upload

3. **Aggregated Metrics**: Add more granular breakdowns
   - By service type
   - By geographic location
   - By contractor

4. **Trend Analysis**: Add comparison with previous periods

   ```json
   {
     "current": { "today": 25, "weekly": 150 },
     "previous": { "today": 20, "weekly": 140 },
     "change": { "today": "+25%", "weekly": "+7.1%" }
   }
   ```

5. **Export Functionality**: Add CSV/Excel export

   ```
   GET /api/admin/dashboard/quotes/metrics/export?format=csv
   ```

6. **Real-time Updates**: WebSocket support for live metric updates

7. **Historical Data**: Store daily snapshots for historical analysis

## Acceptance Criteria Validation

✅ **Given** the system has stored quote upload records  
**When** the API is called with no filters  
**Then** it returns the total count of quotes uploaded (lifetime) ✓

✅ **Given** the system has quote data with timestamps  
**When** the API is called with a timeframe filter (Today, Weekly, Monthly)  
**Then** it returns counts specific to that timeframe ✓

✅ **Given** the system tracks user types  
**When** the API is called with a user type filter (Free vs Premium)  
**Then** it returns counts broken down by user type ✓

✅ **Given** the system contains valid data  
**When** the API responds  
**Then** it returns data in JSON format with fields: total, today, weekly, monthly, lifetime, free_users, premium_users ✓

✅ **Error Handling** includes proper HTTP status codes:

- 200 for success ✓
- 400 for invalid request ✓
- 401 for unauthorized ✓
- 403 for forbidden ✓
- 500 for server errors ✓

## Integration with Admin Dashboard

This API is designed to be consumed by the Admin Dashboard frontend:

1. **Dashboard Widget**: Display key metrics in dashboard cards
2. **Charts**: Use data for time-series charts and graphs
3. **Reports**: Include in automated reports
4. **Alerts**: Set up alerts based on thresholds
5. **Analytics**: Feed into analytics dashboard

Example dashboard integration:

```typescript
// Dashboard component fetches metrics on mount
// Updates every 5 minutes for near real-time data
useEffect(() => {
  fetchQuoteMetrics();
  const interval = setInterval(fetchQuoteMetrics, 5 * 60 * 1000);
  return () => clearInterval(interval);
}, []);
```
