import webpush from "web-push";
import type { PushSubscriptionRepoPort } from "../repositories/pushSubscription/pushSubscription.repo.port";

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  conversationId: string;
  senderId?: string;
};

export class PushNotificationService {
  private readonly configured: boolean;

  constructor(
    private readonly repo: PushSubscriptionRepoPort,
    options?: { publicKey?: string; privateKey?: string; subject?: string }
  ) {
    const publicKey = options?.publicKey ?? process.env.VAPID_PUBLIC_KEY;
    const privateKey = options?.privateKey ?? process.env.VAPID_PRIVATE_KEY;
    const subject = options?.subject ?? process.env.VAPID_SUBJECT ?? "mailto:admin@example.com";

    if (publicKey && privateKey) {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      this.configured = true;
    } else {
      this.configured = false;
    }
  }

  isConfigured(): boolean {
    return this.configured;
  }

  async sendToUser(userId: string, payload: PushPayload): Promise<void> {
    if (!this.configured) return;

    const subs = await this.repo.listByUserId(userId);
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.keys.p256dh,
                auth: sub.keys.auth,
              },
              expirationTime: sub.expirationTime ?? null,
            },
            JSON.stringify(payload)
          );
        } catch (err: any) {
          const statusCode = err?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await this.repo.deleteByUserAndEndpoint(userId, sub.endpoint).catch(() => undefined);
          } else {
            console.error("Web push send failed", { userId, statusCode, err });
          }
        }
      })
    );
  }
}
