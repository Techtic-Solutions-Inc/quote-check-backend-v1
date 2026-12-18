# PDF Report Generation API Documentation

## Overview

The PDF Report Generation API allows users to generate professional PDF reports for their processed quotes. The system automatically generates a comprehensive report with the company theme, stores it in S3 (production) or locally (development), and sends an email with a download link.

## Features

- **Professional PDF Generation**: Creates beautifully formatted PDF reports matching the QuoteCheckIt brand theme
- **Automatic Email Delivery**: Sends the report link to the user's email
- **Cloud Storage**: Stores PDFs in AWS S3 for production or locally for development
- **Comprehensive Analysis**: Includes vendor info, line items, fairness scores, transparency issues, and recommendations
- **Secure Access**: JWT authentication required
- **Real-time Generation**: Generates PDF on-demand with minimal delay

## API Endpoint

### Generate PDF Report

**POST** `/api/pdf-reports/generate`

Generates a professional PDF report for a processed quote and sends it via email.

**Authentication**: Required (JWT Bearer Token)

**Authorization**: USER, VENDOR, or ADMIN roles

**Request Body**:
```json
{
  "processed_quote_id": "507f1f77bcf86cd799439011"
}
```

**Success Response** (200 OK):
```json
{
  "success": true,
  "status_code": 200,
  "message": "PDF report generated and sent successfully",
  "data": {
    "report_id": "507f1f77bcf86cd799439012",
    "report_url": "https://s3.amazonaws.com/bucket/reports/quote-report-123456.pdf",
    "file_name": "quote-report-507f1f77bcf86cd799439011-1699999999.pdf",
    "file_size": 245760,
    "sent_to_email": "customer@example.com",
    "email_sent": true,
    "generated_at": "2025-01-15T10:30:00.000Z",
    "vendor_name": "ABC Plumbing Services",
    "service_category": "PLUMBING",
    "fairness_score": 75,
    "quote_total": 1500.00
  },
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

**Error Responses**:

**400 Bad Request** - Quote not completed:
```json
{
  "success": false,
  "status_code": 400,
  "message": "Quote processing is not completed yet. Please wait for processing to complete.",
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

**404 Not Found** - Quote not found:
```json
{
  "success": false,
  "status_code": 404,
  "message": "Processed quote with ID 507f1f77bcf86cd799439011 not found",
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

**401 Unauthorized** - Invalid or missing token:
```json
{
  "success": false,
  "status_code": 401,
  "message": "Unauthorized",
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

## PDF Report Contents

The generated PDF report includes:

### 1. Header Section
- Company branding with gradient (#D82F44 to #B71C2C)
- Report title
- Generation date
- QuoteCheckIt.com branding

### 2. Vendor Information
- Vendor name
- Quote date
- Service category
- Location and ZIP code
- Contact information (if available)
- License number (if available)

### 3. Fairness Score Analysis
- Large circular score display (0-100%)
- Color-coded based on score:
  - Excellent (80-100%): Green gradient
  - Good (60-79%): Blue gradient
  - Fair (40-59%): Yellow gradient
  - Poor (<40%): Red gradient
- Overall verdict (Excellent Deal / Good Value / Fair Price / Needs Review)
- Fairness summary text

### 4. Line Items Table
- Item name and description
- Quantity
- Unit price
- Total price
- Classification (Material / Labor / Equipment / Fee)
- Verdict badge (Fair / Overpriced / Underpriced / Excellent)

### 5. Quote Totals
- Subtotal
- Taxes & fees
- Grand total
- Professional formatting

### 6. Transparency Issues
- Missing model numbers
- Vague descriptions
- Missing breakdowns
- Unclear pricing
- Missing warranty information

### 7. Recommendations
- AI-generated recommendations based on the analysis

### 8. Footer
- QuoteCheckIt.com branding
- Copyright information
- Professional disclaimer

## Email Notification

When a PDF is generated, an email is automatically sent to the user with:

- **Subject**: "Your Quote Analysis Report - [Vendor Name]"
- **Content**:
  - Greeting with user's name
  - Summary of the quote (vendor, category, total, fairness score)
  - Download button linking to the PDF
  - Report details table
  - List of what's included in the report
  - Support contact information

### Email Template Features
- Responsive design
- Company branding (red #D82F44 theme)
- Mobile-friendly
- Professional formatting
- Clear call-to-action button

## File Storage

### Development Environment
- **Storage Location**: `./uploads/reports/`
- **URL Format**: `http://localhost:5000/uploads/reports/{filename}`
- **File Naming**: `quote-report-{processed_quote_id}-{timestamp}.pdf`
- **Access**: Direct file access via backend URL

### Production Environment
- **Storage Location**: AWS S3 bucket under `reports/` folder
- **URL Format**: `https://{bucket}.s3.amazonaws.com/reports/{filename}`
- **File Naming**: `quote-report-{processed_quote_id}-{timestamp}.pdf`
- **Access**: Public read access via S3 URL

## Database Schema

### reports Collection

```typescript
{
  _id: ObjectId,
  processed_quote_id: ObjectId,      // Reference to processed quote
  quote_upload_id: ObjectId,         // Reference to quote upload
  generated_by: ObjectId,            // User who generated the report
  file_name: string,                 // PDF filename
  file_url: string,                  // Full URL to access PDF
  file_key: string,                  // S3 key or local filename
  file_size: number,                 // Size in bytes
  sent_to_email: string,             // Email where report was sent
  email_sent: boolean,               // Email delivery status
  email_sent_at: Date,               // When email was sent
  environment: "development" | "production",
  created_at: Date,
  updated_at: Date
}
```

### Indexes
- `processed_quote_id` (ascending)
- `quote_upload_id` (ascending)
- `generated_by` (ascending)
- `created_at` (descending)

## Frontend Integration

### Example: Generate PDF Report

```typescript
const generatePdfReport = async (processedQuoteId: string) => {
  try {
    const response = await fetch('/api/pdf-reports/generate', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        processed_quote_id: processedQuoteId,
      }),
    });

    const result = await response.json();

    if (result.success) {
      // Show success message
      showNotification('PDF report generated and sent to your email!');
      
      // Open PDF in new tab
      window.open(result.data.report_url, '_blank');
      
      // Or download the PDF
      downloadPdf(result.data.report_url, result.data.file_name);
    } else {
      showError(result.message);
    }
  } catch (error) {
    console.error('Error generating PDF report:', error);
    showError('Failed to generate PDF report');
  }
};
```

### Example: Download PDF Function

```typescript
const downloadPdf = (url: string, filename: string) => {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.target = '_blank';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};
```

### Example: Display Download Button

```tsx
// React Component Example
const QuoteReportButton = ({ processedQuoteId }) => {
  const [loading, setLoading] = useState(false);
  
  const handleGenerateReport = async () => {
    setLoading(true);
    try {
      await generatePdfReport(processedQuoteId);
    } finally {
      setLoading(false);
    }
  };
  
  return (
    <button 
      onClick={handleGenerateReport}
      disabled={loading}
      className="btn btn-primary"
    >
      {loading ? (
        <>
          <Spinner size="sm" /> Generating PDF...
        </>
      ) : (
        <>
          <FileDownload /> Download PDF Report
        </>
      )}
    </button>
  );
};
```

## Environment Variables

Required environment variables:

```bash
# AWS S3 Configuration (for production)
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your-aws-access-key
AWS_SECRET_ACCESS_KEY=your-aws-secret-key
AWS_S3_BUCKET=your-s3-bucket-name

# Backend URL (for development PDF links)
BACKEND_URL=http://localhost:5000

# Frontend URL (for email links)
FRONTEND_URL=http://localhost:3000

# Support Email
SUPPORT_EMAIL=support@quotecheckit.com

# Node Environment
NODE_ENV=development  # or production
```

## PDF Generation Libraries

The system uses two PDF generation libraries with automatic fallback:

1. **Primary**: Puppeteer
   - Full-featured HTML to PDF conversion
   - Excellent CSS support
   - Headless Chrome rendering

2. **Fallback**: html-pdf-node
   - Lightweight alternative
   - Good compatibility
   - Simpler configuration

### Installation

```bash
npm install puppeteer html-pdf-node
```

### Puppeteer Configuration

For production environments (especially serverless), you may need additional configuration:

```bash
# For AWS Lambda or serverless environments
npm install @sparticuz/chromium puppeteer-core
```

## Performance

### Expected Performance
- **PDF Generation Time**: 2-5 seconds
- **Email Delivery**: 1-2 seconds
- **Total Process**: 3-7 seconds
- **File Size**: 200KB - 500KB (depending on content)

### Optimization Tips
1. **Caching**: Store generated PDFs to avoid regeneration
2. **Async Processing**: Use background jobs for large reports
3. **CDN**: Use CloudFront for faster S3 delivery
4. **Compression**: Enable PDF compression if needed

## Security

### Access Control
- **Authentication**: JWT token required
- **Authorization**: User must be the uploader or admin
- **File Access**: Public read for S3, server-based for local

### Best Practices
1. Validate processed quote ownership
2. Sanitize filename and paths
3. Set appropriate S3 bucket policies
4. Use secure HTTPS URLs
5. Implement rate limiting for PDF generation

## Error Handling

### Common Errors

**PDF Generation Failed**:
```
Possible causes:
- Puppeteer installation issues
- Insufficient memory
- Template compilation errors
- Missing dependencies

Solution: Check logs, ensure puppeteer is installed, verify template syntax
```

**S3 Upload Failed**:
```
Possible causes:
- Invalid AWS credentials
- Bucket doesn't exist
- Insufficient permissions
- Network issues

Solution: Verify AWS configuration, check IAM policies, test bucket access
```

**Email Delivery Failed**:
```
Possible causes:
- Invalid SMTP configuration
- Network issues
- Invalid recipient email

Solution: Check SMTP settings, verify email address, check mailer logs
```

## Troubleshooting

### Issue: PDF Generation Timeout

**Solution**:
```typescript
// Increase Puppeteer timeout
const pdfBuffer = await page.pdf({
  format: 'A4',
  printBackground: true,
  timeout: 60000, // 60 seconds
});
```

### Issue: Missing Fonts in PDF

**Solution**:
- Install system fonts or include web fonts in template
- Use web-safe fonts as fallback

### Issue: Images Not Appearing in PDF

**Solution**:
- Ensure images are base64 encoded or accessible via URL
- Wait for images to load before generating PDF

## Best Practices

1. **Regeneration**: Allow users to regenerate reports if needed
2. **Storage Management**: Implement cleanup for old PDFs
3. **Template Updates**: Version your templates for consistency
4. **Error Logging**: Log all PDF generation errors for debugging
5. **User Feedback**: Show progress indicators during generation
6. **Testing**: Test PDF generation in both dev and production environments

## Monitoring

### Key Metrics to Track
- PDF generation success rate
- Average generation time
- Email delivery rate
- Storage usage
- Error rates by type

### Logging
```typescript
// Service logs important events
this.logger.log('PDF report generated successfully');
this.logger.error('Error generating PDF', error.stack);
this.logger.warn('Puppeteer not available, using fallback');
```

## Future Enhancements

Potential improvements:
- [ ] Custom branding per user/company
- [ ] Multiple report templates
- [ ] Scheduled report generation
- [ ] Batch report generation
- [ ] Report history and management
- [ ] Custom report sections
- [ ] Watermarking support
- [ ] Digital signatures
- [ ] Multi-language support

## Support

For issues or questions:
- Check server logs for detailed errors
- Verify environment configuration
- Test with sample quotes
- Contact support team with error details

