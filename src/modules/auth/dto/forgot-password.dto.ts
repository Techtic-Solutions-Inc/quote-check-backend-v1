import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsEmail, IsNotEmpty } from "class-validator";

export class ForgotPasswordDto {
  @ApiProperty({
    description: "User's email address",
    example: "user@example.com",
  })
  @IsEmail({}, { message: "Please provide a valid email address" })
  @IsNotEmpty({ message: "Email is required" })
  @Transform(({ value }) => value.toLowerCase())
  email: string;
}

export class ForgotPasswordResponseDto {
  @ApiProperty({
    description: "Success message",
    example:
      "Password reset link has been sent to your email address. Please check your inbox.",
  })
  message: string;
}
