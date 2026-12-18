import { ApiProperty } from "@nestjs/swagger";
import { IsNotEmpty, IsString, MinLength } from "class-validator";

export class ChangeSubAdminPasswordDto {
  @ApiProperty({
    description: "New password for the sub admin",
    example: "NewSecurePassword123!",
    minLength: 8,
  })
  @IsString({ message: "Password must be a string" })
  @IsNotEmpty({ message: "Password is required" })
  @MinLength(8, { message: "Password must be at least 8 characters long" })
  new_password: string;
}
