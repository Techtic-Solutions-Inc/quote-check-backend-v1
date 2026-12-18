# File Size Validation for File Processing API

## Overview

The File Processing API now includes environment-based file size validation to control processing costs and performance during development.

## Configuration

### Environment Variables

Add these to your `.env` file:

```bash
# Environment mode
NODE_ENV=development  # or 'production'

# Maximum file size for processing in development (in KB)
PROCESS_MAX_FILE_SIZE=200
```

## Behavior

### Development Environment (`NODE_ENV=development`)

When running in development mode:
- **File size limit**: Controlled by `PROCESS_MAX_FILE_SIZE` (default: 200KB)
- **Enforcement**: Files exceeding this limit will be rejected
- **Error response**: Clear message indicating the file is too large
- **Purpose**: Control costs during testing and development

**Example Error:**
```json
{
  "success": false,
  "status_code": 400,
  "message": "File size (2500KB) exceeds the development limit of 200KB. Please use a smaller file or switch to production environment.",
  "data": null,
  "timestamp": "2025-10-01T12:00:00.000Z"
}
```

### Production Environment (`NODE_ENV=production`)

When running in production mode:
- **File size limit**: No limit for processing (only S3 upload limit of 50MB applies)
- **Full capabilities**: All files within S3 limits can be processed
- **No restrictions**: Cost controls are removed for production use

## Implementation Details

### Validation Flow

1. **File upload check** - File is uploaded to S3 (existing flow)
2. **Processing request** - User calls `/api/file-processing/process/{quoteUploadId}`
3. **Environment check** - System checks `NODE_ENV`
4. **Size validation** (development only):
   - Fetches file size from accessibility check or upload record
   - Compares against `PROCESS_MAX_FILE_SIZE`
   - Throws error if exceeds limit
5. **Processing continues** - If validation passes, processing proceeds

### Code Location

File: `src/modules/file-processing/services/file-processing.service.ts`

```typescript
// DEVELOPMENT ENVIRONMENT FILE SIZE VALIDATION
const nodeEnv = this.configService.get<string>('NODE_ENV');
const maxFileSizeKB = this.configService.get<number>('PROCESS_MAX_FILE_SIZE');

if (nodeEnv === 'development' && maxFileSizeKB) {
  const fileSizeKB = accessibilityCheck.contentLength 
    ? Math.round(accessibilityCheck.contentLength / 1024) 
    : quoteUpload.file_size / 1024;

  if (fileSizeKB > maxFileSizeKB) {
    const errorMessage = `File size (${Math.round(fileSizeKB)}KB) exceeds the development limit of ${maxFileSizeKB}KB. Please use a smaller file or switch to production environment.`;
    this.logger.warn(errorMessage);
    throw new BadRequestException(errorMessage);
  }

  this.logger.log(`File size validation passed: ${Math.round(fileSizeKB)}KB <= ${maxFileSizeKB}KB (development mode)`);
}
```

## Use Cases

### Development & Testing

```bash
# .env for development
NODE_ENV=development
PROCESS_MAX_FILE_SIZE=200  # 200KB limit
```

**Benefits:**
- ✅ Control OpenAI costs during testing
- ✅ Faster processing with smaller files
- ✅ Predictable token usage
- ✅ Easy to test with sample quotes

### Staging Environment

```bash
# .env for staging
NODE_ENV=development
PROCESS_MAX_FILE_SIZE=1000  # 1MB limit
```

**Benefits:**
- ✅ More realistic testing
- ✅ Still cost-controlled
- ✅ Can test larger files

### Production Environment

```bash
# .env for production
NODE_ENV=production
# PROCESS_MAX_FILE_SIZE not needed - no limit
```

**Benefits:**
- ✅ No restrictions
- ✅ Process any file up to 50MB
- ✅ Full user experience

## Error Handling

### File Too Large (Development)

**Request:**
```bash
POST /api/file-processing/process/68dbabd5bfcd07bcabd6f2f1
```

**Response (if file > 200KB in development):**
```json
{
  "success": false,
  "status_code": 400,
  "message": "File size (2500KB) exceeds the development limit of 200KB. Please use a smaller file or switch to production environment.",
  "data": null,
  "timestamp": "2025-10-01T12:00:00.000Z"
}
```

### File Size Check Endpoint

You can check file size before processing:

**Request:**
```bash
GET /api/file-processing/check-file/68dbabd5bfcd07bcabd6f2f1
```

**Response:**
```json
{
  "success": true,
  "message": "File accessibility check completed",
  "data": {
    "accessible": true,
    "contentLength": 2560000,
    "contentType": "application/pdf",
    "fileSizeKB": 2500,
    "error": null
  }
}
```

## Cost Implications

### Development (200KB limit)

Estimated token usage per file:
- **OCR extraction**: ~500 tokens
- **Structuring**: ~1,000 tokens  
- **Analysis**: ~800 tokens
- **Total**: ~2,300 tokens per file

**Cost**: ~$0.0015 per file

### Production (no limit)

Estimated token usage per file (2.5MB):
- **OCR extraction**: ~2,000 tokens
- **Structuring**: ~1,500 tokens
- **Analysis**: ~1,200 tokens
- **Total**: ~4,700 tokens per file

**Cost**: ~$0.0030 per file

## Best Practices

### For Development

1. **Use sample files** under 200KB
2. **Create test quotes** with essential information only
3. **Monitor logs** to see file sizes
4. **Adjust limit** if needed for specific testing

### For Production

1. **Remove limit** (NODE_ENV=production)
2. **Monitor costs** via OpenAI dashboard
3. **Set alerts** for unusual usage
4. **Consider rate limiting** if needed

## Troubleshooting

### Issue: "File size exceeds limit" in development

**Solution 1**: Use a smaller test file
```bash
# Compress or reduce file size to under 200KB
```

**Solution 2**: Increase limit for specific testing
```bash
# .env
PROCESS_MAX_FILE_SIZE=500  # Increase to 500KB
```

**Solution 3**: Temporarily switch to production mode
```bash
# .env  
NODE_ENV=production  # Remove limits (use carefully)
```

### Issue: Need to test large files in development

**Option 1**: Increase `PROCESS_MAX_FILE_SIZE` temporarily
**Option 2**: Use staging environment with higher limit
**Option 3**: Test in production mode with monitoring

## Logging

The system logs file size validation:

```
✅ File size validation passed: 150KB <= 200KB (development mode)
⚠️  File size (2500KB) exceeds the development limit of 200KB
```

## Migration Notes

### Existing Deployments

If you already have a deployed system:

1. Add `PROCESS_MAX_FILE_SIZE=200` to development `.env`
2. Keep `NODE_ENV=production` for production deployments
3. No changes needed for production - validation is disabled

### New Deployments

1. Set `NODE_ENV` appropriately for each environment
2. Add `PROCESS_MAX_FILE_SIZE` for development/staging
3. Omit or ignore for production

## Summary

✅ **Development**: File processing limited to 200KB (configurable)
✅ **Production**: No file processing limits (full capability)
✅ **Cost control**: Prevent expensive tests in development
✅ **User-friendly errors**: Clear messages when files are too large
✅ **Flexible**: Easy to adjust limits via environment variables

