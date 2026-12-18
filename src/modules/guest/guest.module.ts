import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { JwtModule } from "@nestjs/jwt";
import { GuestController } from "./guest.controller";
import { GuestService } from "./guest.service";
import { Guest, GuestSchema } from "../../database/schemas/guest.schema";
import { User, UserSchema } from "../../database/schemas/user.schema";
import { JwtStrategy } from "../../common/strategies/jwt.strategy";
import { UtilsModule } from "@/common/utils/utils.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Guest.name, schema: GuestSchema },
      { name: User.name, schema: UserSchema },
    ]),
    UtilsModule,
  ],
  controllers: [GuestController],
  providers: [GuestService, JwtStrategy],
  exports: [GuestService],
})
export class GuestModule {}
