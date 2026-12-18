import { ApiProperty } from "@nestjs/swagger";
import { UserProfileDto } from "./user-profile.dto";
import { VendorProfileDto } from "./vendor-profile.dto";

export class AuthResponseDto {
  @ApiProperty({
    description: "User profile information",
    type: UserProfileDto,
  })
  user: UserProfileDto;

  @ApiProperty({
    description: "JWT access token",
    example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  })
  access_token: string;

  @ApiProperty({
    description: "JWT refresh token",
    example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  })
  refresh_token: string;

  @ApiProperty({
    description: "Access token expiry time in seconds",
    example: 900,
  })
  access_token_expires_in: number;

  @ApiProperty({
    description: "Refresh token expiry time in seconds",
    example: 2592000,
  })
  refresh_token_expires_in: number;

  @ApiProperty({
    description: "Success message",
    example: "User registered successfully",
  })
  message: string;
}

export class VendorAuthResponseDto extends AuthResponseDto {
  @ApiProperty({
    description: "Vendor profile information",
    type: VendorProfileDto,
    required: false,
  })
  vendor?: VendorProfileDto;
}

export class RefreshTokenResponseDto {
  @ApiProperty({
    description: "New JWT access token",
    example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  })
  access_token: string;

  @ApiProperty({
    description: "New JWT refresh token",
    example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  })
  refresh_token: string;
}
