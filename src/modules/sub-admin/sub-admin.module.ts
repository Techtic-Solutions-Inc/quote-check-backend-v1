import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { SubAdminController } from "./sub-admin.controller";
import { SubAdminService } from "./sub-admin.service";
import { User, UserSchema } from "../../database/schemas/user.schema";
import { VerificationTokenUtil } from "../../common/utils/verification-token.util";
import { EmailQueueModule } from "../../common/queues/email-queue.module";

@Module({
  imports: [
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
    EmailQueueModule,
  ],
  controllers: [SubAdminController],
  providers: [SubAdminService, VerificationTokenUtil],
  exports: [SubAdminService],
})
export class SubAdminModule {}
