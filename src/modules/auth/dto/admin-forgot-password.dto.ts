import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsEmail, IsNotEmpty } from "class-validator";

export class AdminForgotPasswordDto {
  @ApiProperty({
    example: "admin@example.com",
    description: "Admin email address",
  })
  @IsEmail({}, { message: "Please enter a valid email address" })
  @IsNotEmpty({ message: "Email is required" })
  @Transform(({ value }) => value.toLowerCase())
  email: string;
}

export class AdminForgotPasswordResponseDto {
  @ApiProperty({
    example: "Password reset link has been sent to your email address",
    description: "Success message",
  })
  message: string;
}
