import { IsString, IsNotEmpty, MinLength } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";
import { Match } from "@/common/decorators/match.decorator";

export class ChangePasswordDto {
  @ApiProperty({
    description: "Current password - must be your existing password",
    example: "CurrentPass123!",
  })
  @IsString({ message: "Current password must be a string" })
  @IsNotEmpty({ message: "Current password is required" })
  @MinLength(1, { message: "Current password cannot be empty" })
  current_password: string;

  @ApiProperty({
    description:
      "New password - must contain at least 8 characters, 1 uppercase, 1 lowercase, 1 number, and 1 special character",
    example: "NewSecurePass123!",
  })
  @IsString({ message: "New password must be a string" })
  @IsNotEmpty({ message: "New password is required" })
  @MinLength(8, { message: "New password must be at least 8 characters long" })
  new_password: string;

  @ApiProperty({
    description: "Confirm new password - must match the new password field",
    example: "NewSecurePass123!",
  })
  @IsString({ message: "Confirm new password must be a string" })
  @IsNotEmpty({ message: "Confirm new password is required" })
  @Match("new_password", {
    message: "Confirm new password must match new password",
  })
  confirm_new_password: string;
}

export class ChangePasswordResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "Password changed successfully",
  })
  message: string;

  @ApiProperty({
    description: "Success status",
    example: true,
  })
  success: boolean;
}
