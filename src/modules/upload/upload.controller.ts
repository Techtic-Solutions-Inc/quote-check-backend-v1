import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UseGuards,
  UseFilters,
  Get,
  Query,
  Put,
  Req,
  Res,
  Param,
  NotFoundException,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiQuery,
  ApiParam,
} from "@nestjs/swagger";
import { JwtAuthGuard } from "src/common/guards/jwt.guard";
import { v4 as uuid } from "uuid";
import {
  VendorDocumentUploadUrlDto,
  VendorDocumentUploadResponseDto,
} from "./dto/vendor-document-upload.dto";
import {
  QuoteDocumentUploadUrlDto,
  QuoteDocumentUploadResponseDto,
} from "./dto/quote-document-upload.dto";
import {
  WebsiteAssetUploadUrlDto,
  WebsiteAssetUploadResponseDto,
  WebsiteAssetType,
} from "./dto/website-asset-upload.dto";

import { UploadService } from "./upload.service";
import { ConfigService } from "@nestjs/config";
import { existsSync, writeFileSync } from "fs";
import { mkdirSync } from "fs";
import { extname } from "path";
import { Request, Response } from "express";
import { UploadExceptionFilter } from "@/common/filters/upload-exception.filter";
import { User } from "@/common/decorators/user.decorator";
import { DocumentTypeEnum } from "../../common/constants/document-types.constant";

/**
 * Helper function to get max file size based on environment and file type
 */
function getMaxFileSize(
  configService: ConfigService,
  fileType: "general" | "vendor-business-documents"
): number {
  // In production, allow unlimited file size
  if (process.env.NODE_ENV === "production") {
    return Number.MAX_SAFE_INTEGER;
  }

  // In development, use configured limits
  switch (fileType) {
    case "vendor-business-documents":
      return (
        (configService.get<number>(
          "MAXIMUM_VENDOR_BUSINESS_DOCUMENT_FILE_SIZE"
        ) ?? 100) *
        1024 *
        1024
      );

    default:
      return (configService.get<number>("MAX_FILE_SIZE") ?? 5) * 1024 * 1024;
  }
}

@Controller("upload")
@ApiBearerAuth()
@UseFilters(UploadExceptionFilter)
export class UploadController {
  constructor(
    private readonly uploadService: UploadService,
    private readonly configService: ConfigService
  ) {}

  @Post("vendor-business-document-url")
  @ApiOperation({
    summary:
      "Generate a secure presigned upload URL for vendor business documents",
    description:
      "Returns a temporary upload URL for vendor business documents. File size limit: 10MB. Supported file types: PDF, DOC, DOCX, images (JPEG, PNG, GIF).",
  })
  @ApiBody({ type: VendorDocumentUploadUrlDto })
  @ApiResponse({
    status: 200,
    description: "Vendor document upload URL generated successfully",
    type: VendorDocumentUploadResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Invalid file type, document type, or missing parameters",
  })
  async getVendorDocumentUploadUrl(@Body() body: VendorDocumentUploadUrlDto) {
    const { fileName, mimeType, documentType, description } = body;
    console.log("environment", this.configService.get("NODE_ENV"));

    if (this.configService.get("NODE_ENV") === "production") {
      return this.uploadService.generateS3UploadUrl(
        "vendor-business-documents",
        fileName,
        mimeType,
        documentType
      );
    } else {
      // Development mode - return mock response
      return {
        upload_url: `${this.configService.get("BACKEND_URL")}/api/upload/vendor-business-document`,
        method: "PUT",
        maxSize: getMaxFileSize(this.configService, "general"),
        expiresIn: 300, // 5 minutes
        documentType,
        fileKey: `vendor-business-documents/${documentType}/dev-${Date.now()}-${fileName}`,
        description,
      };
    }
  }

  @ApiOperation({
    summary: "Upload vendor business document via PUT with raw binary body",
    description: `Send raw file buffer (e.g., PDF, DOC, DOCX, images) in the request body with the appropriate Content-Type header. Must use Postman, curl, or frontend — Swagger UI doesn't support raw binary upload.`,
  })
  @ApiConsumes(
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/gif"
  )
  @ApiQuery({ name: "filename", required: true })
  @ApiQuery({
    name: "documentType",
    required: true,
    enum: DocumentTypeEnum,
    description: `Document type. Valid values: ${Object.values(DocumentTypeEnum).join(", ")}`,
  })
  @ApiResponse({
    status: 201,
    description: "Vendor document uploaded successfully",
  })
  @ApiResponse({ status: 400, description: "Invalid file" })
  @Put("vendor-business-document")
  async uploadVendorDocument(
    @Req() req: Request,
    @Res() res: Response,
    @Query("filename") filename: string,
    @Query("documentType") documentType: string
  ) {
    if (!filename) {
      throw new BadRequestException("Filename is required in query");
    }

    if (!documentType) {
      throw new BadRequestException("Document type is required in query");
    }

    // Validate document type against enum
    if (
      !Object.values(DocumentTypeEnum).includes(
        documentType as DocumentTypeEnum
      )
    ) {
      throw new BadRequestException(
        `Invalid document type. Allowed types: ${Object.values(DocumentTypeEnum).join(", ")}`
      );
    }

    const contentType = req.headers["content-type"];
    const allowedTypes = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/gif",
    ];

    if (
      !contentType ||
      !this.uploadService.validateContentType(contentType, allowedTypes)
    ) {
      throw new BadRequestException(
        `Invalid or unsupported Content-Type. Allowed types: ${allowedTypes.join(", ")}`
      );
    }

    const ext = extname(filename) || `.${contentType.split("/")[1]}`;
    const id = `${Date.now()}-${uuid()}${ext}`;
    const dir = `./uploads/vendor-business-documents/${documentType}`;

    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }

    const filePath = `${dir}/${id}`;

    try {
      // Get max file size for vendor documents
      const maxSize = getMaxFileSize(this.configService, "general");

      // Use the improved file processing method
      const { buffer, size } = await this.uploadService.processFileBuffer(
        req as any,
        filePath,
        maxSize
      );

      // Write the file
      writeFileSync(filePath, buffer);

      const fileUrl = `${this.configService.get("BACKEND_URL")}/uploads/vendor-business-documents/${documentType}/${id}`;

      res.status(201).json({
        success: true,
        fileUrl,
        key: `uploads/vendor-business-documents/${documentType}/${id}`,
        originalName: filename,
        storedName: id,
        size: size,
        mimeType: contentType,
        documentType,
        message: "Vendor document uploaded successfully",
        maxSize: maxSize,
        maxSizeMB: maxSize / (1024 * 1024),
      });
    } catch (error) {
      if (error instanceof BadRequestException) {
        res.status(400).json({
          success: false,
          error: error.message,
          code: "VALIDATION_ERROR",
        });
      } else {
        console.error("Vendor document upload error:", error);
        res.status(500).json({
          success: false,
          error: "Upload failed",
          details: error.message,
          code: "UPLOAD_ERROR",
        });
      }
    }
  }

  // @UseGuards(JwtAuthGuard)
  @Post("quote-document-url")
  @ApiOperation({
    summary: "Generate a secure presigned upload URL for quote documents",
    description:
      "Returns a temporary upload URL for quote documents. File size limit: 10MB. Supported file types: PDF and images (JPEG, PNG, GIF).",
  })
  @ApiBody({ type: QuoteDocumentUploadUrlDto })
  @ApiResponse({
    status: 200,
    description: "Quote document upload URL generated successfully",
    type: QuoteDocumentUploadResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Invalid file type or missing parameters",
  })
  async getQuoteDocumentUploadUrl(
    @Body() body: QuoteDocumentUploadUrlDto,
    @User() user: any
  ) {
    const { fileName, mimeType, description } = body;

    if (this.uploadService.isProduction) {
      return this.uploadService.generateS3UploadUrl(
        "quote-documents",
        fileName,
        mimeType,
      );
    }

    return this.uploadService.buildDevelopmentQuoteUploadIntent(
      fileName,
      getMaxFileSize(this.configService, "general"),
      description,
    );
  }

  @ApiOperation({
    summary: "Upload quote document via PUT with raw binary body",
    description: `Send raw file buffer (e.g., PDF, images) in the request body with the appropriate Content-Type header. Must use Postman, curl, or frontend — Swagger UI doesn't support raw binary upload.`,
  })
  @ApiConsumes(
    "application/pdf",
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/gif"
  )
  @ApiQuery({ name: "filename", required: true })
  @ApiResponse({
    status: 201,
    description: "Quote document uploaded successfully",
  })
  // @UseGuards(JwtAuthGuard)
  @ApiResponse({ status: 400, description: "Invalid file" })
  @Put("quote-document")
  async uploadQuoteDocument(
    @Req() req: Request,
    @Res() res: Response,
    @Query("filename") filename: string,
    @User() user: any
  ) {
    this.uploadService.assertLocalQuoteUploadEnabled();

    if (!filename) {
      throw new BadRequestException("Filename is required in query");
    }

    const contentType = req.headers["content-type"];
    const allowedTypes = [
      "application/pdf",
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/gif",
    ];

    if (
      !contentType ||
      !this.uploadService.validateContentType(contentType, allowedTypes)
    ) {
      throw new BadRequestException(
        `Invalid or unsupported Content-Type. Allowed types: ${allowedTypes.join(", ")}`
      );
    }

    const ext = extname(filename) || `.${contentType.split("/")[1]}`;
    const id = `${Date.now()}-${uuid()}${ext}`;
    const dir = `./uploads/quote-documents`;

    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }

    const filePath = `${dir}/${id}`;

    try {
      // Get max file size for vendor documents
      const maxSize = getMaxFileSize(this.configService, "general");

      // Use the improved file processing method
      const { buffer, size } = await this.uploadService.processFileBuffer(
        req as any,
        filePath,
        maxSize
      );

      // Write the file
      writeFileSync(filePath, buffer);

      const refs = this.uploadService.buildLocalQuoteDocumentRefs(id);

      res.status(201).json({
        success: true,
        storage_mode: refs.storage_mode,
        environment: "development",
        fileUrl: refs.file_url,
        file_url: refs.file_url,
        file_path: refs.file_path,
        file_key: refs.file_key,
        key: refs.file_key,
        originalName: filename,
        storedName: id,
        size: size,
        mimeType: contentType,
        message: "Quote document uploaded successfully",
        maxSize: maxSize,
        maxSizeMB: maxSize / (1024 * 1024),
      });
    } catch (error) {
      if (error instanceof BadRequestException) {
        res.status(400).json({
          success: false,
          error: error.message,
          code: "VALIDATION_ERROR",
        });
      } else {
        console.error("Quote document upload error:", error);
        res.status(500).json({
          success: false,
          error: "Upload failed",
          details: error.message,
          code: "UPLOAD_ERROR",
        });
      }
    }
  }

  @Post("website-asset-url")
  @ApiOperation({
    summary:
      "Generate a secure presigned upload URL for website assets (logo/favicon)",
    description:
      "Returns a temporary upload URL for website assets. File size limit: 5MB. Supported file types: Images (JPEG, PNG, GIF, SVG, ICO).",
  })
  @ApiBody({ type: WebsiteAssetUploadUrlDto })
  @ApiResponse({
    status: 200,
    description: "Website asset upload URL generated successfully",
    type: WebsiteAssetUploadResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Invalid file type or missing parameters",
  })
  @UseGuards(JwtAuthGuard)
  async getWebsiteAssetUploadUrl(@Body() body: WebsiteAssetUploadUrlDto) {
    const { asset_type, filename, mime_type, description } = body;

    // Validate file type for website assets
    const allowedMimeTypes = [
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/gif",
      "image/svg+xml",
      "image/x-icon",
      "image/vnd.microsoft.icon",
    ];

    if (!this.uploadService.validateContentType(mime_type, allowedMimeTypes)) {
      throw new BadRequestException(
        `Invalid file type. Allowed types: ${allowedMimeTypes.join(", ")}`
      );
    }

    if (this.configService.get("NODE_ENV") === "production") {
      return this.uploadService.generateS3UploadUrl(
        "website-assets",
        filename,
        mime_type
      );
    } else {
      // Development mode - return mock response
      return {
        upload_url: `${this.configService.get("BACKEND_URL")}/api/upload/website-asset`,
        method: "PUT",
        max_size: 5 * 1024 * 1024, // 5MB
        expires_in: 300, // 5 minutes
        asset_type,
        file_key: `website-assets/${asset_type}/dev-${Date.now()}-${filename}`,
        description,
      };
    }
  }

  @ApiOperation({
    summary: "Upload website asset via PUT with raw binary body",
    description: `Send raw file buffer (e.g., PNG, JPEG, SVG, ICO) in the request body with the appropriate Content-Type header. Must use Postman, curl, or frontend — Swagger UI doesn't support raw binary upload.`,
  })
  @ApiConsumes(
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/gif",
    "image/svg+xml",
    "image/x-icon",
    "image/vnd.microsoft.icon"
  )
  @ApiQuery({ name: "filename", required: true })
  @ApiQuery({ name: "asset_type", required: true, enum: WebsiteAssetType })
  @ApiResponse({
    status: 201,
    description: "Website asset uploaded successfully",
  })
  @UseGuards(JwtAuthGuard)
  @ApiResponse({ status: 400, description: "Invalid file" })
  @Put("website-asset")
  async uploadWebsiteAsset(
    @Req() req: Request,
    @Res() res: Response,
    @Query("filename") filename: string,
    @Query("asset_type") asset_type: WebsiteAssetType,
    @User() user: any
  ) {
    if (!filename) {
      throw new BadRequestException("Filename is required in query");
    }

    if (!asset_type || !Object.values(WebsiteAssetType).includes(asset_type)) {
      throw new BadRequestException("Valid asset_type is required in query");
    }

    const contentType = req.headers["content-type"];
    const allowedTypes = [
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/gif",
      "image/svg+xml",
      "image/x-icon",
      "image/vnd.microsoft.icon",
    ];

    if (
      !contentType ||
      !this.uploadService.validateContentType(contentType, allowedTypes)
    ) {
      throw new BadRequestException(
        `Invalid or unsupported Content-Type. Allowed types: ${allowedTypes.join(", ")}`
      );
    }

    const ext = extname(filename) || `.${contentType.split("/")[1]}`;
    const id = `${Date.now()}-${uuid()}${ext}`;
    const dir = `./uploads/website-assets/${asset_type}`;

    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }

    const filePath = `${dir}/${id}`;

    try {
      const chunks: Buffer[] = [];
      req.on("data", (chunk) => chunks.push(chunk));

      req.on("end", () => {
        const buffer = Buffer.concat(chunks);

        // Check file size (5MB limit for website assets)
        const maxSize = 5 * 1024 * 1024; // 5MB
        if (buffer.length > maxSize) {
          res.status(400).json({
            success: false,
            error: "File too large. Maximum size: 5MB",
            code: "FILE_TOO_LARGE",
          });
          return;
        }

        writeFileSync(filePath, buffer);

        const fileUrl = `${this.configService.get("BACKEND_URL")}/uploads/website-assets/${asset_type}/${id}`;

        res.status(201).json({
          success: true,
          fileUrl,
          key: `uploads/website-assets/${asset_type}/${id}`,
          originalName: filename,
          storedName: id,
          size: buffer.length,
          mimeType: contentType,
          assetType: asset_type,
          message: "Website asset uploaded successfully",
          maxSize: maxSize,
          maxSizeMB: maxSize / (1024 * 1024),
        });
      });

      req.on("error", (error) => {
        console.error("Website asset upload stream error:", error);
        res.status(500).json({
          success: false,
          error: "Upload stream error",
          details: error.message,
          code: "UPLOAD_STREAM_ERROR",
        });
      });
    } catch (error) {
      if (error instanceof BadRequestException) {
        res.status(400).json({
          success: false,
          error: error.message,
          code: "VALIDATION_ERROR",
        });
      } else {
        console.error("Website asset upload error:", error);
        res.status(500).json({
          success: false,
          error: "Upload failed",
          details: error.message,
          code: "UPLOAD_ERROR",
        });
      }
    }
  }
}
