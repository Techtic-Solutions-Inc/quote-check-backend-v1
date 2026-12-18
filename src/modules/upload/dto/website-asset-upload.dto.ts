import { ApiProperty } from "@nestjs/swagger";
import { IsString, IsEnum, IsOptional } from "class-validator";

export enum WebsiteAssetType {
  LOGO = "logo",
  FAVICON = "favicon",
}

export class WebsiteAssetUploadUrlDto {
  @ApiProperty({
    description: "Type of website asset to upload",
    enum: WebsiteAssetType,
    example: WebsiteAssetType.LOGO,
  })
  @IsEnum(WebsiteAssetType)
  asset_type: WebsiteAssetType;

  @ApiProperty({
    description: "File name for the asset",
    example: "company-logo.png",
  })
  @IsString()
  filename: string;

  @ApiProperty({
    description: "MIME type of the file",
    example: "image/png",
  })
  @IsString()
  mime_type: string;

  @ApiProperty({
    description: "Optional description of the asset",
    example: "Main company logo for website header",
    required: false,
  })
  @IsOptional()
  @IsString()
  description?: string;
}

export class WebsiteAssetUploadResponseDto {
  @ApiProperty({
    description: "Pre-signed URL for uploading the asset",
    example:
      "https://s3.amazonaws.com/bucket/website-assets/logo-123.png?signature=...",
  })
  upload_url: string;

  @ApiProperty({
    description: "Public URL to access the uploaded asset",
    example: "https://s3.amazonaws.com/bucket/website-assets/logo-123.png",
  })
  public_url: string;

  @ApiProperty({
    description: "Type of asset uploaded",
    enum: WebsiteAssetType,
    example: WebsiteAssetType.LOGO,
  })
  asset_type: WebsiteAssetType;

  @ApiProperty({
    description: "File name of the uploaded asset",
    example: "company-logo.png",
  })
  filename: string;

  @ApiProperty({
    description: "MIME type of the uploaded file",
    example: "image/png",
  })
  mime_type: string;

  @ApiProperty({
    description: "Optional description of the asset",
    example: "Main company logo for website header",
    required: false,
  })
  description?: string;
}
