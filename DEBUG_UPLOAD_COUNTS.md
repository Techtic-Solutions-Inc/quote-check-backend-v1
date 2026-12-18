# Debug Upload Counts Issue

## Problem

The `lifetime_uploads` and `current_cycle_uploads` are showing as 0 in the API response.

## Root Cause Analysis

The issue was in the service logic where upload counts were always calculated for the **authenticated user** (`user._id`) instead of the **target user** when admin/subadmin queries with a specific `user_id`.

## Fix Applied

### Before (Incorrect):

```typescript
// Always used authenticated user's ID
const lifetime_uploads = await this.quoteUploadModel.countDocuments({
  uploader_id: new Types.ObjectId(user._id), // ❌ Wrong user ID
  deleted_at: { $exists: false },
});
```

### After (Fixed):

```typescript
// Use target user ID (either from query or authenticated user)
const targetUserId = query.user_id
  ? new Types.ObjectId(query.user_id)
  : new Types.ObjectId(user._id);

const lifetime_uploads = await this.quoteUploadModel.countDocuments({
  uploader_id: targetUserId, // ✅ Correct user ID
  deleted_at: { $exists: false },
});
```

## Debug Endpoint Added

I've added a debug endpoint to help troubleshoot upload count issues:

### Debug Endpoint

```
GET /api/quote/uploads/debug?user_id=USER_ID
```

**Access**: Admin/SubAdmin only

**Response Example**:

```json
{
  "success": true,
  "user_id": "507f1f77bcf86cd799439011",
  "target_user_id": "507f1f77bcf86cd799439011",
  "total_uploads_in_db": 5,
  "lifetime_uploads": 5,
  "current_cycle_uploads": 2,
  "start_of_month": "2024-01-01T00:00:00.000Z",
  "uploads": [
    {
      "id": "507f1f77bcf86cd799439012",
      "file_name": "electrical_quote.pdf",
      "created_at": "2024-01-15T10:30:00.000Z",
      "uploader_id": "507f1f77bcf86cd799439011"
    }
  ],
  "message": "Debug information retrieved successfully"
}
```

## Testing Steps

### 1. Test Regular User (No user_id in query)

```bash
curl -X GET "http://localhost:3000/api/quote/uploads" \
  -H "Authorization: Bearer USER_JWT_TOKEN"
```

**Expected**: Counts should show for the authenticated user

### 2. Test Admin Query (With user_id)

```bash
curl -X GET "http://localhost:3000/api/quote/uploads?user_id=507f1f77bcf86cd799439011" \
  -H "Authorization: Bearer ADMIN_JWT_TOKEN"
```

**Expected**: Counts should show for the specified user_id

### 3. Debug Endpoint

```bash
curl -X GET "http://localhost:3000/api/quote/uploads/debug?user_id=507f1f77bcf86cd799439011" \
  -H "Authorization: Bearer ADMIN_JWT_TOKEN"
```

**Expected**: Detailed debug information showing actual uploads in database

## Common Issues to Check

### 1. User ID Format

- Ensure user IDs are valid MongoDB ObjectIds
- Check if the user_id parameter is being passed correctly

### 2. Database Records

- Verify that uploads exist in the database for the target user
- Check if `deleted_at` field is properly set (should be `null` or not exist)

### 3. Date Range

- Current cycle uses start of current month
- Verify that uploads have `created_at` dates within the expected range

### 4. User Access

- Regular users can only see their own uploads
- Admin/SubAdmin can see any user's uploads when `user_id` is specified

## Logging Added

The service now includes debug logging:

```typescript
this.logger.debug(
  `Calculating upload counts for user: ${targetUserId.toString()}, query.user_id: ${query.user_id}, authenticated user: ${user._id}`
);
this.logger.debug(
  `Upload counts - Lifetime: ${lifetime_uploads}, Current cycle: ${current_cycle_uploads}, Start of month: ${startOfMonth.toISOString()}`
);
```

Check the application logs to see what user IDs are being used and what counts are calculated.

## Expected Behavior After Fix

- **Regular users**: `lifetime_uploads` and `current_cycle_uploads` show their own upload counts
- **Admin/SubAdmin without user_id**: Shows their own upload counts
- **Admin/SubAdmin with user_id**: Shows the specified user's upload counts
- **Debug endpoint**: Shows detailed information about uploads in the database
