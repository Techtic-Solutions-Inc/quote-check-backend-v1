import { ApiProperty } from "@nestjs/swagger";

export class RestoreVendorDto {
  // Empty DTO - no additional data needed for restore
}

export class RestoreVendorResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "Vendor account restored successfully",
  })
  message: string;

  @ApiProperty({
    description: "Restored vendor data",
  })
  vendor: {
    id: string;
    email: string;
    first_name: string;
    last_name: string;
    status: string;
    restored_at: Date;
  };
}
