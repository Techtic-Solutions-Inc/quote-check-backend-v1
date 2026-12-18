# Email Verification System

This document describes the email verification system implemented for customer user signup flow in the QuoteCheckIt.com backend.

## Overview

The email verification system ensures that users verify their email addresses after signing up before they can log in to the system. This adds an extra layer of security and ensures valid email addresses.

## Email Verification Flow

1. **User Registration**: User signs up with email
2. **Token Generation**: System generates secure verification token
3. **Email Sending**: Verification email sent with backend verification link
4. **User Clicks Link**: User clicks verification link in email (goes to backend)
5. **Token Validation**: Backend validates token and marks email as verified
6. **Account Activation**: User can now login with verified account

**Note**: Verification links now point to the backend static template page for security and direct processing.

## Architecture

### 1. Static File Serving

The backend serves the `email-verification-page.html` template using NestJS's `ServeStaticModule`:

```typescript
// src/app.module.ts
ServeStaticModule.forRoot({
  rootPath: join(__dirname, '..', 'static'),
  serveRoot: '/static',
}),
```

**Key Points:**

- Template files are stored in the `static/` directory
- Files are served at the `/static` route prefix
- No backend URL configuration needed in the template

### 2. Template Access URL

The email verification template is accessible at:

```
GET /static/email-verification-page.html?token=<verification_token>
```

**Example URLs:**

- Development: `http://localhost:5000/static/email-verification-page.html?token=abc123`
- Production: `https://api.example.com/static/email-verification-page.html?token=abc123`

### 3. Relative API Calls

The template makes API calls using relative URLs:

```javascript
// Line 290 in email-verification-page.html
const VERIFY_ENDPOINT = "/api/auth/verify-email";
const RESEND_ENDPOINT = "/api/auth/resend-verification";

// API calls use relative URLs
const response = await fetch(VERIFY_ENDPOINT, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ token }),
});
```

**Key Benefits:**

- ✅ No hardcoded backend URLs
- ✅ Works in any environment automatically
- ✅ Easy deployment across different domains
- ✅ No configuration changes needed

## Features

- **Secure Token Generation**: Uses cryptographically secure random tokens
- **Time-Limited Tokens**: Tokens expire after 1 hour (based on created_at timestamp)
- **Email Verification**: Users must click verification link to activate account
- **Resend Functionality**: Users can request new verification emails
- **Login Protection**: Unverified users cannot log in
- **Professional Email Templates**: Beautiful Handlebars templates with responsive design
- **SMTP Integration**: Uses @nestjs-modules/mailer with nodemailer
- **Branded Design**: QuoteCheckIt.com branding with #D82F44 and black color scheme
- **Environment Agnostic**: Template works in any deployment environment without code changes

## Implementation Details

### 1. File Structure

```
quote-check-backend/
├── static/
│   └── email-verification-page.html    # Email verification template
├── src/
│   ├── app.module.ts                   # Static file configuration
│   └── modules/auth/auth.service.ts    # Email verification logic
└── nest-cli.json                       # Build configuration
```

### 2. Build Configuration

The `nest-cli.json` ensures static files are copied to the build output:

```json
{
  "compilerOptions": {
    "assets": [
      {
        "include": "../static/**/*",
        "outDir": "dist/static"
      }
    ]
  }
}
```

### 3. Environment-Based URL Generation

The backend generates email verification links based on the `BACKEND_URL` environment variable:

```typescript
// src/modules/auth/auth.service.ts
const backendUrl = process.env.BACKEND_URL || "http://localhost:5000";
const verificationUrl = `${backendUrl}/static/email-verification-page.html?token=${resetToken}`;
```

**Environment Variables:**

```bash
# Development
BACKEND_URL=http://localhost:5000

# Production
BACKEND_URL=https://api.example.com
```

## How It Works

### 1. Email Verification Flow

```mermaid
sequenceDiagram
    participant U as User
    participant B as Backend
    participant E as Email Service
    participant T as Template

    U->>B: POST /api/auth/register
    B->>B: Generate verification token
    B->>B: Create verification link with BACKEND_URL
    B->>E: Send email with verification link
    E->>U: Email with verification link
    U->>T: Click link → /static/email-verification-page.html?token=xyz
    T->>B: POST /api/auth/verify-email (relative URL)
    B->>U: Email verified successfully
```

### 2. URL Resolution

When a user clicks the verification link:

1. **Email Link**: `https://api.example.com/static/email-verification-page.html?token=xyz`
2. **Template Loads**: Browser requests the HTML file from the same domain
3. **API Call**: Template makes relative request to `/api/auth/verify-email`
4. **Full URL**: Browser automatically resolves to `https://api.example.com/api/auth/verify-email`

### 3. CORS Handling

The backend is configured to handle CORS for the same domain:

```typescript
// src/main.ts
app.enableCors({
  origin: (origin, callback) => {
    // Allow requests from the same domain
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    // ... other CORS logic
  },
  credentials: true,
});
```

## Benefits of This Approach

### 1. **Environment Agnostic**

- Template works in development, staging, and production
- No code changes needed when deploying to different domains
- Automatic URL resolution based on current domain

### 2. **Security**

- API calls are made to the same domain serving the template
- No cross-origin requests for sensitive operations
- Token validation happens on the same backend

### 3. **Maintenance**

- Single template file works across all environments
- No need to update URLs when changing deployment
- Easy to test locally and deploy to production

### 4. **Performance**

- Static files are served efficiently by NestJS
- No additional HTTP requests to external domains
- Fast loading and rendering

## Configuration Examples

### Development Environment

```bash
# .env
NODE_ENV=development
PORT=5000
BACKEND_URL=http://localhost:5000

# Template will be accessible at:
# http://localhost:5000/static/email-verification-page.html
```

### Production Environment

```bash
# .env
NODE_ENV=production
PORT=5000
BACKEND_URL=https://api.ai-professor.com

# Template will be accessible at:
# https://api.ai-professor.com/static/email-verification-page.html
```

### Docker Deployment

```yaml
# docker-compose.yml
environment:
  - NODE_ENV=production
  - BACKEND_URL=https://api.example.com
  - PORT=5000
```

## Testing

### 1. Local Testing

```bash
# Start the backend
npm run start:dev

# Access template
curl http://localhost:5000/static/email-verification-page.html

# Test with token
curl "http://localhost:5000/static/email-verification-page.html?token=test123"
```

### 2. API Testing

```bash
# Test email verification API
curl -X POST http://localhost:5000/api/auth/verify-email \
  -H "Content-Type: application/json" \
  -d '{"token": "test123"}'

# Test resend verification API
curl -X POST http://localhost:5000/api/auth/resend-verification \
  -H "Content-Type: application/json" \
  -d '{"email": "test@example.com"}'
```

## Troubleshooting

### Common Issues

1. **Template Not Found (404)**
   - Check if `static/` directory exists
   - Verify `ServeStaticModule` configuration
   - Ensure files are copied during build

2. **API Calls Failing**
   - Check if template is served from correct domain
   - Verify CORS configuration
   - Ensure relative URLs are correct

3. **Environment Variables**
   - Verify `BACKEND_URL` is set correctly
   - Check if environment variables are loaded
   - Restart server after environment changes

### Debug Steps

1. **Check Static File Serving**

   ```bash
   curl -I http://localhost:5000/static/email-verification-page.html
   ```

2. **Verify Build Output**

   ```bash
   ls -la dist/static/
   ```

3. **Check Environment Variables**
   ```bash
   echo $BACKEND_URL
   ```

## Best Practices

### 1. **Template Design**

- Always use relative URLs for API calls
- Avoid hardcoded domain names
- Use environment-based configuration

### 2. **Security**

- Validate tokens server-side
- Implement rate limiting
- Use HTTPS in production

### 3. **Deployment**

- Set correct `BACKEND_URL` for each environment
- Use environment-specific configuration files
- Test templates in each environment

### 4. **Monitoring**

- Log template access
- Monitor API call success rates
- Track email verification completion rates

### Database Schema Changes

The `User` schema has been extended with email verification fields:

```typescript
@Prop({ type: Object })
email_verification_token?: {
  token: string;
  created_at: Date;
};
```

**Key Changes:**

- **Object Structure**: Token and timestamp are stored together in a single object
- **Compound Index**: `{ "email_verification_token.token": 1, "email_verification_token.created_at": 1 }`
- **1 Hour Expiry**: Tokens expire 1 hour after creation (instead of 24 hours)
- **Automatic Cleanup**: MongoDB TTL index automatically removes expired tokens

### New Services

1. **EmailService** (`src/common/services/email.service.ts`)
   - Integrates with @nestjs-modules/mailer
   - Uses Handlebars templates for professional emails
   - Includes fallback logging for development/testing
   - Supports multiple email providers (Gmail, SendGrid, AWS SES, etc.)

2. **VerificationTokenUtil** (`src/common/utils/verification-token.util.ts`)
   - Generates secure random tokens
   - Calculates expiry based on created_at timestamp
   - Provides utility functions for token validation
   - Default expiry: 1 hour

3. **AppMailerModule** (`src/common/mailer/mailer.module.ts`)
   - Configures the mailer service
   - Supports Handlebars templates
   - Configurable SMTP settings

### Email Templates

**Handlebars Template** (`src/common/templates/email-verification.hbs`):

- Professional HTML design with CSS styling
- Responsive layout for mobile devices
- Clear call-to-action button
- Manual link option
- 1-hour expiry warning
- Security notice
- Dynamic content using Handlebars syntax
- **Branded Design**: QuoteCheckIt.com colors (#D82F44 and black)

**Template Variables:**

- `{{firstName}}` - User's first name
- `{{lastName}}` - User's last name
- `{{verificationUrl}}` - Complete verification URL
- `{{currentYear}}` - Current year for copyright

**Color Scheme:**

- **Primary Color**: #D82F44 (red) - Used for headers, buttons, and accents
- **Secondary Color**: #000000 (black) - Used for text and footer
- **Background**: White with subtle gray accents
- **Professional**: Clean, modern design that reflects QuoteCheckIt.com branding

### New API Endpoints

1. **POST /auth/verify-email**
   - Verifies user email using token
   - Marks account as verified
   - Clears verification token object

2. **POST /auth/resend-verification**
   - Resends verification email
   - Generates new token with new timestamp
   - Useful when original token expires

### Updated Endpoints

1. **POST /auth/register** (Customer)
   - Now generates verification token object
   - Sends verification email via SMTP
   - Sets `is_email_verified: false`

2. **POST /auth/register/vendor**
   - Same as customer registration
   - Includes vendor profile creation

3. **POST /auth/login** and **POST /auth/login/vendor**
   - Now check `is_email_verified` status
   - Block login for unverified users

## Email Configuration

### SMTP Settings

The system supports multiple SMTP providers:

```bash
# Gmail (with App Password)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-16-digit-app-password

# SendGrid
SMTP_HOST=smtp.sendgrid.net
SMTP_PORT=587
SMTP_USER=apikey
SMTP_PASS=your-sendgrid-api-key

# AWS SES
SMTP_HOST=email-smtp.us-east-1.amazonaws.com
SMTP_PORT=587
SMTP_USER=your-ses-smtp-username
SMTP_PASS=your-ses-smtp-password
```

### Environment Variables

Required environment variables:

```bash
# Backend URL for verification links
BACKEND_URL=https://yourdomain.com

# Frontend URL (optional, for redirects)
FRONTEND_URL=https://yourdomain.com

# SMTP Configuration
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password

# JWT Configuration
JWT_SECRET=your-secret-key
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=7d
```

## Branding & Design

### QuoteCheckIt.com Identity

The email system uses consistent branding:

- **Company Name**: QuoteCheckIt.com
- **Primary Color**: #D82F44 (red)
- **Secondary Color**: #000000 (black)
- **Typography**: Segoe UI font family
- **Logo**: Prominent display in header and footer

### Design Elements

- **Header**: Red background (#D82F44) with white text
- **Buttons**: Red background with hover effects
- **Footer**: Black background with white text
- **Accents**: Red borders and highlights
- **Professional**: Clean, modern, and mobile-responsive

## Security Features

- **Cryptographically Secure Tokens**: Uses Node.js crypto module
- **Time-Limited Tokens**: 1-hour expiry (configurable)
- **Unique Tokens**: Each token is unique per user
- **Object Structure**: Token and timestamp stored together
- **Compound Indexing**: Optimized database queries
- **HTTPS Links**: Verification links use secure URLs
- **SMTP Authentication**: Secure email delivery
- **No Pre-Authentication**: Users must verify email before receiving tokens

### Why No Tokens on Registration?

The system follows security best practices by **NOT** returning authentication tokens during registration:

1. **Email Verification Required**: Users must prove they own the email address
2. **Prevents Unauthorized Access**: Unverified users cannot access protected resources
3. **Security Compliance**: Follows OAuth 2.0 and security standards
4. **Better User Flow**: Clear separation between registration and authentication
5. **Audit Trail**: Verification creates a clear audit trail of user actions

**Correct Flow:**

```
Registration → Email Verification → Login → Authentication Tokens
```

**Incorrect Flow (Security Risk):**

```
Registration → Authentication Tokens (❌ Unverified user can access system)
```

## Database Optimization

### Indexes

```typescript
// Compound index for efficient token lookups
UserSchema.index({
  "email_verification_token.token": 1,
  "email_verification_token.created_at": 1,
});

// Other indexes
UserSchema.index({ role: 1 });
UserSchema.index({ role_id: 1 });
UserSchema.index({ is_active: 1 });
UserSchema.index({ is_email_verified: 1 });
```

### Token Structure

```typescript
email_verification_token: {
  token: "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6",
  created_at: "2024-01-15T10:30:00.000Z"
}
```

## Usage Flow

1. **User Registration**
   - User signs up with email/password
   - System generates verification token object
   - Verification email sent via SMTP
   - User account created but unverified

2. **Email Verification**
   - User clicks verification link
   - System validates token and timestamp
   - Account marked as verified
   - User can now log in

3. **Resend Verification** (if needed)
   - User requests new verification email
   - System generates new token object
   - New email sent via SMTP

## Error Handling

The system includes comprehensive error handling:

- **Invalid Token**: 404 Not Found
- **Expired Token**: 400 Bad Request
- **Already Verified**: 400 Bad Request
- **User Not Found**: 404 Not Found
- **SMTP Failures**: Fallback to console logging

## Testing

The system is ready for testing with:

- **SMTP Integration**: Real email delivery
- **Fallback Logging**: Console output if SMTP fails
- **Template Rendering**: Handlebars template engine
- **Error Handling**: Comprehensive error scenarios
- **Input Validation**: Request/response validation
- **Branding**: QuoteCheckIt.com design and colors

## Production Deployment

For production deployment:

1. **Configure SMTP**: Set up production SMTP provider
2. **Environment Variables**: Set production values
3. **Frontend URL**: Update to production domain
4. **SSL/TLS**: Ensure HTTPS for verification links
5. **Monitoring**: Monitor email delivery rates
6. **Rate Limiting**: Consider adding rate limiting for resend
7. **Branding**: Ensure QuoteCheckIt.com branding consistency

## Future Enhancements

- **Email Templates**: More template variations
- **SMS Verification**: Add phone number verification
- **Rate Limiting**: Prevent abuse of resend functionality
- **Webhook Support**: Notify external systems
- **Analytics**: Track email open rates and verification success
- **A/B Testing**: Test different email templates
- **Brand Customization**: Additional branding options

## API Documentation

All endpoints are documented with Swagger/OpenAPI and include:

- Request/response schemas
- Error codes and messages
- Example requests
- Authentication requirements
- Rate limiting information

## Conclusion

The email verification template implementation demonstrates a robust approach to serving static files and making API calls without hardcoded URLs. By using relative URLs and environment-based configuration, the system works seamlessly across different deployment environments while maintaining security and performance.

This pattern ensures that:

- **No code changes** are needed when deploying to different domains
- **Environment variables** control the backend URL for email links
- **Relative URLs** automatically resolve to the correct domain
- **Static files** are efficiently served by NestJS
- **Security** is maintained with same-domain API calls

The implementation follows the same architectural pattern as the reset password system, providing consistency across the authentication flow and making the codebase more maintainable and deployable.
