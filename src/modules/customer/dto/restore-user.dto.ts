import { ApiProperty } from "@nestjs/swagger";

export class RestoreUserDto {
  // Empty DTO - no additional data needed for restore
}

export class RestoreUserResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "User account restored successfully",
  })
  message: string;

  @ApiProperty({
    description: "Restored user data",
  })
  user: {
    id: string;
    email: string;
    first_name: string;
    last_name: string;
    status: string;
    restored_at: Date;
  };
}
