import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsOptional, IsString, MinLength } from "class-validator";

export class UpdateSubAdminDto {
  @ApiProperty({
    description: "Sub admin email address",
    example: "subadmin@example.com",
    required: false,
  })
  @IsOptional()
  @IsEmail({}, { message: "Please provide a valid email address" })
  email?: string;

  @ApiProperty({
    description: "Sub admin first name",
    example: "John",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "First name must be a string" })
  first_name?: string;

  @ApiProperty({
    description: "Sub admin last name",
    example: "Doe",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Last name must be a string" })
  last_name?: string;

  @ApiProperty({
    description: "Sub admin phone number",
    example: "+1234567890",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Phone number must be a string" })
  phone_number?: string;

  @ApiProperty({
    description: "Sub admin country code",
    example: "+1",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Country code must be a string" })
  country_code?: string;

  @ApiProperty({
    description: "Sub admin address",
    example: "123 Main St, City, State",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Address must be a string" })
  address?: string;
}
