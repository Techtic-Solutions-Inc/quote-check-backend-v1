import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as admin from "firebase-admin";

export interface FcmNotificationPayload {
  title: string;
  body: string;
  data?: { [key: string]: string };
  imageUrl?: string;
  clickAction?: string;
}

@Injectable()
export class FcmService implements OnModuleInit {
  private readonly logger = new Logger(FcmService.name);
  private firebaseApp: admin.app.App | null = null;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    this.initializeFirebase();
  }

  private initializeFirebase(): void {
    try {
      const projectId = this.configService.get<string>("FCM_PROJECT_ID");
      const clientEmail = this.configService.get<string>("FCM_CLIENT_EMAIL");
      const privateKeyRaw = this.configService.get<string>("FCM_PRIVATE_KEY");

      const privateKey = privateKeyRaw
        .replace(/\\\\n/g, "\n") // \\n → \n
        .replace(/\\n/g, "\n"); // \n → newline

      if (!projectId || !clientEmail || !privateKey) {
        this.logger.warn(
          "⚠️ FCM credentials not configured. Push notifications will be disabled."
        );
        return;
      }

      if (admin.apps.length > 0) {
        this.firebaseApp = admin.apps[0];
        this.logger.log("✅ Firebase Admin SDK already initialized");
        return;
      }

      this.firebaseApp = admin.initializeApp({
        credential: admin.credential.cert({
          projectId,
          clientEmail,
          privateKey,
        }),
      });

      this.logger.log("✅ Firebase Admin SDK initialized successfully");
      this.logger.log(`📱 FCM Project ID: ${projectId}`);
    } catch (error) {
      this.logger.error(
        `❌ Failed to initialize Firebase Admin SDK: ${error.message}`
      );
      this.firebaseApp = null;
    }
  }

  isConfigured(): boolean {
    return this.firebaseApp !== null;
  }

  async sendToMultipleDevices(
    deviceTokens: string[],
    payload: FcmNotificationPayload
  ): Promise<{
    successCount: number;
    failureCount: number;
    invalidTokens: string[];
  }> {
    if (!this.isConfigured()) {
      this.logger.warn("FCM not configured, skipping push notifications");
      return {
        successCount: 0,
        failureCount: deviceTokens.length,
        invalidTokens: [],
      };
    }

    if (deviceTokens.length === 0) {
      return { successCount: 0, failureCount: 0, invalidTokens: [] };
    }

    try {
      const message: admin.messaging.MulticastMessage = {
        tokens: deviceTokens,
        notification: {
          title: payload.title,
          body: payload.body,
          ...(payload.imageUrl && { imageUrl: payload.imageUrl }),
        },
        data: payload.data || {},
        webpush: payload.clickAction
          ? {
              fcmOptions: {
                link: payload.clickAction,
              },
            }
          : undefined,
      };

      const response = await admin.messaging().sendEachForMulticast(message);

      this.logger.log(
        `📊 FCM Multicast Result: ${response.successCount} success, ${response.failureCount} failures`
      );

      const invalidTokens: string[] = [];
      if (response.failureCount > 0) {
        response.responses.forEach((resp, idx) => {
          if (
            !resp.success &&
            (resp.error?.code === "messaging/invalid-registration-token" ||
              resp.error?.code ===
                "messaging/registration-token-not-registered")
          ) {
            invalidTokens.push(deviceTokens[idx]);
          }
        });
      }

      return {
        successCount: response.successCount,
        failureCount: response.failureCount,
        invalidTokens,
      };
    } catch (error) {
      this.logger.error(`❌ Failed to send FCM multicast: ${error.message}`);
      return {
        successCount: 0,
        failureCount: deviceTokens.length,
        invalidTokens: [],
      };
    }
  }
}
