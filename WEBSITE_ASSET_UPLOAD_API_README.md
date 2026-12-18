# Website Asset Upload API Documentation

## Overview

The Website Asset Upload API allows admin users to upload and manage website assets such as logos and favicons. This API provides secure file upload functionality with proper validation and storage management.

## Features

- **Admin-only access**: All upload endpoints require admin authentication
- **Multiple asset types**: Support for logo and favicon uploads
- **File validation**: Comprehensive file type and size validation
- **Secure uploads**: Pre-signed URLs for secure file uploads
- **Development support**: Local file storage in development mode
- **Production ready**: S3 integration for production environments

## API Endpoints

### 1. Generate Upload URL

```
POST /upload/website-asset-url
```

**Authentication**: Required (Admin only)
**Body**: WebsiteAssetUploadUrlDto

```json
{
  "asset_type": "logo",
  "filename": "company-logo.png",
  "mime_type": "image/png",
  "description": "Main company logo for website header"
}
```

**Response**:

```json
{
  "upload_url": "https://s3.amazonaws.com/bucket/website-assets/logo-123.png?signature=...",
  "public_url": "https://s3.amazonaws.com/bucket/website-assets/logo-123.png",
  "asset_type": "logo",
  "filename": "company-logo.png",
  "mime_type": "image/png",
  "description": "Main company logo for website header"
}
```

### 2. Upload Asset File

```
PUT /upload/website-asset?filename=company-logo.png&asset_type=logo
```

**Authentication**: Required (Admin only)
**Content-Type**: `image/png` (or other supported image types)
**Body**: Raw binary file data

**Response**:

```json
{
  "success": true,
  "message": "Website asset uploaded successfully",
  "data": {
    "filename": "1703123456789-uuid.png",
    "asset_type": "logo",
    "public_url": "/uploads/website-assets/logo/1703123456789-uuid.png",
    "size": 245760,
    "content_type": "image/png"
  }
}
```

### 3. Update Website Logo URL

```
PUT /website-config/logo
```

**Authentication**: Required (Admin only)
**Body**:

```json
{
  "logo_url": "/uploads/website-assets/logo/1703123456789-uuid.png"
}
```

**Response**:

```json
{
  "success": true,
  "message": "Logo URL updated successfully",
  "data": { ... }
}
```

### 4. Update Website Favicon URL

```
PUT /website-config/favicon
```

**Authentication**: Required (Admin only)
**Body**:

```json
{
  "favicon_url": "/uploads/website-assets/favicon/1703123456789-uuid.ico"
}
```

**Response**:

```json
{
  "success": true,
  "message": "Favicon URL updated successfully",
  "data": { ... }
}
```

## Supported File Types

### Logo Assets

- **JPEG**: `image/jpeg`, `image/jpg`
- **PNG**: `image/png`
- **GIF**: `image/gif`
- **SVG**: `image/svg+xml`

### Favicon Assets

- **ICO**: `image/x-icon`, `image/vnd.microsoft.icon`
- **PNG**: `image/png` (recommended for modern browsers)
- **SVG**: `image/svg+xml`

## File Size Limits

- **Maximum file size**: 5MB per asset
- **Recommended logo size**: 200x60 pixels or similar aspect ratio
- **Recommended favicon size**: 32x32 pixels (ICO) or 16x16 pixels (PNG)

## Asset Types

```typescript
enum WebsiteAssetType {
  LOGO = "logo",
  FAVICON = "favicon",
}
```

## Usage Examples

### Complete Upload Workflow

#### Step 1: Generate Upload URL

```bash
curl -X POST "http://localhost:3000/upload/website-asset-url" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "asset_type": "logo",
    "filename": "company-logo.png",
    "mime_type": "image/png",
    "description": "Main company logo"
  }'
```

#### Step 2: Upload File

```bash
curl -X PUT "http://localhost:3000/upload/website-asset?filename=company-logo.png&asset_type=logo" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: image/png" \
  --data-binary @company-logo.png
```

#### Step 3: Update Website Configuration

```bash
curl -X PUT "http://localhost:3000/website-config/logo" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "logo_url": "/uploads/website-assets/logo/1703123456789-uuid.png"
  }'
```

### Frontend Integration

```javascript
// 1. Generate upload URL
const uploadResponse = await fetch("/upload/website-asset-url", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    asset_type: "logo",
    filename: "logo.png",
    mime_type: "image/png",
    description: "Company logo",
  }),
});

const { upload_url, public_url } = await uploadResponse.json();

// 2. Upload file to the URL
const file = document.getElementById("logoFile").files[0];
await fetch(upload_url, {
  method: "PUT",
  body: file,
  headers: {
    "Content-Type": file.type,
  },
});

// 3. Update website configuration
await fetch("/website-config/logo", {
  method: "PUT",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    logo_url: public_url,
  }),
});
```

## Error Handling

The API provides comprehensive error handling:

- **400 Bad Request**: Invalid file type, size, or missing parameters
- **401 Unauthorized**: Invalid or missing authentication token
- **403 Forbidden**: Non-admin user attempting upload
- **413 Payload Too Large**: File exceeds size limit
- **500 Internal Server Error**: Upload processing error

### Common Error Responses

```json
{
  "success": false,
  "error": "Invalid file type. Allowed types: image/jpeg, image/png, image/gif, image/svg+xml",
  "code": "VALIDATION_ERROR"
}
```

```json
{
  "success": false,
  "error": "File too large. Maximum size: 5MB",
  "code": "FILE_TOO_LARGE"
}
```

## File Storage

### Development Mode

- Files stored in `./uploads/website-assets/{asset_type}/`
- Public URLs: `/uploads/website-assets/{asset_type}/{filename}`
- Automatic directory creation

### Production Mode

- Files stored in S3 bucket under `website-assets/` folder
- Pre-signed URLs for secure uploads
- Public URLs generated automatically

## Security Features

- **Authentication Required**: All endpoints require valid JWT tokens
- **Role-based Access**: Only admin users can upload assets
- **File Type Validation**: Strict MIME type checking
- **Size Limits**: Prevents oversized file uploads
- **Secure URLs**: Pre-signed URLs for safe uploads
- **Input Validation**: Comprehensive request validation

## Best Practices

1. **File Optimization**: Compress images before upload for better performance
2. **Naming Convention**: Use descriptive filenames with timestamps
3. **Asset Types**: Use appropriate asset types (logo vs favicon)
4. **Error Handling**: Always handle upload errors gracefully
5. **File Cleanup**: Consider implementing cleanup for unused assets
6. **CDN Integration**: Use CDN for better asset delivery in production

## Integration with Website Configuration

The uploaded assets integrate seamlessly with the website configuration system:

1. Upload asset using the upload API
2. Get the public URL from the upload response
3. Update website configuration with the new URL
4. Asset is immediately available for public access

This workflow ensures that website assets are properly managed and integrated with the overall website configuration system.
