import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { WebsiteConfigController } from "./website-config.controller";
import { WebsiteConfigService } from "./website-config.service";
import {
  WebsiteConfig,
  WebsiteConfigSchema,
} from "../../database/schemas/website-config.schema";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WebsiteConfig.name, schema: WebsiteConfigSchema },
    ]),
  ],
  controllers: [WebsiteConfigController],
  providers: [WebsiteConfigService],
  exports: [WebsiteConfigService],
})
export class WebsiteConfigModule {}
