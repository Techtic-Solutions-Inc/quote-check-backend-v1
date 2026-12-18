import {
  IsEmail,
  IsString,
  MinLength,
  Matches,
  IsNotEmpty,
  IsOptional,
  IsMongoId,
} from "class-validator";
import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";

export class GuestToUserDto {
  @ApiProperty({
    description: "Guest ID to convert to user account",
    example: "507f1f77bcf86cd799439011",
  })
  @IsMongoId({ message: "Guest ID must be a valid MongoDB ObjectId" })
  @IsNotEmpty({ message: "Guest ID is required" })
  guest_id: string;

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
