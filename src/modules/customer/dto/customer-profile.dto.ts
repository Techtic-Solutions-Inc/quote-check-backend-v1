import {
  IsOptional,
  IsString,
  IsEmail,
  IsBoolean,
  IsDateString,
  IsNumber,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class CustomerProfileDto {
  @ApiProperty({ description: "Customer's email address" })
  @IsEmail()
  email: string;

  @ApiProperty({ description: "Customer's first name" })
  @IsString()
  first_name: string;

  @ApiProperty({ description: "Customer's last name" })
  @IsString()
  last_name: string;

  @ApiPropertyOptional({ description: "Customer's phone number" })
  @IsOptional()
  @IsString()
  phone_number?: string;

  @ApiPropertyOptional({ description: "Customer's country code" })
  @IsOptional()
  @IsString()
  country_code?: string;

  @ApiPropertyOptional({ description: "Customer's address" })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ description: "Customer's city" })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({ description: "Customer's state" })
  @IsOptional()
  @IsString()
  state?: string;

  @ApiPropertyOptional({ description: "Customer's country" })
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional({ description: "Customer's zip code" })
  @IsOptional()
  @IsString()
  zip_code?: string;

  @ApiPropertyOptional({ description: "Customer's profile picture URL" })
  @IsOptional()
  @IsString()
  profile_pic?: string;

  @ApiProperty({ description: "Whether the customer is active" })
  @IsBoolean()
  is_active: boolean;

  @ApiProperty({ description: "Whether the customer's email is verified" })
  @IsBoolean()
  is_email_verified: boolean;

  @ApiPropertyOptional({ description: "Customer's last login date" })
  @IsOptional()
  @IsDateString()
  last_login_at?: Date;

  @ApiProperty({ description: "Number of quote uploads by customer" })
  @IsNumber()
  quote_uploads_count: number;

  @ApiPropertyOptional({ description: "Customer's last quote upload date" })
  @IsOptional()
  @IsDateString()
  last_quote_upload_at?: Date;

  @ApiProperty({ description: "Customer's creation date" })
  @IsDateString()
  created_at: Date;

  @ApiProperty({ description: "Customer's last update date" })
  @IsDateString()
  updated_at: Date;
}
