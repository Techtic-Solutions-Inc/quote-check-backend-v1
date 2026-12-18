import {
  IsOptional,
  IsString,
  IsEmail,
  Matches,
  MinLength,
  MaxLength,
} from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";

export class UpdateCustomerProfileDto {
  @ApiPropertyOptional({
    description: "Customer's first name",
    example: "John",
  })
  @IsOptional()
  @IsString({ message: "First name must be a string" })
  @MinLength(1, { message: "First name cannot be empty" })
  @MaxLength(50, { message: "First name cannot exceed 50 characters" })
  @Matches(/^[a-zA-Z\s\-'\.]+$/, {
    message:
      "First name can only contain letters, spaces, hyphens, apostrophes, and periods",
  })
  first_name?: string;

  @ApiPropertyOptional({
    description: "Customer's last name",
    example: "Doe",
  })
  @IsOptional()
  @IsString({ message: "Last name must be a string" })
  @MinLength(1, { message: "Last name cannot be empty" })
  @MaxLength(50, { message: "Last name cannot exceed 50 characters" })
  @Matches(/^[a-zA-Z\s\-'\.]+$/, {
    message:
      "Last name can only contain letters, spaces, hyphens, apostrophes, and periods",
  })
  last_name?: string;

  @ApiPropertyOptional({
    description: "Customer's phone number (numeric only)",
    example: "1234567890",
  })
  @IsOptional()
  @IsString({ message: "Phone number must be a string" })
  @Matches(/^[0-9]+$/, {
    message: "Phone number must contain only numeric characters",
  })
  @MinLength(10, { message: "Phone number must be at least 10 digits" })
  @MaxLength(15, { message: "Phone number cannot exceed 15 digits" })
  phone_number?: string;

  @ApiPropertyOptional({
    description: "Customer's email address (must be unique)",
    example: "john.doe@example.com",
  })
  @IsOptional()
  @IsEmail({}, { message: "Please enter a valid email address" })
  @MaxLength(255, { message: "Email cannot exceed 255 characters" })
  email?: string;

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
}
