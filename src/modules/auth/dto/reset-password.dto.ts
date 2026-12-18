import { Match } from "@/common/decorators/match.decorator";
import { ApiProperty } from "@nestjs/swagger";
import {
  IsNotEmpty,
  IsString,
  MinLength,
  MaxLength,
  Matches,
} from "class-validator";

export class ResetPasswordDto {
  @ApiProperty({
    description: "Password reset token from email",
    example: "abc123def456...",
  })
  @IsString({ message: "Token must be a string" })
  @IsNotEmpty({ message: "Token is required" })
  token: string;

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
    description: "Confirm password - must match the password field",
    example: "SecurePass123!",
  })
  @IsString({ message: "Confirm password must be a string" })
  @IsNotEmpty({ message: "Confirm password is required" })
  @Match("password", { message: "Confirm password must match password" })
  confirm_password: string;
}

export class ResetPasswordResponseDto {
  @ApiProperty({
    description: "Success message",
    example:
      "Password reset successfully. You can now login with your new password.",
  })
  message: string;
}

export class VendorSetPasswordDto {
  @ApiProperty({
    description:
      "Email verification token from admin invitation link (used to identify the vendor)",
    example: "abc123def456...",
  })
  @IsString({ message: "Token must be a string" })
  @IsNotEmpty({ message: "Token is required" })
  token: string;

  @ApiProperty({
    description:
      "Vendor password - must contain at least 8 characters, 1 uppercase, 1 lowercase, 1 number, and 1 special character",
    example: "SecurePass123!",
  })
  @IsString({ message: "Password must be a string" })
  @IsNotEmpty({ message: "Password is required" })
  @MinLength(8, { message: "Password must be at least 8 characters long" })
  password: string;

  @ApiProperty({
    description: "Confirm password - must match the password field",
    example: "SecurePass123!",
  })
  @IsString({ message: "Confirm password must be a string" })
  @IsNotEmpty({ message: "Confirm password is required" })
  @Match("password", { message: "Confirm password must match password" })
  confirm_password: string;
}

