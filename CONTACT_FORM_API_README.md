# Contact Form API Implementation

This document provides a comprehensive overview of the Contact Form API implementation for the Quote Check Platform.

## Overview

The Contact Form API allows public users to submit inquiries, feedback, and questions through a contact form. The system automatically sends confirmation emails to users and notification emails to the admin team.

## Features

- ✅ Public contact form submission endpoint
- ✅ Server-side validation with detailed error messages
- ✅ Automatic confirmation emails to users
- ✅ Admin notification emails for new submissions
- ✅ Database storage with proper indexing
- ✅ Admin endpoints for managing submissions
- ✅ Admin reply functionality with email notifications
- ✅ Spam prevention with IP address tracking
- ✅ Professional email templates

## API Endpoints

### Public Endpoints

#### Submit Contact Form

```
POST /contact/submit
```

**Request Body:**

```json
{
  "name": "John Doe",
  "email": "john.doe@example.com",
  "subject": "Website Inquiry",
  "message": "I would like to know more about your services.",
  "ip_address": "192.168.1.1"
}
```

**Response:**

```json
{
  "message": "Thank you for your message. We'll get back to you soon!",
  "timestamp": "2024-01-15T10:30:00.000Z"
}
```

### Admin Endpoints (Requires Authentication)

#### Get All Contact Form Submissions

```
GET /contact/admin/submissions?page=1&limit=10
```

#### Get Contact Form by ID

```
GET /contact/admin/submissions/:id
```

#### Mark Contact Form as Processed

```
PUT /contact/admin/submissions/:id/process
```

**Request Body:**

```json
{}
```

#### Reply to Contact Form Submission

```
POST /contact/admin/submissions/:id/reply
```

**Request Body:**

```json
{
  "admin_reply": "Thank you for your inquiry. We will review your request and get back to you within 24 hours."
}
```

**Response:**

```json
{
  "message": "Reply sent successfully to customer",
  "replied_at": "2024-01-15T10:30:00.000Z"
}
```

## Database Schema

### ContactForm Collection

```typescript
{
  _id: ObjectId,
  name: string,           // Required, 2-100 characters
  email: string,          // Required, valid email format
  subject?: string,       // Optional, max 200 characters
  message: string,        // Required, 10-2000 characters
  ip_address: string,    // Required, for spam prevention
  is_processed: boolean,  // Default: false
  processed_at?: Date,    // Set when marked as processed
  admin_reply?: string,  // Admin reply to customer
  replied_at?: Date,     // Timestamp when reply was sent
  replied_by?: string,   // Admin who sent the reply
  created_at: Date,      // Auto-generated
  updated_at: Date       // Auto-generated
}
```

### Indexes

- `email` - For user lookup
- `created_at` (descending) - For chronological ordering
- `is_processed` - For filtering processed/unprocessed
- `ip_address` - For spam prevention
- Compound: `is_processed + created_at` - For admin queries

## Email Templates

### User Confirmation Email

- **Template:** `contact-form-confirmation.hbs`
- **Subject:** "Thank You for Contacting QuoteCheckIt.com"
- **Features:**
  - Professional branding
  - Submission details
  - Reference ID for tracking
  - Responsive design

### Admin Notification Email

- **Template:** `contact-form-notification.hbs`
- **Subject:** "New Contact Form Submission - {Reference ID}"
- **Features:**
  - Complete submission details
  - Direct link to admin dashboard
  - Action items for admin
  - Professional formatting

### Customer Reply Email

- **Template:** `contact-form-reply.hbs`
- **Subject:** "Re: {Original Subject} - {Reference ID}"
- **Features:**
  - Original customer message
  - Admin reply
  - Reference ID for tracking
  - Professional formatting
  - Responsive design

## Environment Variables

Add these environment variables to your `.env` file:

```env
# Email Configuration
SUPPORT_EMAIL=support@quotecheck.com
ADMIN_EMAIL=admin@quotecheck.com

# URLs
FRONTEND_URL=https://quotecheck.com
ADMIN_DASHBOARD_URL=https://admin.quotecheck.com
BACKEND_URL=https://api.quotecheck.com
LOGO_URL=https://api.quotecheck.com/static/full_logo.svg
```

## Validation Rules

### Name

- Required
- String type
- 2-100 characters
- No special characters validation (allows international names)

### Email

- Required
- Valid email format
- Automatically converted to lowercase
- Maximum 255 characters

### Subject

- Optional
- String type
- Maximum 200 characters
- Defaults to "Website Inquiry" if not provided

### Message

- Required
- String type
- 10-2000 characters
- Supports multiline text

### IP Address

- Required
- String type
- Used for spam prevention and security

## Security Features

1. **Input Validation:** All inputs are validated server-side
2. **Email Format Validation:** Ensures valid email addresses
3. **Length Limits:** Prevents oversized submissions
4. **IP Tracking:** Records IP addresses for spam prevention
5. **Admin Authentication:** Admin endpoints require JWT authentication
6. **Role-based Access:** Admin endpoints require ADMIN role

## Error Handling

### Validation Errors (400)

```json
{
  "statusCode": 400,
  "message": [
    "Name is required",
    "Please provide a valid email address",
    "Message must be at least 10 characters long"
  ],
  "error": "Bad Request"
}
```

### Server Errors (500)

```json
{
  "statusCode": 500,
  "message": "Failed to submit contact form. Please try again.",
  "error": "Internal Server Error"
}
```

## Usage Examples

### Frontend Integration

```javascript
// Submit contact form
const submitContactForm = async (formData) => {
  try {
    const response = await fetch("/api/contact/submit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: formData.name,
        email: formData.email,
        subject: formData.subject,
        message: formData.message,
        ip_address: await getClientIP(), // Get user's IP
      }),
    });

    const result = await response.json();
    return result;
  } catch (error) {
    console.error("Error submitting contact form:", error);
    throw error;
  }
};
```

### Admin Dashboard Integration

```javascript
// Get contact form submissions
const getSubmissions = async (page = 1, limit = 10) => {
  const response = await fetch(
    `/api/contact/admin/submissions?page=${page}&limit=${limit}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  return response.json();
};

// Mark as processed
const markAsProcessed = async (id, adminNotes) => {
  const response = await fetch(`/api/contact/admin/submissions/${id}/process`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });

  return response.json();
};
```

## Database Migration

Run the migration to create the contact forms collection:

```bash
npm run migrate
```

The migration will:

- Create the `contact_forms` collection
- Add validation rules
- Create performance indexes
- Set up proper schema structure

## Testing

### Test Contact Form Submission

```bash
curl -X POST http://localhost:5000/contact/submit \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Test User",
    "email": "test@example.com",
    "subject": "Test Inquiry",
    "message": "This is a test message for the contact form.",
    "ip_address": "127.0.0.1"
  }'
```

### Test Admin Endpoints

```bash
# Get submissions (requires admin token)
curl -X GET http://localhost:5000/contact/admin/submissions \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN"

# Mark as processed (requires admin token)
curl -X PUT http://localhost:5000/contact/admin/submissions/SUBMISSION_ID/process \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{}'

# Reply to customer (requires admin token)
curl -X POST http://localhost:5000/contact/admin/submissions/SUBMISSION_ID/reply \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "admin_reply": "Thank you for your inquiry. We will review your request and get back to you within 24 hours.",
  }'
```

## Monitoring and Analytics

The system tracks:

- Total submissions
- Processing status
- Response times
- Email delivery status
- IP addresses for spam analysis

## Future Enhancements

Potential improvements:

- Rate limiting for spam prevention
- CAPTCHA integration
- File attachment support
- Categorization of inquiries
- Automated response templates
- Integration with CRM systems

## Support

For technical support or questions about the Contact Form API, please contact the development team or refer to the main project documentation.
