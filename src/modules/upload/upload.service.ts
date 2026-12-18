import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios from "axios";
import { randomUUID } from "crypto";
import { existsSync, readFileSync, promises as fsPromises } from "fs";
import { dirname, join, posix } from "path";
import { UploadFolders } from "src/common/types/upload-folders.type";
import { Readable } from "stream";
import { DocumentTypeEnum } from "../../common/constants/document-types.constant";
import {
  QUOTE_DOCUMENT_LOCAL_PREFIX,
  QUOTE_DOCUMENT_OBJECT_PREFIX,
} from "../../common/constants/quote-document-storage.constant";
import { StorageEnvironmentService } from "../../common/services/storage-environment.service";

/** Development-only private files; not under the statically served /uploads. */
const PRIVATE_LOCAL_STORAGE_DIR = join(process.cwd(), "private-uploads");

export interface QuoteDocumentStorageRefs {
  file_url: string;
  file_path: string;
  file_key: string;
  storage_mode: "local" | "object-storage";
}

@Injectable()
export class UploadService {
  private readonly logger = new Logger(UploadService.name);

  private s3Client?: S3Client;
  private storageProvider?: "s3" | "digitalocean";
  private bucket?: string;
  private fileUrlBase?: string;

  readonly isProduction: boolean;
  readonly storageMode: "local" | "object-storage";

  private readonly VENDOR_DOCUMENT_ALLOWED_MIME_TYPES = [
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/gif",
  ];

  private readonly QUOTE_DOCUMENT_ALLOWED_MIME_TYPES = [
    "application/pdf",
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/gif",
  ];

  constructor(
    private readonly configService: ConfigService,
    private readonly storageEnvironment: StorageEnvironmentService,
  ) {
    this.isProduction = this.storageEnvironment.isProduction;
    this.storageMode = this.storageEnvironment.storageMode;

    if (this.isProduction) {
      this.initializeObjectStorage();
    }
  }

  private initializeObjectStorage(): void {
    const storageProvider =
      (this.configService.get("STORAGE_PROVIDER") as "s3" | "digitalocean") ||
      "digitalocean";

    if (storageProvider === "digitalocean") {
      const doRegion = this.configService.get("DO_SPACES_REGION") || "nyc3";
      const doEndpoint =
        this.configService.get("DO_SPACES_ENDPOINT") ||
        `https://${doRegion}.digitaloceanspaces.com`;

      this.s3Client = new S3Client({
        region: doRegion,
        endpoint: doEndpoint,
        credentials: {
          accessKeyId: this.configService.get("DO_SPACES_ACCESS_KEY_ID")!,
          secretAccessKey: this.configService.get(
            "DO_SPACES_SECRET_ACCESS_KEY",
          )!,
        },
        forcePathStyle: false,
      });

      this.bucket = this.configService.get("DO_SPACES_BUCKET")!;
      this.fileUrlBase = `${doEndpoint}/${this.bucket}`;
      this.storageProvider = "digitalocean";
    } else {
      this.s3Client = new S3Client({
        region: this.configService.get("AWS_REGION"),
        credentials: {
          accessKeyId: this.configService.get("AWS_ACCESS_KEY_ID")!,
          secretAccessKey: this.configService.get("AWS_SECRET_ACCESS_KEY")!,
        },
      });

      this.bucket = this.configService.get("AWS_S3_BUCKET")!;
      this.fileUrlBase = `https://${this.bucket}.s3.amazonaws.com`;
      this.storageProvider = "s3";
    }

    if (!this.s3Client || !this.bucket) {
      throw new Error(
        "Production storage is misconfigured. Set STORAGE_PROVIDER and S3 or DigitalOcean Spaces credentials.",
      );
    }
  }

  assertLocalQuoteUploadEnabled(): void {
    this.storageEnvironment.assertLocalStorageEnabled();
  }

  buildDevelopmentQuoteUploadIntent(
    fileName: string,
    maxSize: number,
    description?: string,
  ) {
    this.storageEnvironment.assertLocalStorageEnabled();

    const backendUrl = this.storageEnvironment.getBackendUrl();
    return {
      storage_mode: "local" as const,
      environment: "development" as const,
      upload_url: `${backendUrl}/api/upload/quote-document`,
      method: "PUT" as const,
      maxSize,
      expiresIn: 300,
      description,
      message:
        "PUT the file to upload_url, then save the quote using file_url and file_path from the upload response.",
    };
  }

  buildLocalQuoteDocumentRefs(storedFileName: string): QuoteDocumentStorageRefs {
    this.storageEnvironment.assertLocalStorageEnabled();

    const file_path = `${QUOTE_DOCUMENT_LOCAL_PREFIX}/${storedFileName}`;
    const file_url = `${this.storageEnvironment.getBackendUrl()}/${file_path}`;

    return {
      file_url,
      file_path,
      file_key: file_path,
      storage_mode: "local",
    };
  }

  validateQuoteDocumentStorageRefs(fileUrl: string, filePath: string): void {
    if (this.isProduction) {
      if (
        filePath.startsWith(`${QUOTE_DOCUMENT_LOCAL_PREFIX}/`) ||
        (filePath.startsWith("uploads/") &&
          !filePath.startsWith(`${QUOTE_DOCUMENT_OBJECT_PREFIX}/`))
      ) {
        throw new BadRequestException(
          `Invalid file_path for production: must start with "${QUOTE_DOCUMENT_OBJECT_PREFIX}/".`,
        );
      }
      if (!filePath.startsWith(`${QUOTE_DOCUMENT_OBJECT_PREFIX}/`)) {
        throw new BadRequestException(
          `Invalid file_path for production: must start with "${QUOTE_DOCUMENT_OBJECT_PREFIX}/".`,
        );
      }
      if (
        !this.storageEnvironment.isObjectStoragePublicUrl(fileUrl) &&
        !this.storageEnvironment.isLocalBackendUploadUrl(fileUrl)
      ) {
        throw new BadRequestException(
          "Invalid file_url for production: use the Spaces/S3 URL from quote-document-url, or a matching /uploads/quote-documents/ URL.",
        );
      }
      return;
    }

    if (this.storageEnvironment.isObjectStoragePublicUrl(fileUrl)) {
      throw new BadRequestException(
        "Invalid file_url for development: use the local upload endpoint, not object storage URLs.",
      );
    }
    if (filePath.startsWith(`${QUOTE_DOCUMENT_OBJECT_PREFIX}/`)) {
      throw new BadRequestException(
        `Invalid file_path for development: must start with "${QUOTE_DOCUMENT_LOCAL_PREFIX}/".`,
      );
    }
    if (!filePath.startsWith(`${QUOTE_DOCUMENT_LOCAL_PREFIX}/`)) {
      throw new BadRequestException(
        `Invalid file_path for development: must start with "${QUOTE_DOCUMENT_LOCAL_PREFIX}/".`,
      );
    }
    if (!this.storageEnvironment.isLocalBackendUploadUrl(fileUrl)) {
      throw new BadRequestException(
        `Invalid file_url for development: must be under ${this.storageEnvironment.getBackendUrl()}/uploads/quote-documents/.`,
      );
    }
  }

  async generateS3UploadUrl(
    folder: UploadFolders,
    fileName: string,
    mimeType: string,
    documentType?: DocumentTypeEnum,
  ) {
    this.storageEnvironment.assertObjectStorageEnabled();

    try {
      if (folder === "vendor-business-documents") {
        if (!this.VENDOR_DOCUMENT_ALLOWED_MIME_TYPES.includes(mimeType)) {
          throw new BadRequestException(
            `Invalid vendor document file type. Allowed types: ${this.VENDOR_DOCUMENT_ALLOWED_MIME_TYPES.join(", ")}`,
          );
        }
        if (
          !documentType ||
          !Object.values(DocumentTypeEnum).includes(documentType)
        ) {
          throw new BadRequestException(
            `Invalid document type. Allowed types: ${Object.values(DocumentTypeEnum).join(", ")}`,
          );
        }
      }

      if (folder === "quote-documents") {
        if (!this.QUOTE_DOCUMENT_ALLOWED_MIME_TYPES.includes(mimeType)) {
          throw new BadRequestException(
            `Invalid quote document file type. Allowed types: ${this.QUOTE_DOCUMENT_ALLOWED_MIME_TYPES.join(", ")}`,
          );
        }
      }

      if (!this.s3Client) {
        throw new BadRequestException(
          "Object storage client is not available. Check production storage configuration.",
        );
      }

      const sanitizedFileName = this.sanitizeFileName(fileName);
      const timestamp = Date.now();
      let key = `${folder}/${timestamp}-${randomUUID()}-${sanitizedFileName}`;

      if (folder === "vendor-business-documents" && documentType) {
        key = `${folder}/${documentType}/${timestamp}-${randomUUID()}-${sanitizedFileName}`;
      }

      if (folder === "quote-documents") {
        key = `${QUOTE_DOCUMENT_OBJECT_PREFIX}/${timestamp}-${randomUUID()}-${sanitizedFileName}`;
      }

      const command = new PutObjectCommand({
        Bucket: this.bucket!,
        Key: key,
        ContentType: mimeType,
        ACL: "public-read",
      });

      const expiresIn = 60 * 5;
      const url = await getSignedUrl(this.s3Client, command, { expiresIn });
      const publicFileUrl = this.buildObjectStoragePublicUrl(key);

      return {
        storage_mode: "object-storage" as const,
        environment: "production" as const,
        upload_url: url,
        fileUrl: publicFileUrl,
        file_url: publicFileUrl,
        file_key: key,
        file_path: key,
        expiresIn,
        maxSize: Number.MAX_SAFE_INTEGER,
      };
    } catch (error) {
      console.error("Error generating object storage upload URL:", error);

      if (error instanceof BadRequestException) {
        throw error;
      }

      const providerName =
        this.storageProvider === "digitalocean"
          ? "DigitalOcean Spaces"
          : "AWS S3";

      if (
        error.name === "InvalidAccessKeyId" ||
        error.name === "UnauthorizedOperation"
      ) {
        throw new BadRequestException(
          `${providerName} credentials are invalid or insufficient.`,
        );
      }

      if (error.name === "NoSuchBucket") {
        throw new BadRequestException(`${providerName} bucket not found.`);
      }

      throw new BadRequestException(
        `Failed to generate upload URL: ${error.message || "Unknown error"}`,
      );
    }
  }

  async processFileBuffer(
    stream: Readable,
    filePath: string,
    maxSize: number = 100 * 1024 * 1024,
  ): Promise<{ buffer: Buffer; size: number }> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let totalSize = 0;

      stream.on("data", (chunk: Buffer) => {
        totalSize += chunk.length;
        if (totalSize > maxSize) {
          reject(
            new BadRequestException(
              `File size exceeds maximum limit of ${maxSize / (1024 * 1024)}MB`,
            ),
          );
          return;
        }
        chunks.push(chunk);
      });

      stream.on("end", () => {
        if (totalSize === 0) {
          reject(new BadRequestException("Empty file received"));
          return;
        }
        resolve({ buffer: Buffer.concat(chunks), size: totalSize });
      });

      stream.on("error", (error) => {
        reject(new BadRequestException(`File upload failed: ${error.message}`));
      });
    });
  }

  validateContentType(contentType: string, allowedTypes: string[]): boolean {
    if (!contentType) return false;
    return allowedTypes.includes(contentType);
  }

  private sanitizeFileName(fileName: string): string {
    return fileName
      .replace(/[^a-zA-Z0-9.-]/g, "_")
      .replace(/_{2,}/g, "_")
      .toLowerCase();
  }

  /**
   * Parse uploads/quote-documents/{file} from a URL (development local storage).
   */
  extractLocalQuoteDocumentPathFromUrl(fileUrl: string): string | null {
    try {
      const { pathname } = new URL(fileUrl);
      const localMarker = `/${QUOTE_DOCUMENT_LOCAL_PREFIX}/`;
      const localIdx = pathname.indexOf(localMarker);
      if (localIdx >= 0) {
        return pathname.slice(localIdx + 1);
      }
    } catch {
      // ignore
    }
    return null;
  }

  /**
   * Derive file_path from file_url when the client omits it (common for older frontends).
   */
  deriveQuoteDocumentFilePath(fileUrl: string): string {
    const localFromUrl = this.extractLocalQuoteDocumentPathFromUrl(fileUrl);
    if (localFromUrl) {
      if (this.isProduction) {
        const storedName = localFromUrl.split("/").pop();
        if (storedName) {
          return `${QUOTE_DOCUMENT_OBJECT_PREFIX}/${storedName}`;
        }
      }
      return localFromUrl;
    }

    const objectKeyFromUrl = this.extractQuoteDocumentObjectKey(fileUrl);
    if (objectKeyFromUrl) {
      return objectKeyFromUrl;
    }

    throw new BadRequestException(
      "Could not derive file_path from file_url. Include file_path from the upload response.",
    );
  }

  /**
   * Normalize file_path for the active environment (dev vs production).
   */
  normalizeQuoteDocumentFilePath(fileUrl: string, filePath?: string): string {
    let path =
      filePath?.trim() || this.deriveQuoteDocumentFilePath(fileUrl);

    if (!this.isProduction) {
      if (path.startsWith(`${QUOTE_DOCUMENT_OBJECT_PREFIX}/`)) {
        const storedName = path.split("/").pop();
        if (storedName) {
          path = `${QUOTE_DOCUMENT_LOCAL_PREFIX}/${storedName}`;
        }
      }
      return path;
    }

    if (path.startsWith(`${QUOTE_DOCUMENT_LOCAL_PREFIX}/`)) {
      const storedName = path.split("/").pop();
      if (storedName) {
        path = `${QUOTE_DOCUMENT_OBJECT_PREFIX}/${storedName}`;
      }
    }
    return path;
  }

  extractQuoteDocumentObjectKey(
    fileUrl: string,
    filePath?: string,
  ): string | null {
    const normalizedPath = filePath?.replace(/^uploads\//, "").trim();
    if (normalizedPath?.startsWith(`${QUOTE_DOCUMENT_OBJECT_PREFIX}/`)) {
      return normalizedPath;
    }

    try {
      const { pathname } = new URL(fileUrl);
      // Do not treat /uploads/quote-documents/... as object storage key quote-documents/...
      if (pathname.includes(`/${QUOTE_DOCUMENT_LOCAL_PREFIX}/`)) {
        return null;
      }

      const marker = `/${QUOTE_DOCUMENT_OBJECT_PREFIX}/`;
      if (pathname.startsWith(marker)) {
        return `${QUOTE_DOCUMENT_OBJECT_PREFIX}/${pathname.slice(marker.length)}`;
      }
    } catch {
      // ignore
    }

    return null;
  }

  buildObjectStoragePublicUrl(key: string): string {
    this.storageEnvironment.assertObjectStorageEnabled();

    const normalizedKey = key.replace(/^uploads\//, "");
    const cdnBase =
      this.configService.get<string>("DO_SPACES_PUBLIC_BASE_URL") ||
      this.configService.get<string>("DO_SPACES_CDN_URL");

    if (cdnBase) {
      return `${cdnBase.replace(/\/$/, "")}/${normalizedKey}`;
    }

    if (this.storageProvider === "digitalocean" && this.bucket) {
      const region =
        this.configService.get<string>("DO_SPACES_REGION") || "nyc3";
      return `https://${this.bucket}.${region}.digitaloceanspaces.com/${normalizedKey}`;
    }

    if (this.fileUrlBase) {
      return `${this.fileUrlBase}/${normalizedKey}`;
    }

    throw new BadRequestException("Object storage is not configured.");
  }

  resolveQuoteDocumentPublicUrl(fileUrl: string, filePath?: string): string {
    if (this.isProduction) {
      return this.resolveProductionQuoteDocumentUrl(fileUrl, filePath);
    }
    return this.resolveDevelopmentQuoteDocumentUrl(fileUrl, filePath);
  }

  private resolveProductionQuoteDocumentUrl(
    fileUrl: string,
    filePath?: string,
  ): string {
    if (this.storageEnvironment.isObjectStoragePublicUrl(fileUrl)) {
      return fileUrl;
    }

    const objectKey = this.extractQuoteDocumentObjectKey(fileUrl, filePath);
    if (!objectKey) {
      throw new BadRequestException(
        "Cannot resolve production quote file. file_path must be quote-documents/...",
      );
    }

    const resolved = this.buildObjectStoragePublicUrl(objectKey);
    if (resolved !== fileUrl) {
      this.logger.log(`Production: resolved ${fileUrl} -> ${resolved}`);
    }
    return resolved;
  }

  private resolveDevelopmentQuoteDocumentUrl(
    fileUrl: string,
    filePath?: string,
  ): string {
    if (this.storageEnvironment.isObjectStoragePublicUrl(fileUrl)) {
      throw new BadRequestException(
        "Object storage URLs are not valid in development.",
      );
    }

    if (filePath?.startsWith(`${QUOTE_DOCUMENT_OBJECT_PREFIX}/`)) {
      throw new BadRequestException(
        "Object storage file_path is not valid in development.",
      );
    }

    if (this.storageEnvironment.isLocalBackendUploadUrl(fileUrl)) {
      return fileUrl;
    }

    if (filePath?.startsWith(`${QUOTE_DOCUMENT_LOCAL_PREFIX}/`)) {
      const storedFileName = filePath.split("/").pop();
      if (storedFileName) {
        return `${this.storageEnvironment.getBackendUrl()}/${QUOTE_DOCUMENT_LOCAL_PREFIX}/${storedFileName}`;
      }
    }

    return fileUrl;
  }

  getQuoteDocumentFetchUrls(fileUrl: string, filePath?: string): string[] {
    const seen = new Set<string>();
    const urls: string[] = [];
    const add = (url?: string) => {
      if (!url || seen.has(url)) return;
      seen.add(url);
      urls.push(url);
    };

    if (this.isProduction) {
      add(this.resolveProductionQuoteDocumentUrl(fileUrl, filePath));
      const objectKey = this.extractQuoteDocumentObjectKey(fileUrl, filePath);
      if (objectKey && this.fileUrlBase) {
        add(this.buildObjectStoragePublicUrl(objectKey));
        if (this.storageProvider === "digitalocean") {
          add(`${this.fileUrlBase}/${objectKey}`);
        }
      }
      return urls;
    }

    add(this.resolveDevelopmentQuoteDocumentUrl(fileUrl, filePath));
    add(fileUrl);
    return urls;
  }

  getLocalQuoteDocumentDiskPaths(
    fileUrl: string,
    filePath?: string,
  ): string[] {
    const paths = new Set<string>();
    const add = (relative?: string) => {
      if (!relative) return;
      paths.add(join(process.cwd(), relative.replace(/^\.\//, "")));
    };

    if (filePath?.startsWith(QUOTE_DOCUMENT_LOCAL_PREFIX)) {
      add(filePath);
    }

    try {
      const { pathname } = new URL(fileUrl);
      if (pathname.startsWith(`/${QUOTE_DOCUMENT_LOCAL_PREFIX}/`)) {
        add(pathname.slice(1));
      }
    } catch {
      // ignore
    }

    return [...paths];
  }

  async readQuoteDocumentBuffer(
    fileUrl: string,
    filePath?: string,
  ): Promise<Buffer> {
    if (!this.isProduction) {
      for (const diskPath of this.getLocalQuoteDocumentDiskPaths(
        fileUrl,
        filePath,
      )) {
        if (existsSync(diskPath)) {
          this.logger.log(`Development: read quote file from ${diskPath}`);
          return readFileSync(diskPath);
        }
      }
    }

    let lastError: unknown;
    for (const url of this.getQuoteDocumentFetchUrls(fileUrl, filePath)) {
      try {
        const response = await axios.get(url, {
          responseType: "arraybuffer",
          timeout: 120_000,
        });
        return Buffer.from(response.data);
      } catch (error) {
        lastError = error;
        const status = axios.isAxiosError(error)
          ? error.response?.status
          : undefined;
        this.logger.warn(
          `Failed to fetch quote file from ${url}${status ? ` (${status})` : ""}`,
        );
        if (status && status !== 404) {
          throw error;
        }
      }
    }

    if (lastError) {
      throw lastError;
    }
    throw new BadRequestException("Unable to read quote document file.");
  }

  /**
   * Private files (e.g. admin email attachments): never public-read.
   * Production: object storage with the default (private) ACL.
   * Development: a local folder outside the statically served /uploads.
   */
  async storePrivateFile(
    key: string,
    body: Buffer,
    contentType: string,
  ): Promise<void> {
    const safeKey = this.assertSafePrivateKey(key);

    if (this.isProduction) {
      await this.s3Client!.send(
        new PutObjectCommand({
          Bucket: this.bucket!,
          Key: safeKey,
          Body: body,
          ContentType: contentType,
        }),
      );
      return;
    }

    const diskPath = join(PRIVATE_LOCAL_STORAGE_DIR, safeKey);
    await fsPromises.mkdir(dirname(diskPath), { recursive: true });
    await fsPromises.writeFile(diskPath, body);
  }

  /**
   * Public files that outside readers must load by URL (e.g. images inside
   * admin emails). Production: object storage, public-read. Development: the
   * statically served /uploads folder. Returns the public URL.
   */
  async storePublicFile(
    key: string,
    body: Buffer,
    contentType: string,
  ): Promise<string> {
    const safeKey = this.assertSafePrivateKey(key);

    if (this.isProduction) {
      await this.s3Client!.send(
        new PutObjectCommand({
          Bucket: this.bucket!,
          Key: safeKey,
          Body: body,
          ContentType: contentType,
          ACL: "public-read",
          CacheControl: "public, max-age=31536000, immutable",
        }),
      );
      return this.buildObjectStoragePublicUrl(safeKey);
    }

    const diskPath = join(process.cwd(), "uploads", safeKey);
    await fsPromises.mkdir(dirname(diskPath), { recursive: true });
    await fsPromises.writeFile(diskPath, body);
    const backendUrl = this.storageEnvironment.getBackendUrl().replace(/\/$/, "");
    return `${backendUrl}/uploads/${safeKey}`;
  }

  async readPrivateFile(key: string): Promise<Buffer> {
    const safeKey = this.assertSafePrivateKey(key);

    if (this.isProduction) {
      const result = await this.s3Client!.send(
        new GetObjectCommand({ Bucket: this.bucket!, Key: safeKey }),
      );
      const bytes = await result.Body!.transformToByteArray();
      return Buffer.from(bytes);
    }

    return fsPromises.readFile(join(PRIVATE_LOCAL_STORAGE_DIR, safeKey));
  }

  private assertSafePrivateKey(key: string): string {
    const normalized = posix.normalize(key ?? "");
    if (
      !normalized ||
      normalized.startsWith("/") ||
      normalized.startsWith("..") ||
      normalized.includes("/../") ||
      normalized.includes("\\")
    ) {
      throw new BadRequestException("Invalid storage key.");
    }
    return normalized;
  }
}
