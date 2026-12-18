import {
  IsString,
  IsOptional,
  IsObject,
  IsBoolean,
  IsEmail,
  IsUrl,
  IsNumber,
  Min,
  Max,
} from "class-validator";
import { Type } from "class-transformer";

export class CreateWebsiteConfigDto {
  @IsString()
  site_name: string;

  @IsOptional()
  @IsUrl()
  logo_url?: string;

  @IsOptional()
  @IsUrl()
  favicon_url?: string;

  @IsOptional()
  @IsObject()
  social_media?: {
    facebook?: string;
    twitter?: string;
    linkedin?: string;
    instagram?: string;
    youtube?: string;
  };

  @IsOptional()
  @IsObject()
  contact_info?: {
    address?: string;
    phone_number?: string;
    state?: string;
    zip_code?: string;
    country?: string;
    email?: string;
  };

  @IsOptional()
  @IsObject()
  seo_settings?: {
    meta_title?: string;
    meta_description?: string;
    meta_keywords?: string;
  };

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  vendor_invite_radius_miles?: number;
}
