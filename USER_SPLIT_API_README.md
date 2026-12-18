# Active Users Split API Documentation

## Overview

This API provides the count of active users segmented by subscription type (Free vs Premium) for the Admin Dashboard. It helps monitor adoption trends, measure subscription growth, and support data-driven business decisions.

## Endpoint

```
GET /api/admin/dashboard/users/split
```

## Authentication & Authorization

- **Authentication**: JWT Bearer Token required
- **Authorization**: Admin roles only (ADMIN, SUB_ADMIN)
- **Headers**: `Authorization: Bearer <access_token>`

## Response Format

### Success Response (200 OK)

```json
{
  "free_users": 120,
  "premium_users": 45,
  "total_active_users": 165,
  "message": "Active users split fetched successfully"
}
```

## Response Fields

| Field                | Type   | Description                                   |
| -------------------- | ------ | --------------------------------------------- |
| `free_users`         | number | Total number of active free users             |
| `premium_users`      | number | Total number of active premium users          |
| `total_active_users` | number | Total number of active users (free + premium) |
| `message`            | string | Success message                               |

## Field Definitions

### Active Users

Users are considered **active** if they meet ALL of the following criteria:

1. **Role**: Must be either `USER` or `VENDOR` (excludes ADMIN, SUB_ADMIN, GUEST)
2. **Status**: Must be `ACTIVE` (excludes INACTIVE, SUSPENDED, DELETED)
3. **Not Deleted**: `deleted_at` field must be `null` (soft-delete check)

### User Type Classification

- **Free Users**:
  - Users with subscription type `customer_trial` OR `vendor_trial`
  - Subscription status must be `active`

- **Premium Users**:
  - Users with subscription types OTHER THAN trial types
  - Subscription status must be `active`
  - Excludes trial subscriptions

### Edge Cases

1. **No Users in Category**: If a category has no users, the count returns `0`

   ```json
   {
     "free_users": 0,
     "premium_users": 45,
     "total_active_users": 45,
     "message": "Active users split fetched successfully"
   }
   ```

2. **No Active Users**: If no active users exist at all
   ```json
   {
     "free_users": 0,
     "premium_users": 0,
     "total_active_users": 0,
     "message": "Active users split fetched successfully"
   }
   ```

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

**Cause**: User does not have required admin role (ADMIN or SUB_ADMIN)

### 500 Internal Server Error

```json
{
  "statusCode": 500,
  "message": "Failed to fetch active users split",
  "error": "Internal Server Error"
}
```

**Cause**: Database unavailable or service error

## Usage Examples

### cURL

```bash
curl -X GET 'http://localhost:5000/api/admin/dashboard/users/split' \
  -H 'Authorization: Bearer YOUR_ACCESS_TOKEN'
```

### JavaScript (Axios)

```javascript
const axios = require("axios");

async function getActiveUsersSplit() {
  try {
    const response = await axios.get(
      "http://localhost:5000/api/admin/dashboard/users/split",
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    console.log("Active Users Split:", response.data);
    console.log(`Free Users: ${response.data.free_users}`);
    console.log(`Premium Users: ${response.data.premium_users}`);
    console.log(`Total Active: ${response.data.total_active_users}`);

    return response.data;
  } catch (error) {
    if (error.response) {
      // Server responded with error
      console.error("Error:", error.response.status, error.response.data);
    } else {
      // Network error
      console.error("Network Error:", error.message);
    }
    throw error;
  }
}
```

### TypeScript (Fetch)

```typescript
interface UserSplitResponse {
  free_users: number;
  premium_users: number;
  total_active_users: number;
  message: string;
}

async function getActiveUsersSplit(): Promise<UserSplitResponse> {
  const response = await fetch(
    "http://localhost:5000/api/admin/dashboard/users/split",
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

// Usage
const userSplit = await getActiveUsersSplit();
console.log(`Free users: ${userSplit.free_users}`);
console.log(`Premium users: ${userSplit.premium_users}`);
```

### React Example with Chart

```typescript
import { useEffect, useState } from "react";
import { PieChart, Pie, Cell, ResponsiveContainer, Legend } from "recharts";

interface UserSplitData {
  free_users: number;
  premium_users: number;
  total_active_users: number;
  message: string;
}

function UserDistributionChart() {
  const [data, setData] = useState<UserSplitData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchUserSplit() {
      try {
        const response = await fetch(
          "http://localhost:5000/api/admin/dashboard/users/split",
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          }
        );

        if (!response.ok) {
          throw new Error("Failed to fetch user split");
        }

        const result = await response.json();
        setData(result);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    fetchUserSplit();

    // Refresh every 30 seconds for real-time updates
    const interval = setInterval(fetchUserSplit, 30000);
    return () => clearInterval(interval);
  }, []);

  if (loading) return <div>Loading user distribution...</div>;
  if (error) return <div>Error: {error}</div>;
  if (!data) return null;

  const chartData = [
    { name: "Free Users", value: data.free_users },
    { name: "Premium Users", value: data.premium_users },
  ];

  const COLORS = ["#0088FE", "#00C49F"];

  return (
    <div className="user-distribution-chart">
      <h2>User Distribution</h2>
      <div className="stats">
        <div className="stat-card free">
          <h3>Free Users</h3>
          <p className="count">{data.free_users.toLocaleString()}</p>
          <p className="percentage">
            {((data.free_users / data.total_active_users) * 100).toFixed(1)}%
          </p>
        </div>
        <div className="stat-card premium">
          <h3>Premium Users</h3>
          <p className="count">{data.premium_users.toLocaleString()}</p>
          <p className="percentage">
            {((data.premium_users / data.total_active_users) * 100).toFixed(1)}%
          </p>
        </div>
        <div className="stat-card total">
          <h3>Total Active</h3>
          <p className="count">{data.total_active_users.toLocaleString()}</p>
        </div>
      </div>
      <ResponsiveContainer width="100%" height={300}>
        <PieChart>
          <Pie
            data={chartData}
            cx="50%"
            cy="50%"
            labelLine={false}
            label={({ name, percent }) =>
              `${name}: ${(percent * 100).toFixed(0)}%`
            }
            outerRadius={80}
            fill="#8884d8"
            dataKey="value"
          >
            {chartData.map((entry, index) => (
              <Cell
                key={`cell-${index}`}
                fill={COLORS[index % COLORS.length]}
              />
            ))}
          </Pie>
          <Legend />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export default UserDistributionChart;
```

## Business Logic

### User Filtering Rules

1. **Include Only**:
   - Users with role `USER` (customers)
   - Users with role `VENDOR` (vendors)
   - Users with status `ACTIVE`
   - Users where `deleted_at` is `null`

2. **Exclude**:
   - Admin users (ADMIN, SUB_ADMIN)
   - Guest users (GUEST)
   - Inactive users (INACTIVE status)
   - Suspended users (SUSPENDED status)
   - Deleted users (DELETED status or `deleted_at` not null)

### Subscription Type Mapping

The API determines user type based on their active subscription:

**Free Users**:

```javascript
subscription.type === "customer_trial" || subscription.type === "vendor_trial";
subscription.status === "active";
```

**Premium Users**:

```javascript
subscription.type !== "customer_trial" &&
  subscription.type !== "vendor_trial" &&
  subscription.status === "active";
```

### Performance Optimization

- **Two-Step Process**:
  1. First, fetch all active user IDs (lightweight query)
  2. Then, count subscriptions for those users (parallel execution)

- **Parallel Queries**: Free and premium counts fetched simultaneously using `Promise.all()`

- **Lean Queries**: Uses `.lean()` for faster MongoDB queries

- **Selective Fields**: Only fetches `_id` field for users

## Database Queries

### Collections Used

1. **users** - User records
   - Fields: `_id`, `role`, `status`, `deleted_at`
2. **subscriptions** - Subscription records
   - Fields: `user_id`, `type`, `status`

### Query Flow

```javascript
// Step 1: Get active user IDs
const active_users = await userModel.find({
  role: { $in: ["USER", "VENDOR"] },
  status: "ACTIVE",
  deleted_at: null,
});

// Step 2: Count by subscription type (parallel)
const [free_count, premium_count] = await Promise.all([
  // Free users
  subscriptionModel.countDocuments({
    user_id: { $in: active_user_ids },
    status: "active",
    type: { $in: ["customer_trial", "vendor_trial"] },
  }),

  // Premium users
  subscriptionModel.countDocuments({
    user_id: { $in: active_user_ids },
    status: "active",
    type: { $nin: ["customer_trial", "vendor_trial"] },
  }),
]);
```

## API Access in Swagger

Once the server is running, you can access the interactive API documentation at:

```
http://localhost:5000/api/docs
```

The endpoint will be listed under the "Dashboard" tag.

## Security

- **JWT Authentication**: All requests must include a valid JWT token
- **Role-Based Access Control**: Only admin roles (ADMIN, SUB_ADMIN) can access
- **Token Validation**: Tokens validated using JwtAuthGuard
- **Role Validation**: Roles validated using RolesGuard
- **Error Handling**: Proper error handling prevents information leakage

## Notes

- All counts are integers (whole numbers)
- Real-time data (no caching by default)
- Follows snake_case naming convention
- Excludes admin and guest accounts from user counts
- Only counts users with active subscriptions
- Returns 0 for categories with no users (not null or undefined)

## Use Cases

### 1. Dashboard Widget

Display user distribution metrics:

```typescript
<MetricCard
  title="Free Users"
  value={data.free_users}
  color="blue"
/>
<MetricCard
  title="Premium Users"
  value={data.premium_users}
  color="green"
/>
```

### 2. Business Analytics

Track conversion from free to premium:

```typescript
const conversionRate = (
  (data.premium_users / data.total_active_users) *
  100
).toFixed(2);

console.log(`Conversion Rate: ${conversionRate}%`);
```

### 3. Growth Monitoring

Compare with historical data:

```typescript
const growth = {
  free_users_growth: calculateGrowth(current.free_users, previous.free_users),
  premium_users_growth: calculateGrowth(
    current.premium_users,
    previous.premium_users
  ),
};
```

### 4. Revenue Forecasting

Estimate potential revenue:

```typescript
const potential_revenue = data.free_users * average_premium_price;
console.log(`Potential Revenue if all convert: $${potential_revenue}`);
```

## Future Enhancements

1. **Historical Trends**

   ```
   GET /api/admin/dashboard/users/split/trends?period=7d
   ```

   Returns daily snapshots for trend analysis

2. **Detailed Breakdown**

   ```
   GET /api/admin/dashboard/users/split/detailed
   ```

   Returns breakdown by user type (customers vs vendors)

3. **Conversion Metrics**

   ```
   GET /api/admin/dashboard/users/conversion-rate
   ```

   Returns free-to-premium conversion rate

4. **Segmentation**

   ```
   GET /api/admin/dashboard/users/split?segment=geography
   ```

   Returns user split by geographic region

5. **Export Functionality**

   ```
   GET /api/admin/dashboard/users/split/export?format=csv
   ```

   Export data for reports

6. **Alerts & Notifications**
   - Set up alerts when premium users drop below threshold
   - Notify when free-to-premium conversion rate changes

## Acceptance Criteria Validation

✅ **Given** the system has active users with different subscription types  
**When** the API is called  
**Then** it returns the total number of active Free and Premium users ✓

✅ **Given** no users exist in one category (e.g., Premium)  
**When** the API is called  
**Then** it returns zero for that category ✓

✅ **Given** the API call is unauthorized  
**When** the request is made without valid admin credentials  
**Then** the system returns a 401 Unauthorized error ✓

✅ **Given** the database or service is unavailable  
**When** the API is called  
**Then** the system returns 500 Internal Server Error ✓

## Integration Checklist

- ✅ Secured with role-based access (admin only)
- ✅ JSON response format with clear keys
- ✅ Data pulled from active user base only
- ✅ Excludes suspended/deleted accounts
- ✅ Supports real-time dashboard updates
- ✅ Proper error handling (401, 403, 500)
- ✅ Performance optimized queries
- ✅ Comprehensive documentation
