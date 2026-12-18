import { IsString, IsNotEmpty, IsEmail } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";

export class VerifyEmailDto {
  @ApiProperty({
    description: "Email verification token received via email",
    example: "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6",
  })
  @IsString({ message: "Verification token must be a string" })
  @IsNotEmpty({ message: "Verification token is required" })
  token: string;
}

export class ResendVerificationDto {
  @ApiProperty({
    description: "User email address to resend verification email",
    example: "user@example.com",
  })
  @IsEmail({}, { message: "Please provide a valid email address" })
  @IsNotEmpty({ message: "Email is required" })
  @Transform(({ value }) => value.toLowerCase())
  email: string;
}

export class EmailVerificationResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "Email verified successfully",
  })
  message: string;

  @ApiProperty({
    description: "User email verification status",
    example: true,
  })
  is_email_verified: boolean;

  @ApiProperty({
    description: "User ID",
    example: "507f1f77bcf86cd799439011",
  })
  user_id: string;
}
