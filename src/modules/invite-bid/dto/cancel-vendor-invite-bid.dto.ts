import { IsString, IsNotEmpty } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class CancelVendorInviteBidDto {
  @ApiProperty({
    description: "ID of the invite bid to cancel",
    example: "507f1f77bcf86cd799439015",
  })
  @IsNotEmpty()
  @IsString()
  invite_bid_id: string;
}
