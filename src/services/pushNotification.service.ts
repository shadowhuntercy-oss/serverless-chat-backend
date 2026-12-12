import type { PushSubscriptionRepoPort } from "../repositories/pushSubscription/pushSubscription.repo.port";

// force rebuild artifact

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  conversationId: string;
  senderId?: string;
  senderName?: string;
  messageId?: string;
  encrypted?: boolean;
  /** Ciphertext (or short plaintext) so the service worker can cache it. */
  content?: string;
  createdAt?: string;
};

type WebPushModule = typeof import("web-push");

export class PushNotificationService {
  private readonly configured: boolean;
  private readonly vapidSubject: string;
  private readonly vapidPublicKey?: string;
  private readonly vapidPrivateKey?: string;
  private webPushPromise?: Promise<WebPushModule>;

  constructor(
    private readonly repo: PushSubscriptionRepoPort,
    options?: { publicKey?: string; privateKey?: string; subject?: string }
  ) {
    this.vapidPublicKey = options?.publicKey ?? process.env.VAPID_PUBLIC_KEY;
    this.vapidPrivateKey = options?.privateKey ?? process.env.VAPID_PRIVATE_KEY;
    this.vapidSubject = options?.subject ?? process.env.VAPID_SUBJECT ?? "mailto:admin@example.com";
    this.configured = Boolean(this.vapidPublicKey && this.vapidPrivateKey);
  }

  isConfigured(): boolean {
    return this.configured;
  }

  private async getWebPush(): Promise<WebPushModule> {
    if (!this.webPushPromise) {
      this.webPushPromise = (new Function("return import('web-push')")() as Promise<any>).then((mod) => {
        const webpush = mod.default ?? mod;
        if (this.vapidPublicKey && this.vapidPrivateKey) {
          webpush.setVapidDetails(this.vapidSubject, this.vapidPublicKey, this.vapidPrivateKey);
        }
        return webpush as WebPushModule;
      });
    }
    return this.webPushPromise;
  }

  async sendToUser(userId: string, payload: PushPayload): Promise<void> {
    if (!this.configured) return;

    const webpush = await this.getWebPush();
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
