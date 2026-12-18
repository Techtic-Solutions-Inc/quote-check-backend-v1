# Deleted User Status Implementation

This document describes the implementation of the DELETED user status and all related changes made to handle deleted users throughout the system.

## Changes Made

### 1. **Updated User Status Constants** (`/src/common/constants/user-status.constant.ts`)

- Added `DELETED = "DELETED"` to `UserStatusEnum`
- Added `[UserStatusEnum.DELETED]: "Deleted"` to `USER_STATUS_LABELS`

### 2. **Updated User Schema** (`/src/database/schemas/user.schema.ts`)

- The `deleted_at` field was already present in the schema
- No additional changes needed as the field already exists

### 3. **Updated Customer Status Management** (`/src/modules/customer/`)

- **Customer Status DTO**: No changes needed - already supports all UserStatusEnum values
- **Customer Service**: Updated `updateCustomerStatus` method to:
  - Set `deleted_at` timestamp when status is changed to DELETED
  - Clear `deleted_at` when status is changed from DELETED
  - Clear `suspension_reason` when status is DELETED
  - No deletion reason field added (as requested)

### 4. **Updated Authentication System** (`/src/modules/auth/`)

- **Login Methods**: Updated both `loginUser` and `loginVendor` to:
  - Check for DELETED status before checking ACTIVE status
  - Throw "User account has been deleted" error for deleted users
- **Forgot Password Methods**: Updated both customer and vendor forgot password to:
  - Check for DELETED status before checking ACTIVE status
  - Throw "Account has been deleted" error for deleted users
- **Get Current User**: Updated to return null for deleted users
- **Profile DTOs**: No changes needed - already supports all UserStatusEnum values

### 5. **Updated JWT Strategy** (`/src/common/strategies/jwt.strategy.ts`)

- Added check for DELETED status in token validation
- Throws "User account has been deleted" error for deleted users
- Prevents deleted users from accessing protected routes

### 6. **Updated Customer List APIs** (`/src/modules/customer/`)

- **Customer List DTO**: Already supports filtering by all UserStatusEnum values including DELETED
- **Customer Response DTO**: Already includes `deleted_at` field
- **Customer Service**: No changes needed - filtering by status already works

## Key Features

### **Soft Delete Implementation**

- Users are marked as DELETED but not physically removed from database
- `deleted_at` timestamp is automatically set when status changes to DELETED
- `deleted_at` is cleared when status changes from DELETED

### **Security Measures**

- Deleted users cannot login (both customer and vendor login)
- Deleted users cannot use forgot password functionality
- Deleted users cannot access protected routes (JWT validation fails)
- Deleted users are excluded from profile retrieval

### **Admin Management**

- Admins can change user status to DELETED through customer status update API
- Admins can restore deleted users through the restore API
- Admins can filter customer lists by DELETED status
- No deletion reason required (as requested)

### **Data Integrity**

- Existing `deleted_at` field in user schema is utilized
- No additional database fields needed
- Maintains referential integrity with other collections

## API Usage

### **Setting User Status to DELETED**

```http
PATCH /customers/admin/{customerId}/status
Content-Type: application/json

{
  "status": "DELETED"
}
```

### **Restoring Deleted User**

```http
PATCH /customers/admin/{customerId}/restore
```

**Note**: No request body required - only the customer ID in the URL path.

### **Filtering Deleted Users**

```http
GET /customers/admin?status=DELETED
```

### **Error Responses for Deleted Users**

- **Login**: `401 Unauthorized - User account has been deleted`
- **Forgot Password**: `403 Forbidden - Account has been deleted`
- **JWT Validation**: `401 Unauthorized - User account has been deleted`

### **Registration with Deleted User Email**

- If a user tries to register with an email that belongs to a deleted user, the deleted user is automatically removed and registration continues
- This allows users to re-register with the same email after their account was deleted

## Database Impact

- No new fields added to user schema
- Existing `deleted_at` field is now properly utilized
- No migration needed as the field already exists
- Maintains backward compatibility

## Testing Considerations

1. **Login Tests**: Verify deleted users cannot login
2. **JWT Tests**: Verify deleted users cannot access protected routes
3. **Admin Tests**: Verify admins can set and filter by DELETED status
4. **Forgot Password Tests**: Verify deleted users cannot reset passwords
5. **Profile Tests**: Verify deleted users return null from profile endpoints

## Backward Compatibility

- All existing APIs continue to work as before
- No breaking changes to existing functionality
- DELETED status is treated as a new status option
- Existing users are not affected
