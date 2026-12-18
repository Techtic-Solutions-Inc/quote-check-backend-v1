import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { ConfigModule } from "@nestjs/config";
import { NotificationController } from "./notification.controller";
import { NotificationService } from "./notification.service";
import {
  Notification,
  NotificationSchema,
} from "../../database/schemas/notification.schema";
import {
  FcmDeviceToken,
  FcmDeviceTokenSchema,
} from "../../database/schemas/fcm-device-token.schema";
import { User, UserSchema } from "../../database/schemas/user.schema";
import { Vendor, VendorSchema } from "../../database/schemas/vendor.schema";
import { FcmService } from "../../common/services/fcm.service";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Notification.name, schema: NotificationSchema },
      { name: FcmDeviceToken.name, schema: FcmDeviceTokenSchema },
      { name: User.name, schema: UserSchema },
      { name: Vendor.name, schema: VendorSchema },
    ]),
    ConfigModule,
  ],
  controllers: [NotificationController],
  providers: [NotificationService, FcmService],
  exports: [NotificationService, FcmService],
})
export class NotificationModule {}
