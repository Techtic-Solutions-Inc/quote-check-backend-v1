import { ApiProperty } from "@nestjs/swagger";
import { IsBoolean, IsNotEmpty, IsString } from "class-validator";

export class NotificationPreferencesDto {
  @ApiProperty({
    description:
      "Master toggle for all email notifications (when false, no emails are sent)",
    example: true,
  })
  @IsBoolean({ message: "Send email enabled must be a boolean" })
  @IsNotEmpty({ message: "Send email enabled is required" })
  send_email_enabled: boolean;

  @ApiProperty({
    description:
      "Enable notifications for customer registrations (only works when send_email_enabled is true)",
    example: true,
  })
  @IsBoolean({ message: "Customer registration preference must be a boolean" })
  @IsNotEmpty({ message: "Customer registration preference is required" })
  customer_registration: boolean;

  @ApiProperty({
    description:
      "Enable notifications for vendor registrations (only works when send_email_enabled is true)",
    example: true,
  })
  @IsBoolean({ message: "Vendor registration preference must be a boolean" })
  @IsNotEmpty({ message: "Vendor registration preference is required" })
  vendor_registration: boolean;

  @ApiProperty({
    description:
      "Enable notifications for successful payments (only works when send_email_enabled is true)",
    example: true,
  })
  @IsBoolean({ message: "Successful payment preference must be a boolean" })
  @IsNotEmpty({ message: "Successful payment preference is required" })
  successful_payment: boolean;

  @ApiProperty({
    description:
      "Enable notifications for payment failures (only works when send_email_enabled is true)",
    example: true,
  })
  @IsBoolean({ message: "Payment failure preference must be a boolean" })
  @IsNotEmpty({ message: "Payment failure preference is required" })
  payment_failure: boolean;

  @ApiProperty({
    description:
      "Enable notifications for high volume quote uploads - unusual upload activity (only works when send_email_enabled is true)",
    example: true,
  })
  @IsBoolean({
    message: "High volume quote upload preference must be a boolean",
  })
  @IsNotEmpty({ message: "High volume quote upload preference is required" })
  high_volume_quote_upload: boolean;

  @ApiProperty({
    description:
      "Enable notifications for AI analysis failures - AI processing failed (only works when send_email_enabled is true)",
    example: true,
  })
  @IsBoolean({ message: "AI analysis failure preference must be a boolean" })
  @IsNotEmpty({ message: "AI analysis failure preference is required" })
  ai_analysis_failure: boolean;
}

export class UpdateAdminNotificationPreferencesDto {
  @ApiProperty({
    description: "Admin ID",
    example: "64a1b2c3d4e5f6789012345",
  })
  @IsString({ message: "Admin ID must be a string" })
  @IsNotEmpty({ message: "Admin ID is required" })
  admin_id: string;

  @ApiProperty({
    description: "Notification preferences",
    type: NotificationPreferencesDto,
  })
  @IsNotEmpty({ message: "Notification preferences are required" })
  notification_preferences: NotificationPreferencesDto;
}

export class AdminNotificationPreferencesResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "Admin notification preferences updated successfully",
  })
  message: string;

  @ApiProperty({
    description: "Admin ID",
    example: "64a1b2c3d4e5f6789012345",
  })
  admin_id: string;

  @ApiProperty({
    description: "Updated notification preferences",
    type: NotificationPreferencesDto,
  })
  notification_preferences: NotificationPreferencesDto;
}
