import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { User, UserSchema } from "../../database/schemas/user.schema";
import {
  Subscription,
  SubscriptionSchema,
} from "../../database/schemas/subscription.schema";
import { Plan, PlanSchema } from "../../database/schemas/plan.schema";
import { CustomerService } from "./customer.service";
import { CustomerController } from "./customer.controller";
import { ResponseInterceptor } from "../../common/interceptors/response.interceptor";
import { ErrorResponseInterceptor } from "../../common/interceptors/error-response.interceptor";
import { EmailQueueModule } from "../../common/queues/email-queue.module";
import { NotificationModule } from "../notification/notification.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Subscription.name, schema: SubscriptionSchema },
      { name: Plan.name, schema: PlanSchema },
    ]),
    EmailQueueModule,
    NotificationModule,
  ],
  controllers: [CustomerController],
  providers: [CustomerService, ResponseInterceptor, ErrorResponseInterceptor],
  exports: [CustomerService],
})
export class CustomerModule {}
