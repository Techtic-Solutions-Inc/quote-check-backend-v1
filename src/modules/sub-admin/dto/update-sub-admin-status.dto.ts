import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateIf,
} from "class-validator";
import { ApiProperty } from "@nestjs/swagger";
import { UserStatusEnum } from "../../../common/constants/user-status.constant";

export class UpdateSubAdminStatusDto {
  @ApiProperty({
    description: "New status for the sub admin",
    enum: UserStatusEnum,
    example: UserStatusEnum.ACTIVE,
  })
  @IsEnum(UserStatusEnum, { message: "Status must be a valid user status" })
  @IsNotEmpty({ message: "Status is required" })
  status: UserStatusEnum;

  @ApiProperty({
    description: "Reason for suspension (required when status is SUSPENDED)",
    required: false,
    example: "Violation of terms of service",
  })
  @ValidateIf((o) => o.status === UserStatusEnum.SUSPENDED)
  @IsString({ message: "Suspension reason must be a string" })
  @IsNotEmpty({
    message: "Suspension reason is required when status is SUSPENDED",
  })
  suspension_reason?: string;
}

export class UpdateSubAdminStatusResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "Sub admin status updated successfully",
  })
  message: string;

  @ApiProperty({
    description: "Updated sub admin data",
  })
  sub_admin: {
    id: string;
    email: string;
    first_name: string;
    last_name: string;
    status: UserStatusEnum;
    suspension_reason?: string;
    updated_at: Date;
  };
}
