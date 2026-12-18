import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from "class-validator";
import {
  ADMIN_EMAIL_LIMITS,
  AdminEmailAudienceEnum,
  AdminEmailRecipientFilterEnum,
} from "../../../common/constants/admin-email.constant";

/**
 * Multipart forms send arrays as a JSON string, a comma-separated string, or
 * repeated fields; accept all three.
 */
const toStringArray = ({ value }: { value: unknown }): unknown => {
  if (value === undefined || value === null || value === "") return undefined;
  if (Array.isArray(value)) return value.map((v) => String(v).trim());
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed)
          ? parsed.map((v) => String(v).trim())
          : value;
      } catch {
        return value;
      }
    }
    return trimmed
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return value;
};

export class AdminEmailAudienceDto {
  @ApiProperty({ enum: AdminEmailAudienceEnum })
  @IsEnum(AdminEmailAudienceEnum)
  audience: AdminEmailAudienceEnum;

  @ApiPropertyOptional({
    type: [String],
    description: "Vendor IDs. Required when audience is SELECTED_VENDORS.",
  })
  @ValidateIf((o) => o.audience === AdminEmailAudienceEnum.SELECTED_VENDORS)
  @Transform(toStringArray)
  @IsArray()
  @ArrayMaxSize(ADMIN_EMAIL_LIMITS.DEFAULT_MAX_RECIPIENTS)
  @IsMongoId({ each: true })
  vendor_ids?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: "Email addresses. Required when audience is CUSTOM_EMAILS.",
  })
  @ValidateIf((o) => o.audience === AdminEmailAudienceEnum.CUSTOM_EMAILS)
  @Transform((params) => {
    const list = toStringArray(params);
    return Array.isArray(list)
      ? list.map((e) => String(e).trim().toLowerCase()).filter(Boolean)
      : list;
  })
  @IsArray()
  @ArrayMinSize(1, { message: "Enter at least one email address" })
  @ArrayMaxSize(ADMIN_EMAIL_LIMITS.MAX_CUSTOM_RECIPIENTS, {
    message: `At most ${ADMIN_EMAIL_LIMITS.MAX_CUSTOM_RECIPIENTS} custom email addresses`,
  })
  @IsEmail({}, { each: true, message: "Each custom recipient must be a valid email address" })
  custom_emails?: string[];
}

/** One page of the recipients an audience resolves to, before sending. */
export class AdminEmailAudienceListDto extends AdminEmailAudienceDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({ description: "Search by email, name or business name." })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;
}

export class CreateAdminEmailCampaignDto extends AdminEmailAudienceDto {
  @ApiProperty({ maxLength: ADMIN_EMAIL_LIMITS.SUBJECT_MAX_LENGTH })
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: "Subject is required" })
  @MaxLength(ADMIN_EMAIL_LIMITS.SUBJECT_MAX_LENGTH)
  // No line breaks: they would break the email header.
  @Matches(/^[^\r\n]*$/, { message: "Subject must be a single line" })
  subject: string;

  @ApiProperty({ description: "Email body as HTML from the rich-text editor" })
  @IsString()
  @IsNotEmpty({ message: "Email content is required" })
  @MaxLength(ADMIN_EMAIL_LIMITS.HTML_MAX_LENGTH)
  html_body: string;
}

export class ListAdminEmailCampaignsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: "Campaigns: search by subject. Recipients: by email, name or business.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;
}

export class ListAdminEmailRecipientsQueryDto extends ListAdminEmailCampaignsQueryDto {
  @ApiPropertyOptional({ enum: AdminEmailRecipientFilterEnum })
  @IsOptional()
  @IsEnum(AdminEmailRecipientFilterEnum)
  status?: AdminEmailRecipientFilterEnum;
}
