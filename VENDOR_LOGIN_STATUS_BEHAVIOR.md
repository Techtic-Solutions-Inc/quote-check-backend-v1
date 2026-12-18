# Vendor Login API - Business Profile Status Behavior

## Overview

The vendor login API (`POST /auth/login/vendor`) now properly handles different business profile statuses and provides appropriate responses based on the vendor's approval status.

## Business Profile Statuses

The system supports the following vendor statuses:

- **PENDING**: Business profile submitted and awaiting admin approval (Login blocked)
- **VERIFIED**: Business profile approved by admin (Login allowed)
- **REJECTED**: Business profile rejected by admin (Login blocked)
- **SUSPENDED**: Vendor account suspended by admin (Login blocked)

**Note**: Only vendors with VERIFIED status can successfully log in. All other statuses (PENDING, REJECTED, SUSPENDED) will result in a 403 Forbidden response with appropriate error messages.

## Login Behavior by Status

### 1. PENDING Status

- **Login**: ❌ Blocked
- **Response**: 403 Forbidden with pending approval message
- **Error Message**: Includes information about pending approval and support contact

```json
{
  "statusCode": 403,
  "message": {
    "message": "Your business profile is pending admin approval. Please wait for approval or contact support at support@quotecheckit.com for assistance.",
    "rejection_note": null,
    "status": "PENDING",
    "support_email": "support@quotecheckit.com"
  },
  "error": "Forbidden"
}
```

### 2. VERIFIED Status

- **Login**: ✅ Allowed
- **Response**: Standard success response
- **Message**: "Vendor login successful"
- **Vendor Data**: Includes status and rejection_note (if any)

```json
{
  "user": { ... },
  "vendor": {
    "id": "vendor_id",
    "status": "VERIFIED",
    "has_business_profile": true,
    "rejection_note": null
  },
  "access_token": "...",
  "refresh_token": "...",
  "message": "Vendor login successful"
}
```

### 3. REJECTED Status

- **Login**: ❌ Blocked
- **Response**: 403 Forbidden with detailed error message and structured data
- **Error Message**: Includes rejection reason and support contact
- **Support Email**: Configurable via `SUPPORT_EMAIL` environment variable

```json
{
  "statusCode": 403,
  "message": {
    "message": "Your business profile has been rejected. Reason: Business license document is not clear. Please upload a clearer copy. Please contact support at support@quotecheckit.com for assistance.",
    "rejection_note": "Business license document is not clear. Please upload a clearer copy.",
    "status": "REJECTED",
    "support_email": "support@quotecheckit.com"
  },
  "error": "Forbidden"
}
```

### 4. SUSPENDED Status

- **Login**: ❌ Blocked
- **Response**: 403 Forbidden with support contact and structured data
- **Error Message**: Includes support contact information

```json
{
  "statusCode": 403,
  "message": {
    "message": "Your vendor account has been suspended. Please contact support at support@quotecheckit.com for assistance.",
    "rejection_note": null,
    "status": "SUSPENDED",
    "support_email": "support@quotecheckit.com"
  },
  "error": "Forbidden"
}
```

## Environment Configuration

Add the following environment variable to configure the support email:

```bash
# Support email for vendor rejection/suspension notifications
SUPPORT_EMAIL=support@quotecheckit.com
```

If not configured, defaults to `support@quotecheckit.com`.

## API Documentation Updates

The API documentation has been updated to reflect:

- Business profile status checking
- Support contact information in error responses
- Detailed error messages for rejected/suspended accounts
- Only VERIFIED vendors can login (PENDING, REJECTED, SUSPENDED are blocked)
- Structured error responses with proper Swagger documentation

## Error Handling

The system follows the user's preferences for error handling:

- ✅ Uses proper exceptions (ForbiddenException) instead of manual response objects
- ✅ Provides clear, descriptive error messages
- ✅ Includes support contact information for user assistance
- ✅ Maintains consistent error response format
- ✅ Returns structured error data with `message`, `rejection_note`, `status`, and `support_email` fields

### Structured Error Response

When a vendor login is blocked due to rejected or suspended status, the error response includes:

- **`message`**: Human-readable error message with full context
- **`rejection_note`**: Specific rejection reason from admin (null for suspended accounts)
- **`status`**: Current vendor status (REJECTED or SUSPENDED)
- **`support_email`**: Support contact email for assistance

This structured approach allows frontend applications to:

- Display specific rejection reasons to users
- Show appropriate UI based on status
- Provide direct support contact information
- Handle different error scenarios programmatically

## Testing Scenarios

To test the different scenarios:

1. **Create a vendor with PENDING status** - Should block login with pending approval message
2. **Create a vendor with VERIFIED status** - Should allow normal login
3. **Create a vendor with REJECTED status** - Should block login with rejection reason
4. **Create a vendor with SUSPENDED status** - Should block login with suspension message

## Implementation Details

### Files Modified

1. **`src/modules/auth/auth.service.ts`**
   - Added business profile status checking logic
   - Implemented proper error handling for rejected/suspended vendors
   - Added support email configuration

2. **`src/modules/auth/dto/vendor-profile.dto.ts`**
   - Added `status` field with VendorStatusEnum
   - Added `rejection_note` field for admin feedback

3. **`src/modules/auth/auth.controller.ts`**
   - Updated API documentation to reflect new behavior
   - Added detailed error response descriptions
   - Updated Swagger documentation to show only VERIFIED vendors can login

4. **`src/modules/auth/dto/vendor-login-error.dto.ts`** (New file)
   - Created structured error response DTO for Swagger documentation
   - Includes message, rejection_note, status, and support_email fields

5. **`ENV_EXAMPLE.md`**
   - Added SUPPORT_EMAIL configuration example

### Key Features

- **Status-aware login**: Different behavior based on business profile status
- **Informative messages**: Clear communication about account status
- **Support integration**: Automatic inclusion of support contact information
- **Configurable support email**: Environment-based support email configuration
- **Consistent error handling**: Follows established patterns for error responses
