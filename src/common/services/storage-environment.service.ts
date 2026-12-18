import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export type StorageMode = "local" | "object-storage";

@Injectable()
export class StorageEnvironmentService {
  private readonly logger = new Logger(StorageEnvironmentService.name);

  readonly isProduction: boolean;
  readonly storageMode: StorageMode;

  constructor(private readonly configService: ConfigService) {
    this.isProduction = this.configService.get<string>("NODE_ENV") === "production";
    this.storageMode = this.isProduction ? "object-storage" : "local";
    this.logger.log(
      `Storage mode: ${this.storageMode} (NODE_ENV=${this.configService.get("NODE_ENV") ?? "undefined"})`,
    );
  }

  getBackendUrl(): string {
    return (
      this.configService.get<string>("BACKEND_URL") || "http://localhost:5000"
    );
  }

  assertObjectStorageEnabled(): void {
    if (!this.isProduction) {
      throw new BadRequestException(
        "Object storage uploads are only available in production. In development, use PUT /api/upload/quote-document.",
      );
    }
  }

  assertLocalStorageEnabled(): void {
    if (this.isProduction) {
      throw new BadRequestException(
        "Local disk uploads are only available in development. In production, use POST /api/upload/quote-document-url.",
      );
    }
  }

  isObjectStoragePublicUrl(fileUrl: string): boolean {
    return /digitaloceanspaces\.com|\.s3\.amazonaws\.com|\.s3\.[a-z0-9-]+\.amazonaws\.com/i.test(
      fileUrl,
    );
  }

  isLocalBackendUploadUrl(fileUrl: string): boolean {
    const backend = this.getBackendUrl().replace(/\/$/, "");
    const normalized = fileUrl.replace(/\/$/, "");
    return (
      normalized.startsWith(`${backend}/uploads/`) ||
      /\/uploads\/quote-documents\//i.test(fileUrl)
    );
  }
}
