import { ApiProperty } from "@nestjs/swagger";
import { IsString, IsNotEmpty } from "class-validator";

export class OAuthTokenExchangeDto {
  @ApiProperty({
    description: "JWT token received from OAuth callback",
    example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  })
  @IsString()
  @IsNotEmpty()
  token: string;
}

export class OAuthTokenExchangeResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "OAuth authentication successful",
  })
  message: string;

  @ApiProperty({
    description: "Access token for API authentication",
    example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  })
  access_token: string;

  @ApiProperty({
    description: "Refresh token for obtaining new access tokens",
    example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  })
  refresh_token: string;

  @ApiProperty({
    description: "Access token expiry time in seconds",
    example: 86400,
  })
  access_token_expires_in: number;

  @ApiProperty({
    description: "User profile information",
    example: {
      _id: "507f1f77bcf86cd799439011",
      email: "user@example.com",
      first_name: "John",
      last_name: "Doe",
      role: "customer",
      is_email_verified: true,
      quote_uploads_count: 0,
    },
  })
  user: any;
}

