import { Module } from "@nestjs/common";
import { UploadService } from "./upload.service";
import { UploadController } from "./upload.controller";
import { StorageEnvironmentService } from "../../common/services/storage-environment.service";

@Module({
  controllers: [UploadController],
  providers: [StorageEnvironmentService, UploadService],
  exports: [StorageEnvironmentService, UploadService],
})
export class UploadModule {}
