import {
  IsEmail,
  IsString,
  IsNotEmpty,
  MinLength,
  Matches,
  IsOptional,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";

export class VendorLoginDto {
  @ApiProperty({
    description: "Vendor email address",
    example: "vendor@example.com",
  })
  @IsEmail({}, { message: "Please provide a valid email address" })
  @IsNotEmpty({ message: "Email is required" })
  @Transform(({ value }) => value.toLowerCase())
  email: string;

  @ApiProperty({
    description:
      "Vendor password - must contain at least 8 characters, 1 uppercase, 1 lowercase, 1 number, and 1 special character",
    example: "SecurePass123!",
  })
  @IsString({ message: "Password must be a string" })
  @IsNotEmpty({ message: "Password is required" })
  @MinLength(8, { message: "Password must be at least 8 characters long" })
  password: string;

  @ApiPropertyOptional({
    description:
      "FCM device token for push notifications (auto-registers on login)",
    example: "fcm_token_from_firebase_client",
  })
  @IsOptional()
  @IsString()
  device_token?: string;

  @ApiPropertyOptional({
    description: "Device type (web, ios, android)",
    example: "web",
  })
  @IsOptional()
  @IsString()
  device_type?: string;

  @ApiPropertyOptional({
    description: "Device name or browser",
    example: "Chrome Browser",
  })
  @IsOptional()
  @IsString()
  device_name?: string;
}
