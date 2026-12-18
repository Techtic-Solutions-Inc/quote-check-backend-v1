import { ApiProperty } from "@nestjs/swagger";
import { UserProfileDto } from "./user-profile.dto";
import { GuestProfileDto } from "./guest-profile.dto";
import { VendorProfileDto } from "./vendor-profile.dto";
import { UserSubscriptionProfileDto } from "./subscription-profile.dto";

export class ProfileResponseDto {
  @ApiProperty({
    description: "User profile data (for regular users)",
    type: UserProfileDto,
    required: false,
  })
  user?: UserProfileDto;

  @ApiProperty({
    description: "Guest profile data (for guest users)",
    type: GuestProfileDto,
    required: false,
  })
  guest?: GuestProfileDto;

  @ApiProperty({
    description: "Vendor profile data (for vendor users)",
    type: VendorProfileDto,
    required: false,
  })
  vendor?: VendorProfileDto;

  @ApiProperty({
    description:
      "Subscription and plan details (for users and vendors with active subscriptions)",
    type: UserSubscriptionProfileDto,
    required: false,
  })
  subscription_details?: UserSubscriptionProfileDto;
}
