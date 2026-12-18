import { ApiProperty } from "@nestjs/swagger";

export class BulkDeleteResponseDto {
  @ApiProperty({ description: "Success message" })
  message: string;

  @ApiProperty({ description: "Number of customers successfully deleted" })
  deleted_count: number;

  @ApiProperty({ description: "Number of customers not found" })
  not_found_count: number;
}
