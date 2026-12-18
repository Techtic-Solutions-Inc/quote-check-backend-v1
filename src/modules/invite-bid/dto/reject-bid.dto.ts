import { IsString, IsNotEmpty } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class RejectBidDto {
  @ApiProperty({
    description: "ID of the vendor bid submission to reject",
    example: "507f1f77bcf86cd799439020",
  })
  @IsNotEmpty()
  @IsString()
  vendor_bid_submission_id: string;
}
