import {
  Controller,
  Post,
  Get,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
  Request,
  Param,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from "@nestjs/swagger";
import { GuestService } from "./guest.service";
import { GuestLoginDto } from "./dto/guest-login.dto";
import { GuestToUserDto } from "./dto/guest-to-user.dto";

import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RoleEnum } from "../../common/constants/roles.constant";
import { Roles } from "@/common/decorators/roles.decorator";
import { RolesGuard } from "@/common/guards/roles.guard";
import { User } from "@/common/decorators/user.decorator";
import { JWTUserPayload } from "@/common/types/jwt.types";

@ApiTags("Guest")
@Controller("guest")
export class GuestController {
  constructor(private readonly guestService: GuestService) {}

  @Post("login")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Create or update guest session" })
  @ApiResponse({
    status: 200,
    description: "Guest session created successfully",
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - validation errors",
  })
  async createGuestSession(@Body() guestLoginDto: GuestLoginDto): Promise<any> {
    return this.guestService.createGuestSession(guestLoginDto);
  }

  @Post("convert-to-user")
  @HttpCode(HttpStatus.CREATED)
  @Roles(RoleEnum.GUEST)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiOperation({ summary: "Convert guest to user account" })
  @ApiResponse({
    status: 201,
    description: "Guest converted to user account successfully",
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - validation errors",
  })
  @ApiResponse({
    status: 404,
    description: "Guest not found",
  })
  @ApiResponse({
    status: 409,
    description: "Email already registered",
  })
  async convertGuestToUser(
    @User() user: JWTUserPayload,
    @Body() guestToUserDto: GuestToUserDto
  ): Promise<any> {
    return this.guestService.convertGuestToUser(user._id, guestToUserDto);
  }
}
