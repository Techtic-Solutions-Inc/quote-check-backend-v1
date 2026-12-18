# Website Configuration API Documentation

## Overview

The Website Configuration API allows admin users to manage website-related information including site name, logo, favicon, social media links, contact information, and SEO settings. This API provides comprehensive CRUD operations for managing website configuration data.

## Features

- **Admin-only access**: All management endpoints require admin authentication
- **Public access**: Public endpoint for retrieving active website configuration
- **Complete website info**: Manage site name, logo, favicon, social media, contact info, and SEO
- **Single configuration**: Only one website configuration can exist at a time
- **Comprehensive validation**: Input validation for all fields
- **Error handling**: Proper error messages and status codes

## API Endpoints

### Admin Endpoints (Authentication Required)

#### 1. Create Website Configuration

```
POST /website-config
```

**Authentication**: Required (Admin only)
**Body**: CreateWebsiteConfigDto

```json
{
  "site_name": "QuoteCheckIt",
  "logo_url": "/static/full_logo.svg",
  "favicon_url": "/static/favicon.ico",
  "vendor_invite_radius_miles": 10,
  "social_media": {
    "facebook": "https://facebook.com/quotecheckit",
    "twitter": "https://twitter.com/quotecheckit",
    "linkedin": "https://linkedin.com/company/quotecheckit",
    "instagram": "https://instagram.com/quotecheckit",
    "youtube": "https://youtube.com/quotecheckit"
  },
  "contact_info": {
    "address": "123 Business Street, Suite 100",
    "phone_number": "+1 (555) 123-4567",
    "state": "California",
    "zip_code": "90210",
    "country": "United States",
    "email": "info@quotecheckit.com"
  },
  "seo_settings": {
    "meta_title": "QuoteCheckIt - Professional Quote Management Platform",
    "meta_description": "Streamline your quote management process with QuoteCheckIt.",
    "meta_keywords": "quote management, quote checking, business quotes"
  },
  "is_active": true
}
```

**Response**:

```json
{
  "success": true,
  "message": "Website configuration created successfully",
  "data": { ... }
}
```

#### 2. Get All Website Configurations

```
GET /website-config
```

**Authentication**: Required (Admin only)
**Response**: List of all website configurations

#### 3. Get Current Website Configuration

```
GET /website-config/current
```

**Authentication**: Required (Admin only)
**Response**: Current website configuration

#### 4. Update Website Configuration

```
PUT /website-config
```

**Authentication**: Required (Admin only)
**Body**: UpdateWebsiteConfigDto (all fields optional)

```json
{
  "site_name": "Updated Site Name",
  "vendor_invite_radius_miles": 7,
  "contact_info": {
    "phone_number": "+1 (555) 999-8888",
    "email": "contact@updatedsite.com"
  }
}
```

**Response**:

```json
{
  "success": true,
  "message": "Website configuration updated successfully",
  "data": { ... }
}
```

#### 5. Delete Website Configuration

```
DELETE /website-config
```

**Authentication**: Required (Admin only)
**Response**:

```json
{
  "success": true,
  "message": "Website configuration deleted successfully"
}
```

### Public Endpoints (No Authentication Required)

#### 1. Get Public Website Configuration

```
GET /website-config/public
```

**Description**: Retrieve active website configuration for public access
**Response**: Active website configuration

## Data Structure

### Website Configuration Schema

```typescript
{
  _id: ObjectId,
  site_name: string,                    // Required
  logo_url?: string,                    // Optional URL
  favicon_url?: string,                 // Optional URL
  social_media?: {                      // Optional social media links
    facebook?: string,
    twitter?: string,
    linkedin?: string,
    instagram?: string,
    youtube?: string
  },
  contact_info?: {                      // Optional contact information
    address?: string,
    phone_number?: string,
    state?: string,
    zip_code?: string,
    country?: string,
    email?: string
  },
  seo_settings?: {                      // Optional SEO settings
    meta_title?: string,
    meta_description?: string,
    meta_keywords?: string
  },
  vendor_invite_radius_miles?: number,  // Optional vendor invite radius (miles) default 10
  is_active: boolean,                   // Default: true
  updated_by?: string,                  // Admin email who last updated
  created_at: Date,
  updated_at: Date
}
```

## Authentication

All admin endpoints require:

1. Valid JWT token in Authorization header
2. Admin role verification
3. Active user status

**Example**:

```bash
curl -X GET "http://localhost:3000/website-config/current" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

## Error Handling

The API follows consistent error handling patterns:

- **401 Unauthorized**: Invalid or missing token
- **403 Forbidden**: Non-admin user attempting access
- **404 Not Found**: Website configuration not found
- **400 Bad Request**: Invalid data provided or configuration already exists

## Usage Examples

### Create Website Configuration

```bash
curl -X POST "http://localhost:3000/website-config" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "site_name": "My Website",
    "logo_url": "/static/logo.png",
    "contact_info": {
      "phone_number": "+1 (555) 123-4567",
      "email": "info@mywebsite.com"
    }
  }'
```

### Update Website Configuration

```bash
curl -X PUT "http://localhost:3000/website-config" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "site_name": "Updated Website Name",
    "contact_info": {
      "phone_number": "+1 (555) 999-8888"
    }
  }'
```

### Get Public Configuration

```bash
curl -X GET "http://localhost:3000/website-config/public"
```

## Database Seeding

The system comes with a pre-seeded website configuration that includes:

- Default site name: "QuoteCheckIt"
- Logo and favicon URLs
- Social media links (placeholder URLs)
- Contact information (placeholder data)
- SEO settings with default meta information

To seed the database:

```bash
npm run seed
```

## Frontend Integration

### For Public Users

```javascript
// Fetch website configuration for display
const response = await fetch("/website-config/public");
const { data } = await response.json();

// Use configuration data
console.log(data.site_name);
console.log(data.contact_info.phone_number);
console.log(data.social_media.facebook);
```

### For Admin Users

```javascript
// Full CRUD operations with authentication
const headers = {
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
};

// Get current configuration
const current = await fetch("/website-config/current", { headers });

// Update configuration
await fetch("/website-config", {
  method: "PUT",
  headers,
  body: JSON.stringify({
    site_name: "New Site Name",
    contact_info: {
      phone_number: "+1 (555) 123-4567",
    },
  }),
});
```

## Best Practices

1. **Single Configuration**: Only one website configuration can exist at a time
2. **URLs**: Use absolute URLs for logo and favicon for better performance
3. **Social Media**: Include only active social media accounts
4. **Contact Info**: Keep contact information up to date
5. **SEO**: Use descriptive meta titles and descriptions for better search visibility
6. **Validation**: All URLs are validated for proper format
7. **Error Handling**: Always handle API errors gracefully in frontend applications

## Security

- All admin endpoints are protected by JWT authentication
- Role-based access control ensures only admins can manage configuration
- Input validation on all create and update operations
- Proper error handling and logging for security monitoring
