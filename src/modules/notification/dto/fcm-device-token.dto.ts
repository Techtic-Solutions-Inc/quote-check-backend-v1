import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsString, IsNotEmpty, IsOptional } from "class-validator";

export class RegisterDeviceTokenDto {
  @ApiProperty({
    description: "FCM device token",
  })
  @IsString()
  @IsNotEmpty()
  device_token: string;

  @ApiPropertyOptional({
    description: "Device type (web, ios, android)",
  })
  @IsOptional()
  @IsString()
  device_type?: string;

  @ApiPropertyOptional({
    description: "Device name or browser",
  })
  @IsOptional()
  @IsString()
  device_name?: string;
}

export class RegisterDeviceTokenResponseDto {
  @ApiProperty()
  success: boolean;

  @ApiProperty()
  status_code: number;

  @ApiProperty()
  message: string;

  @ApiProperty()
  timestamp: Date;
}

export class DeviceTokenResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  device_token_preview: string;

  @ApiProperty()
  device_type?: string;

  @ApiProperty()
  device_name?: string;

  @ApiProperty()
  is_active: boolean;

  @ApiProperty()
  last_used_at?: Date;

  @ApiProperty()
  created_at: Date;
}

export class DeviceTokenListResponseDto {
  @ApiProperty()
  success: boolean;

  @ApiProperty()
  status_code: number;

  @ApiProperty()
  message: string;

  @ApiProperty({ type: [DeviceTokenResponseDto] })
  data: DeviceTokenResponseDto[];

  @ApiProperty()
  timestamp: Date;
}

