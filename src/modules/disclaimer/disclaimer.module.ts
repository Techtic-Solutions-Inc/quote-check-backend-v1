import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import {
  Disclaimer,
  DisclaimerSchema,
} from "../../database/schemas/disclaimer.schema";
import { DisclaimerController } from "./disclaimer.controller";
import { DisclaimerService } from "./disclaimer.service";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Disclaimer.name, schema: DisclaimerSchema },
    ]),
  ],
  controllers: [DisclaimerController],
  providers: [DisclaimerService],
  exports: [DisclaimerService],
})
export class DisclaimerModule {}
