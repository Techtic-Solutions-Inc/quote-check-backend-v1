import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  HttpStatus,
  UseGuards,
  HttpCode,
  NotFoundException,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
} from "@nestjs/swagger";
import { NotificationService } from "./notification.service";
import {
  CreateNotificationDto,
  NotificationQueryDto,
  NotificationListResponseDto,
  UnreadCountResponseDto,
  MarkAsReadResponseDto,
} from "./dto/notification.dto";
import {
  RegisterDeviceTokenDto,
  RegisterDeviceTokenResponseDto,
  DeviceTokenListResponseDto,
} from "./dto/fcm-device-token.dto";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { RoleEnum } from "../../common/constants/roles.constant";
import { User } from "../../common/decorators/user.decorator";
import { JWTUserPayload } from "../../common/types/jwt.types";

@ApiTags("Notifications")
@Controller("api/notifications")
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN, RoleEnum.VENDOR, RoleEnum.USER) // ← ADMIN, SUB_ADMIN, VENDOR, or USER
  @ApiOperation({
    summary: "Get notifications",
    description:
      "Retrieve notifications with optional filters, pagination, and sorting. " +
      "Vendors and users automatically receive only their own notifications (filtered by recipient_id). " +
      "Admins and sub-admins see all admin notifications (where recipient_id is null). " +
      "The notification_type filter is optional - if not provided, all notification types are returned.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Notifications retrieved successfully",
    type: NotificationListResponseDto,
  })
  async getNotifications(
    @Query() query: NotificationQueryDto,
    @User() user: JWTUserPayload
  ): Promise<NotificationListResponseDto> {
    // Pass user info to service - service will handle filtering based on role
    const result = await this.notificationService.getNotifications(
      query,
      user._id,
      user.role
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Notifications retrieved successfully",
      data: result.notifications,
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        total_pages: result.total_pages,
      },
      timestamp: new Date(),
    };
  }

  @Get("unread-count")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN, RoleEnum.VENDOR, RoleEnum.USER) // ← ADMIN, SUB_ADMIN, VENDOR, or USER
  @ApiOperation({
    summary: "Get unread notification count",
    description:
      "Retrieve the count of unread notifications. Admins and sub-admins see admin notifications count, vendors/users see their own unread count.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Unread count retrieved successfully",
    type: UnreadCountResponseDto,
  })
  async getUnreadCount(
    @User() user: JWTUserPayload
  ): Promise<UnreadCountResponseDto> {
    // Pass user info to service - service will handle filtering based on role
    const count = await this.notificationService.getUnreadCount(
      user._id,
      user.role
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Unread count retrieved successfully",
      unread_count: count,
      timestamp: new Date(),
    };
  }

  @Patch(":id/read")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN, RoleEnum.VENDOR, RoleEnum.USER) // ← ADMIN, SUB_ADMIN, VENDOR, or USER
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Mark notification as read",
    description:
      "Mark a specific notification as read. Users can only mark their own notifications as read.",
  })
  @ApiParam({
    name: "id",
    description: "Notification ID",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Notification marked as read successfully",
    type: MarkAsReadResponseDto,
  })
  async markAsRead(
    @Param("id") id: string,
    @User() user: JWTUserPayload
  ): Promise<MarkAsReadResponseDto> {
    // Verify that the notification belongs to the user (for vendors/users)
    if (user.role === RoleEnum.VENDOR || user.role === RoleEnum.USER) {
      const notification =
        await this.notificationService.getNotificationById(id);
      if (!notification || notification.recipient_id?.toString() !== user._id) {
        throw new NotFoundException(
          "Notification not found or you don't have permission to access it"
        );
      }
    }

    const notification = await this.notificationService.markAsRead(
      id,
      user._id
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Notification marked as read successfully",
      data: notification,
      timestamp: new Date(),
    };
  }

  @Patch(":id/unread")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN, RoleEnum.VENDOR, RoleEnum.USER) // ← ADMIN, SUB_ADMIN, VENDOR, or USER
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Mark notification as unread",
    description:
      "Mark a specific notification as unread. Users can only mark their own notifications as unread.",
  })
  @ApiParam({
    name: "id",
    description: "Notification ID",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Notification marked as unread successfully",
    type: MarkAsReadResponseDto,
  })
  async markAsUnread(
    @Param("id") id: string,
    @User() user: JWTUserPayload
  ): Promise<MarkAsReadResponseDto> {
    // Verify that the notification belongs to the user (for vendors/users)
    if (user.role === RoleEnum.VENDOR || user.role === RoleEnum.USER) {
      const notification =
        await this.notificationService.getNotificationById(id);
      if (!notification || notification.recipient_id?.toString() !== user._id) {
        throw new NotFoundException(
          "Notification not found or you don't have permission to access it"
        );
      }
    }

    const notification = await this.notificationService.markAsUnread(id);

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Notification marked as unread successfully",
      data: notification,
      timestamp: new Date(),
    };
  }

  @Patch("mark-all-read")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN, RoleEnum.VENDOR, RoleEnum.USER) // ← ADMIN, SUB_ADMIN, VENDOR, or USER
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Mark all notifications as read",
    description:
      "Mark all unread notifications as read. Admins and sub-admins mark all admin notifications, vendors/users mark only their own notifications.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "All notifications marked as read successfully",
    type: MarkAsReadResponseDto,
  })
  async markAllAsRead(
    @User() user: JWTUserPayload
  ): Promise<MarkAsReadResponseDto> {
    const count = await this.notificationService.markAllAsRead(
      user._id,
      user.role
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: `${count} notification(s) marked as read successfully`,
      timestamp: new Date(),
    };
  }

  @Delete(":id")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN) // ← ADMIN or SUB_ADMIN
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Delete notification",
    description:
      "Soft delete a specific notification. Accessible by ADMIN and SUB_ADMIN.",
  })
  @ApiParam({
    name: "id",
    description: "Notification ID",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Notification deleted successfully",
    type: MarkAsReadResponseDto,
  })
  async deleteNotification(
    @Param("id") id: string
  ): Promise<MarkAsReadResponseDto> {
    await this.notificationService.deleteNotification(id);

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Notification deleted successfully",
      timestamp: new Date(),
    };
  }

  @Post("fcm/register")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN) // ← ADMIN or SUB_ADMIN
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Register FCM device token",
    description:
      "Register a device token to receive push notifications. Accessible by ADMIN and SUB_ADMIN.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Device token registered successfully",
    type: RegisterDeviceTokenResponseDto,
  })
  async registerFcmToken(
    @Body() dto: RegisterDeviceTokenDto,
    @User() user: JWTUserPayload
  ): Promise<RegisterDeviceTokenResponseDto> {
    await this.notificationService.registerDeviceToken(
      user._id,
      dto.device_token,
      dto.device_type,
      dto.device_name
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message:
        "Device token registered successfully. You will now receive push notifications.",
      timestamp: new Date(),
    };
  }

  @Post("fcm/unregister")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN) // ← ADMIN or SUB_ADMIN
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Unregister FCM device token",
    description:
      "Unregister a device token to stop receiving push notifications. Accessible by ADMIN and SUB_ADMIN.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Device token unregistered successfully",
    type: RegisterDeviceTokenResponseDto,
  })
  async unregisterFcmToken(
    @Body() dto: RegisterDeviceTokenDto,
    @User() user: JWTUserPayload
  ): Promise<RegisterDeviceTokenResponseDto> {
    await this.notificationService.unregisterDeviceToken(
      user._id,
      dto.device_token
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Device token unregistered successfully.",
      timestamp: new Date(),
    };
  }

  @Get("fcm/devices")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN) // ← ADMIN or SUB_ADMIN
  @ApiOperation({
    summary: "Get registered devices",
    description:
      "Get all FCM device tokens registered for the current ADMIN or SUB_ADMIN user.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Device tokens retrieved successfully",
    type: DeviceTokenListResponseDto,
  })
  async getMyDeviceTokens(
    @User() user: JWTUserPayload
  ): Promise<DeviceTokenListResponseDto> {
    const devices = await this.notificationService.getUserDeviceTokens(
      user._id
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Device tokens retrieved successfully",
      data: devices,
      timestamp: new Date(),
    };
  }

  @Post()
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN) // ← ADMIN or SUB_ADMIN
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: "Create notification (Testing)",
    description:
      "Manually create a notification for testing. Accessible by ADMIN and SUB_ADMIN.",
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "Notification created successfully",
  })
  async createNotification(
    @Body() dto: CreateNotificationDto
  ): Promise<MarkAsReadResponseDto> {
    await this.notificationService.createNotification(dto);

    return {
      success: true,
      status_code: HttpStatus.CREATED,
      message: "Notification created successfully",
      timestamp: new Date(),
    };
  }
}
