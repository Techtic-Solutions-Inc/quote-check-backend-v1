import { IsString, IsOptional, IsNotEmpty, IsEnum } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";
import { UserStatusEnum } from "../../../common/constants/user-status.constant";

export class UpdateProfileDto {
  @ApiProperty({
    description: "User first name",
    example: "John",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "First name must be a string" })
  @IsNotEmpty({ message: "First name cannot be empty" })
  first_name?: string;

  @ApiProperty({
    description: "User last name",
    example: "Doe",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Last name must be a string" })
  @IsNotEmpty({ message: "Last name cannot be empty" })
  last_name?: string;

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

  @ApiProperty({
    description: "User address",
    example: "123 Main St",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Address must be a string" })
  address?: string;

  @ApiProperty({
    description: "User city",
    example: "New York",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "City must be a string" })
  city?: string;

  @ApiProperty({
    description: "User state",
    example: "NY",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "State must be a string" })
  state?: string;

  @ApiProperty({
    description: "User country",
    example: "United States",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Country must be a string" })
  country?: string;

  @ApiProperty({
    description: "User zip code",
    example: "12345",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Zip code must be a string" })
  zip_code?: string;

  @ApiProperty({
    description: "User profile picture URL",
    example: "https://example.com/profile.jpg",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Profile picture URL must be a string" })
  profile_pic?: string;

  @ApiProperty({
    description: "User account status",
    enum: UserStatusEnum,
    example: UserStatusEnum.ACTIVE,
    required: false,
  })
  @IsOptional()
  @IsEnum(UserStatusEnum, { message: "Status must be a valid user status" })
  status?: UserStatusEnum;

  @ApiProperty({
    description: "Reason for suspension (required when status is SUSPENDED)",
    required: false,
    example: "Violation of terms of service",
  })
  @IsOptional()
  @IsString({ message: "Suspension reason must be a string" })
  suspension_reason?: string;
}

export class UpdateProfileResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "Profile updated successfully",
  })
  message: string;

  @ApiProperty({
    description: "Updated user profile data",
  })
  user: {
    id: string;
    email: string;
    first_name: string;
    last_name: string;
    phone_number?: string;
    country_code?: string;
    address?: string;
    city?: string;
    state?: string;
    country?: string;
    zip_code?: string;
    profile_pic?: string;
    status: UserStatusEnum;
    suspension_reason?: string;
    updated_at: Date;
  };
}

export class UpdateAdminProfileResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "Admin profile updated successfully",
  })
  message: string;

  @ApiProperty({
    description: "Updated admin profile data",
  })
  admin: {
    id: string;
    email: string;
    first_name: string;
    last_name: string;
    phone_number?: string;
    country_code?: string;
    address?: string;
    city?: string;
    state?: string;
    country?: string;
    zip_code?: string;
    profile_pic?: string;
    role: string;
    status: UserStatusEnum;
    is_email_verified: boolean;
    updated_at: Date;
  };
}
