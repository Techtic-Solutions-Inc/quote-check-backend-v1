import { ApiProperty } from "@nestjs/swagger";
import { IsNotEmpty, IsString, MinLength, Matches } from "class-validator";

export class AdminResetPasswordDto {
  @ApiProperty({
    example: "reset-token-123",
    description: "Password reset token received via email",
  })
  @IsNotEmpty({ message: "Reset token is required" })
  @IsString()
  token: string;

  @ApiProperty({
    example: "NewSecurePass123!",
    description: "New password that meets security requirements",
  })
  @IsNotEmpty({ message: "New password is required" })
  @MinLength(8, { message: "Password must be at least 8 characters long" })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$/, {
    message:
      "Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character",
  })
  new_password: string;

  @ApiProperty({
    example: "NewSecurePass123!",
    description: "Confirmation of the new password",
  })
  @IsNotEmpty({ message: "Password confirmation is required" })
  confirm_password: string;
}

export class AdminResetPasswordResponseDto {
  @ApiProperty({
    example: "Password has been reset successfully",
    description: "Success message",
  })
  message: string;
}
