# File Processing API Documentation

## Overview

The File Processing API provides OCR (Optical Character Recognition) and AI-powered analysis for quote documents. It extracts text from PDF and image files, structures the data using OpenAI, and provides comprehensive analysis including fairness scoring and transparency assessment.

## Features

- **OCR Text Extraction**: Supports PDF and image files (JPEG, PNG, GIF)
- **AI Data Structuring**: Uses OpenAI GPT-4o-mini to organize extracted text
- **Fairness Analysis**: Provides scoring and verdicts for quote pricing
- **Transparency Analysis**: Identifies missing information and red flags
- **Worker Thread Processing**: Heavy processing tasks run in background threads
- **Comprehensive Swagger Documentation**: Full API documentation with examples

## API Endpoints

### 1. Process Quote File (Async)

**POST** `/file-processing/process/:quoteUploadId`

Starts processing a quote file using OCR and AI analysis. Returns immediately with processing status.

**Parameters:**

- `quoteUploadId` (string): MongoDB ObjectId of the quote upload

**Response:**

```json
{
  "success": true,
  "message": "Quote processing started successfully",
  "data": {
    "processed_quote_id": "507f1f77bcf86cd799439012",
    "processing_status": "processing",
    "message": "Quote processing started. Use the status endpoint to check progress."
  }
}
```

**Status Codes:**

- `200`: Processing started successfully (returns immediately)
- `400`: Invalid quote upload ID or processing error
- `404`: Quote upload not found

**Note:** This endpoint returns immediately. Use the status endpoint to check progress and the processed-data endpoint to get results when complete.

### 2. Get Processed Quote Data

**GET** `/file-processing/processed-data/:quoteUploadId`

Retrieves the processed quote data including AI analysis results.

**Parameters:**

- `quoteUploadId` (string): MongoDB ObjectId of the quote upload

**Response:**

```json
{
  "success": true,
  "message": "Processed quote data retrieved successfully",
  "data": {
    "id": "507f1f77bcf86cd799439012",
    "quote_upload_id": "507f1f77bcf86cd799439011",
    "processing_status": "completed",
    "vendor_info": {
      "name": "ABC Plumbing Services",
      "date": "2024-01-15",
      "location": "123 Main St, City, State",
      "zip_code": "12345",
      "service_category": "Plumbing"
    },
    "line_items": [
      {
        "item_name": "Kitchen faucet replacement",
        "quantity": 1,
        "unit_price": 150.0,
        "total_price": 150.0,
        "classification_tag": "Labor",
        "verdict": "Fair",
        "benchmark_price_range": {
          "min": 120,
          "max": 180
        }
      }
    ],
    "quote_totals": {
      "subtotal": 150.0,
      "taxes_fees": 12.0,
      "grand_total": 162.0
    },
    "fairness_analysis": {
      "fairness_score": 75,
      "verdict_label": "Fair Price",
      "color_code": "green"
    },
    "transparency_analysis": {
      "transparency_score": 60,
      "red_flags": ["Missing model numbers", "Vague labor descriptions"]
    },
    "ocr_confidence_score": 85.5,
    "processing_duration_ms": 15000,
    "openai_model_used": "gpt-4o-mini",
    "created_at": "2024-01-15T10:30:00.000Z",
    "updated_at": "2024-01-15T10:30:15.000Z"
  }
}
```

### 3. Get Processing Status

**GET** `/file-processing/processing-status/:quoteUploadId`

Checks the current processing status of a quote upload.

**Parameters:**

- `quoteUploadId` (string): MongoDB ObjectId of the quote upload

**Response:**

```json
{
  "success": true,
  "message": "Processing status retrieved successfully",
  "data": {
    "status": "processing",
    "processed_quote_id": "507f1f77bcf86cd799439012",
    "error": null
  }
}
```

**Status Values:**

- `not_started`: Processing hasn't been initiated
- `processing`: Currently being processed
- `completed`: Successfully processed
- `failed`: Processing failed with error

### 4. Retry Failed Processing

**POST** `/file-processing/retry/:quoteUploadId`

Retries processing for a quote that previously failed.

**Parameters:**

- `quoteUploadId` (string): MongoDB ObjectId of the quote upload

**Response:**

```json
{
  "success": true,
  "message": "Quote processing retry started successfully",
  "data": {
    "processed_quote_id": "507f1f77bcf86cd799439012",
    "processing_status": "processing",
    "message": "Quote is being processed"
  }
}
```

### 5. Check File Accessibility

**GET** `/file-processing/check-file/:quoteUploadId`

Checks if the file URL is accessible and valid before starting processing.

**Parameters:**

- `quoteUploadId` (string): MongoDB ObjectId of the quote upload

**Response:**

```json
{
  "success": true,
  "message": "File accessibility check completed",
  "data": {
    "accessible": true,
    "contentLength": 1024000,
    "contentType": "application/pdf",
    "fileSizeKB": 1000,
    "error": null
  }
}
```

## Data Structure

### Vendor Information

- `name`: Company/contractor name
- `date`: Quote date
- `location`: Service location/address
- `zip_code`: ZIP code
- `service_category`: Type of service (Plumbing, Electrical, HVAC, etc.)

### Line Items

- `item_name`: Description of the service/item
- `quantity`: Number/amount
- `unit_price`: Price per unit
- `total_price`: Total price for this line
- `classification_tag`: "Material", "Labor", "Equipment", or "Fee"
- `verdict`: "Fair", "Overpriced", "Underpriced", or "Excellent"
- `benchmark_price_range`: Market price range for comparison

### Quote Totals

- `subtotal`: Subtotal before taxes
- `taxes_fees`: Taxes and additional fees
- `grand_total`: Final total amount

### Fairness Analysis

- `fairness_score`: Number from 0-100 (100 = excellent deal)
- `verdict_label`: "Excellent Deal", "Fair Price", "Overpriced", or "Needs Review"
- `color_code`: "green", "yellow", "orange", or "red"

### Transparency Analysis

- `transparency_score`: Number from 0-100 (100 = completely transparent)
- `red_flags`: Array of specific issues found

## Authentication

All endpoints require JWT authentication and support the following roles:

- **USER**: Regular users/customers
- **VENDOR**: Service providers
- **ADMIN**: System administrators
- **SUB_ADMIN**: Sub-administrators

Include the Bearer token in the Authorization header:

```
Authorization: Bearer <your-jwt-token>
```

## Supported File Types

- **PDF files**: Text extraction using pdf-parse
- **Image files**: OCR using Tesseract.js
  - JPEG/JPG
  - PNG
  - GIF

## Environment Variables

Add these to your `.env` file:

```bash
# OpenAI Configuration
OPENAI_API_KEY=your-openai-api-key-here

# AWS S3 Configuration (for file access)
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your-aws-access-key
AWS_SECRET_ACCESS_KEY=your-aws-secret-key
AWS_S3_BUCKET=your-s3-bucket-name
```

## Performance Optimization

- **Async Processing**: Returns immediately, processes in background
- **Optimized OCR**: Faster text extraction with optimized Tesseract settings
- **Reduced OpenAI Tokens**: Shorter prompts and reduced max_tokens for faster responses
- **Processing Cache**: Prevents duplicate processing of the same files
- **Error Handling**: Comprehensive error handling with detailed error messages
- **Timeout Protection**: 2-minute timeout for file downloads
- **File Size Limits**: 50MB maximum file size

## Error Handling

The API provides detailed error messages for common issues:

- Invalid quote upload ID format
- Quote upload not found
- File download failures
- OCR processing errors
- OpenAI API errors
- Unsupported file types

## Usage Examples

### Frontend Integration

```javascript
// Start processing a quote file (returns immediately)
const startProcessing = async (quoteUploadId) => {
  try {
    const response = await fetch(
      `/api/file-processing/process/${quoteUploadId}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      }
    );

    const result = await response.json();
    return result.data;
  } catch (error) {
    console.error("Error starting processing:", error);
  }
};

// Get processed data (when processing is complete)
const getProcessedData = async (quoteUploadId) => {
  try {
    const response = await fetch(
      `/api/file-processing/processed-data/${quoteUploadId}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const result = await response.json();
    return result.data;
  } catch (error) {
    console.error("Error fetching processed data:", error);
  }
};
```

### Polling for Processing Status

```javascript
const pollProcessingStatus = async (quoteUploadId) => {
  const maxAttempts = 30; // 5 minutes with 10-second intervals
  let attempts = 0;

  const poll = async () => {
    try {
      const response = await fetch(
        `/api/file-processing/processing-status/${quoteUploadId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const result = await response.json();
      const status = result.data.status;

      if (status === "completed") {
        return await getProcessedData(quoteUploadId);
      } else if (status === "failed") {
        throw new Error(result.data.error || "Processing failed");
      } else if (attempts >= maxAttempts) {
        throw new Error("Processing timeout");
      } else {
        attempts++;
        setTimeout(poll, 10000); // Poll every 10 seconds
      }
    } catch (error) {
      console.error("Error polling status:", error);
    }
  };

  return poll();
};
```

## Database Schema

The processed quote data is stored in the `processed_quotes` collection with the following structure:

```typescript
interface ProcessedQuote {
  _id: ObjectId;
  quote_upload_id: ObjectId;
  uploader_id?: ObjectId;
  uploader_role: RoleEnum;
  processing_status: "processing" | "completed" | "failed";
  processing_error?: string;
  vendor_info?: VendorInfo;
  line_items?: LineItem[];
  quote_totals?: QuoteTotals;
  transparency_issues?: TransparencyIssues;
  fairness_analysis?: FairnessAnalysis;
  transparency_analysis?: TransparencyAnalysis;
  raw_extracted_text?: string;
  ocr_confidence_score?: number;
  processing_duration_ms?: number;
  openai_model_used?: string;
  created_at: Date;
  updated_at: Date;
}
```

## Security Considerations

- File URLs are validated before processing
- File size limits prevent abuse
- Timeout protection prevents hanging requests
- Error messages don't expose sensitive information
- JWT authentication required for all endpoints
- Role-based access control implemented

## Monitoring and Logging

The service includes comprehensive logging:

- Processing start/completion times
- OCR confidence scores
- OpenAI API usage
- Error tracking with detailed messages
- Performance metrics (processing duration)

## Troubleshooting

### Common Issues

1. **"Quote upload not found"**
   - Verify the quote upload ID exists in the database
   - Check if the quote upload was deleted

2. **"Failed to download file"**
   - Verify the file URL is accessible
   - Check AWS S3 permissions
   - Ensure file hasn't been deleted

3. **"OpenAI API key validation failed"**
   - Verify OPENAI_API_KEY is set correctly
   - Check OpenAI API key permissions
   - Ensure sufficient API credits

4. **"Processing timeout"**
   - Large files may take longer to process
   - Check network connectivity
   - Verify file isn't corrupted

### Performance Tips

- Use appropriate file sizes (under 10MB recommended)
- Ensure good image quality for OCR accuracy
- Monitor OpenAI API usage and costs
- Consider implementing rate limiting for high-volume usage
