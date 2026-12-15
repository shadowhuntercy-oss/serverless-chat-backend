import "./env";

import Fastify, { FastifyInstance } from "fastify";
import fastifyCors from "@fastify/cors";
import { createServer } from "http";
import { healthRoutes } from "./api/health/health.route";
import { conversationRoutes } from "./api/conversation/conversation.route";
import { messageRoutes } from "./api/message/message.route";
import { authRoutes } from "./api/auth/auth.route";
import { userRoutes } from "./api/user/user.route";
import { pushRoutes } from "./api/push/push.route";
import { callRoutes } from "./api/call/call.route";
import { ConversationRepository } from "./repositories/conversation/conversation.repository";
import { MessageRepository } from "./repositories/message/message.repository";
import { UserRepository } from "./repositories/user/user.repository";
import { PushSubscriptionRepository } from "./repositories/pushSubscription/pushSubscription.repository";
import { ConversationService } from "./services/conversation.service";
import { MessageService } from "./services/message.service";
import { AuthService } from "./services/auth.service";
import { PushNotificationService } from "./services/pushNotification.service";
import { requireAuth, AuthStrategy } from "./middlewares/index";
import { createPusherRealtimeClient } from "./clients/realtime/pusher.client";
import { createS3AttachmentStore } from "./clients/attachment/s3AttachmentStore";

class Server {
  private readonly app: FastifyInstance;

  constructor() {
    this.app = Fastify({ logger: true });
    this.app.register(fastifyCors, {
      origin: "*",
      methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
      allowedHeaders: ["Content-Type", "Authorization"],
    });
    this.registerRoutes();
  }

  private registerRoutes(): void {
    const app = this.app;

    // Public routes
    healthRoutes(app);

    const conversationRepo = new ConversationRepository();
    const messageRepo = new MessageRepository();
    const userRepo = new UserRepository();
    const pushSubRepo = new PushSubscriptionRepository();

    const conversationService = new ConversationService(conversationRepo, userRepo);
    const messageService = new MessageService(messageRepo, conversationRepo);
    // Attachment routes return 503 unless a store is wired in. The factory
    // returns null when no bucket is configured (tests, offline local dev).
    messageService.attachmentStore = createS3AttachmentStore();
    const authService = new AuthService(userRepo);
    const pushNotificationService = new PushNotificationService(pushSubRepo);

    authRoutes(app, authService);

    // Protected routes
    const authMiddleware = requireAuth(AuthStrategy.JWT);
    const realtime = createPusherRealtimeClient();

    userRoutes(app, authMiddleware);

    conversationRoutes(app, conversationService, authMiddleware, realtime);
    messageRoutes(app, messageService, authMiddleware, realtime, pushNotificationService, userRepo);
    pushRoutes(app, pushSubRepo, authMiddleware);
    callRoutes(app, realtime, conversationRepo, authMiddleware);
  }

  /** Return the fully configured Fastify app. */
  public getServer(): FastifyInstance {
    return this.app;
  }

  /** Backwards-compatible alias used by local helpers. */
  public getApp(): FastifyInstance {
    return this.getServer();
  }

  public getHttpServer() {
    return createServer(this.getServer().routing);
  }

  public serve({ port, host = "0.0.0.0" }: { port: number; host?: string }) {
    const app = this.getServer();
    app.listen({ port, host }, () => {
      console.log(`Server is running on port http://${host}:${port}`);
    });
  }
}

const server = new Server();
export default server;
