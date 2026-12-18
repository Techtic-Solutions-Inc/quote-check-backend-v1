import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { CmsPage, CmsPageSchema } from "../../database/schemas/cms-page.schema";
import { CmsController } from "./cms.controller";
import { CmsService } from "./cms.service";

@Module({
  imports: [
    MongooseModule.forFeature([{ name: CmsPage.name, schema: CmsPageSchema }]),
  ],
  controllers: [CmsController],
  providers: [CmsService],
  exports: [CmsService],
})
export class CmsModule {}
