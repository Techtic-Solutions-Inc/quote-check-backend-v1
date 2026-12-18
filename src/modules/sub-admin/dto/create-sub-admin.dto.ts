import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsEmail, IsNotEmpty, IsString, IsOptional } from "class-validator";

export class CreateSubAdminDto {
  @ApiProperty({
    description:
      "Sub admin email address. A secure password will be auto-generated and sent via email.",
    example: "subadmin@example.com",
  })
  @IsEmail({}, { message: "Please provide a valid email address" })
  @IsNotEmpty({ message: "Email is required" })
  @Transform(({ value }) => value.toLowerCase())
  email: string;

  @ApiProperty({
    description: "Sub admin first name",
    example: "John",
  })
  @IsString({ message: "First name must be a string" })
  @IsNotEmpty({ message: "First name is required" })
  first_name: string;

  @ApiProperty({
    description: "Sub admin last name",
    example: "Doe",
  })
  @IsString({ message: "Last name must be a string" })
  @IsNotEmpty({ message: "Last name is required" })
  last_name: string;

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
