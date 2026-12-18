import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsEmail, IsNotEmpty, IsString, MinLength, IsOptional } from "class-validator";

export class AdminLoginDto {
  @ApiProperty({
    example: "admin@example.com",
    description: "Admin email address",
  })
  @IsEmail({}, { message: "Please enter a valid email address" })
  @IsNotEmpty({ message: "Email is required" })
  @Transform(({ value }) => value.toLowerCase())
  email: string;

  @ApiProperty({
    example: "Admin@123",
    description: "Admin password",
  })
  @IsString()
  @IsNotEmpty({ message: "Password is required" })
  @MinLength(6, { message: "Password must be at least 6 characters long" })
  password: string;

  @ApiPropertyOptional({
    description: "FCM device token for push notifications (auto-registers on login)",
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
