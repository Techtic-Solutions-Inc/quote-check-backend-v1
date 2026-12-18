# Forgot Password Implementation

## Overview

This document describes the complete forgot password functionality implemented in the QuoteCheckIt.com backend, following the same design patterns and color theme as the existing email verification system.

## Features Implemented

### 1. Database Schema Updates

- Added `password_reset_token` field to User schema
- Includes token and creation timestamp
- Added database index for efficient token lookups

### 2. API Endpoints

#### POST `/api/auth/forgot-password`

- **Purpose**: Request a password reset
- **Request Body**: `{ "email": "user@example.com" }`
- **Response**: Success message (same message regardless of email existence for security)
- **Security**: Doesn't reveal if email exists or not

#### POST `/api/auth/reset-password`

- **Purpose**: Reset password using token
- **Request Body**:
  ```json
  {
    "token": "reset_token_from_email",
    "password": "NewPassword123!",
    "confirm_password": "NewPassword123!"
  }
  ```
- **Response**: Success message on completion

### 3. Email Templates

- **Template**: `src/common/templates/password-reset.hbs`
- **Styling**: Matches existing email verification template
- **Colors**: Uses the same `#D82F44` brand color
- **Content**: Includes security notices and expiry information

### 4. Reset Password Page

- **Location**: `static/reset-password-page.html` and `src/static/reset-password-page.html`
- **Design**: Matches email verification page styling
- **Features**:
  - Password strength validation
  - Password visibility toggle
  - Real-time validation feedback
  - Responsive design
  - Auto-redirect to login page after success
  - **Role-based redirects**: Different frontend URLs for users vs vendors

### 5. Role-Based Functionality

- **User Detection**: Reset links include user role as URL parameter
- **Dynamic Branding**: Page title and messaging adapts based on user role
- **Smart Redirects**:
  - **Regular Users**: Redirected to `http://23.239.4.160:4567/login`
  - **Vendors**: Redirected to `http://23.239.4.160:4568/login`
- **URL Format**: `/static/reset-password-page.html?token=abc123&role=VENDOR`

## User Flow

### Step 1: User Requests Password Reset

1. User visits frontend and enters email
2. Frontend calls `/api/auth/forgot-password`
3. Backend generates secure reset token
4. Email sent with reset link
5. User receives email with reset button

### Step 2: User Clicks Reset Link

1. Email contains link: `/static/reset-password-page.html?token=abc123...&role=USER` or `/static/reset-password-page.html?token=abc123...&role=VENDOR`
2. User clicks link and lands on reset password page
3. Page validates token presence in URL and detects user role
4. Page branding updates based on role (different title and messaging for vendors)

### Step 3: User Resets Password

1. User enters new password (with validation)
2. Frontend calls `/api/auth/reset-password`
3. Backend validates token and updates password
4. Success message shown
5. Auto-redirect to appropriate login page based on role:
   - **Regular Users**: Redirected to `http://23.239.4.160:4567/login`
   - **Vendors**: Redirected to `http://23.239.4.160:4568/login`

## Security Features

### Token Security

- 32-character hexadecimal tokens
- 1-hour expiration
- Single-use tokens (cleared after use)
- Secure random generation using crypto module

### Password Requirements

- Minimum 8 characters
- At least one uppercase letter
- At least one lowercase letter
- At least one number
- At least one special character (@$!%\*?&)

### Security Best Practices

- No user enumeration (same response for all emails)
- Token expiration
- Secure password hashing
- HTTPS-only links
- No sensitive data in logs

## Color Theme

The implementation uses the exact same color scheme as the email verification system:

- **Primary**: `#D82F44` (brand red)
- **Background**: Linear gradient from `#667eea` to `#764ba2`
- **Success**: `#28a745` (green)
- **Error**: `#dc3545` (red)
- **Warning**: `#ffc107` (yellow)
- **Info**: `#17a2b8` (blue)

## File Structure

```
src/
├── modules/auth/
│   ├── dto/
│   │   ├── forgot-password.dto.ts
│   │   └── reset-password.dto.ts
│   ├── auth.service.ts (updated)
│   └── auth.controller.ts (updated)
├── common/
│   ├── services/
│   │   └── email.service.ts (updated)
│   └── templates/
│       └── password-reset.hbs
├── database/schemas/
│   └── user.schema.ts (updated)
└── static/
    └── reset-password-page.html
```

## Testing the Implementation

### 1. Test Forgot Password

```bash
curl -X POST http://localhost:5000/api/auth/forgot-password \
  -H "Content-Type: application/json" \
  -d '{"email": "test@example.com"}'
```

### 2. Test Reset Password

```bash
curl -X POST http://localhost:5000/api/auth/reset-password \
  -H "Content-Type: application/json" \
  -d '{
    "token": "token_from_email",
    "password": "NewPassword123!",
    "confirm_password": "NewPassword123!"
  }'
```

## Environment Variables

Ensure these are set in your `.env` file:

```bash
BACKEND_URL=http://localhost:5000  # or your production URL
JWT_SECRET=your-secret-key
```

## Frontend Integration

The reset password page is designed to work with your existing frontend at `http://23.239.4.160:4567`. After successful password reset, users are automatically redirected to the login page.

## Error Handling

- Invalid/expired tokens return appropriate error messages
- Network errors show user-friendly messages
- Form validation provides real-time feedback
- Failed attempts allow users to try again

## Maintenance Notes

- Tokens automatically expire after 1 hour
- Expired tokens are cleaned up when users attempt to use them
- Email templates can be customized in the `.hbs` files
- Color scheme can be updated in the CSS variables
