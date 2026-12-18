# CMS Pages API Documentation

## Overview

The CMS (Content Management System) Pages API allows admin users to manage static pages on the platform. This API provides functionality to retrieve and update existing CMS pages.

## Features

- **Admin-only access**: All endpoints require admin authentication
- **Get all pages**: Retrieve a list of all CMS pages
- **Get specific page**: Retrieve a single page by its unique key
- **Update page content**: Update page title, content, and SEO metadata
- **No page creation**: Pages are pre-defined and cannot be created via API

## API Endpoints

### 1. Get All CMS Pages

```
GET /cms/pages
```

**Authentication**: Required (Admin only)
**Response**: List of all CMS pages with metadata

### 2. Get Specific CMS Page

```
GET /cms/pages/{pageKey}
```

**Authentication**: Required (Admin only)
**Parameters**:

- `pageKey` (string): Unique identifier for the page (e.g., "about-us", "privacy-policy")

### 3. Update CMS Page

```
PUT /cms/pages/{pageKey}
```

**Authentication**: Required (Admin only)
**Parameters**:

- `pageKey` (string): Unique identifier for the page
  **Body**: UpdateCmsPageDto
- `title` (string, required): Page title
- `content` (string, required): Page content
- `meta_title` (string, optional): SEO meta title
- `meta_description` (string, optional): SEO meta description
- `meta_keywords` (string, optional): SEO meta keywords
- `is_active` (boolean, optional): Whether page is active

### 4. Delete CMS Page

```
DELETE /cms/pages/{pageKey}
```

**Authentication**: Required (Admin only)
**Parameters**:

- `pageKey` (string): Unique identifier for the page
  **Response**: Success message

## Default Pages

The system comes with pre-seeded pages:

- `about-us`: About Us page
- `privacy-policy`: Privacy Policy page
- `terms-of-service`: Terms of Service page
- `contact-us`: Contact Us page
- `faq`: Frequently Asked Questions page

## Authentication

All endpoints require:

1. Valid JWT token in Authorization header
2. Admin role verification
3. Active user status

## Error Handling

The API follows the existing error handling patterns:

- **401 Unauthorized**: Invalid or missing token
- **403 Forbidden**: Non-admin user attempting access
- **404 Not Found**: Page with specified key not found
- **400 Bad Request**: Invalid data provided

## Usage Examples

### Get All Pages

```bash
curl -X GET "http://localhost:3000/cms/pages" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

### Update About Us Page

```bash
curl -X PUT "http://localhost:3000/cms/pages/about-us" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "About Us",
    "content": "Updated content here...",
    "meta_title": "About Us - QuoteCheckIt",
    "meta_description": "Learn about our company",
    "is_active": true
  }'
```

### Delete CMS Page

```bash
curl -X DELETE "http://localhost:3000/cms/pages/page-key" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

## Database Schema

The CMS pages are stored in the `cms_pages` collection with the following structure:

- `page_key`: Unique identifier (string)
- `title`: Page title (string)
- `content`: Page content (string)
- `meta_title`: SEO meta title (string, optional)
- `meta_description`: SEO meta description (string, optional)
- `meta_keywords`: SEO meta keywords (string, optional)
- `is_active`: Page status (boolean)
- `updated_by`: Last updated by user (string, optional)
- `created_at`: Creation timestamp
- `updated_at`: Last update timestamp

## Security

- All endpoints are protected by JWT authentication
- Role-based access control ensures only admins can access
- Input validation on all update operations
- Proper error handling and logging
