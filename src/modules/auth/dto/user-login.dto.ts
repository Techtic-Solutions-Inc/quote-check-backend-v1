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

export class UserLoginDto {
  @ApiProperty({
    description: "User email address",
    example: "user@example.com",
  })
  @IsEmail({}, { message: "Please provide a valid email address" })
  @IsNotEmpty({ message: "Email is required" })
  @Transform(({ value }) => value.toLowerCase())
  email: string;

  @ApiProperty({
    description:
      "User password - must contain at least 8 characters, 1 uppercase, 1 lowercase, 1 number, and 1 special character",
    example: "SecurePass123!",
  })
  @IsString({ message: "Password must be a string" })
  @IsNotEmpty({ message: "Password is required" })
  @MinLength(8, { message: "Password must be at least 8 characters long" })
  password: string;

  @ApiProperty({
    description: "Client IP address",
    example: "192.168.1.1",
  })
  @IsString({ message: "IP address must be a string" })
  @IsNotEmpty({ message: "IP address is required" })
  ip_address: string;

  @ApiProperty({
    description: "User agent string from the client browser",
    example: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
  })
  @IsString({ message: "User agent must be a string" })
  @IsNotEmpty({ message: "User agent is required" })
  user_agent: string;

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
