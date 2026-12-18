import { IsString, IsNotEmpty, IsOptional } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class GuestLoginDto {
  @ApiProperty({
    description: "Client IP address",
    example: "192.168.1.1",
  })
  @IsString({ message: "IP address must be a string" })
  @IsNotEmpty({ message: "IP address is required" })
  ip_address: string;

  @ApiProperty({
    description: "User agent string from the client browser",
    example: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
  })
  @IsString({ message: "User agent must be a string" })
  @IsNotEmpty({ message: "User agent is required" })
  user_agent: string;
}
