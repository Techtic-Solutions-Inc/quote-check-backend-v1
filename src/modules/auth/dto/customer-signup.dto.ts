import {
  IsEmail,
  IsString,
  MinLength,
  Matches,
  IsNotEmpty,
  IsOptional,
} from "class-validator";
import { ApiProperty } from "@nestjs/swagger";
import { Match } from "@/common/decorators/match.decorator";
import { Transform } from "class-transformer";

export class CustomerSignupDto {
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
    description: "Confirm password - must match the password field",
    example: "SecurePass123!",
  })
  @IsString({ message: "Confirm password must be a string" })
  @IsNotEmpty({ message: "Confirm password is required" })
  @Match("password", { message: "Confirm password must match password" })
  confirm_password: string;

  @ApiProperty({
    description: "User first name",
    example: "John",
  })
  @IsString({ message: "First name must be a string" })
  @IsNotEmpty({ message: "First name is required" })
  first_name: string;

  @ApiProperty({
    description: "User last name",
    example: "Doe",
  })
  @IsString({ message: "Last name must be a string" })
  @IsNotEmpty({ message: "Last name is required" })
  last_name: string;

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

  @ApiProperty({
    description: "User phone number",
    example: "1234567890",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Phone number must be a string" })
  phone_number?: string;

  @ApiProperty({
    description: "User country code",
    example: "+1",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Country code must be a string" })
  country_code?: string;
}
