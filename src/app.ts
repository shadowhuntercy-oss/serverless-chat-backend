import server from "./server";
import "dotenv/config";
import { healthRoutes } from "./api/health/health.route";
import { conversationRoutes } from "./api/conversation/conversation.route";
import { messageRoutes } from "./api/message/message.route";
import { authRoutes } from "./api/auth/auth.route";
import { ConversationRepository } from "./repositories/conversation/conversation.repository";
import { MessageRepository } from "./repositories/message/message.repository";
import { UserRepository } from "./repositories/user/user.repository";
import { ConversationService } from "./services/conversation.service";
import { MessageService } from "./services/message.service";
import { AuthService } from "./services/auth.service";
import { requireAuth, AuthStrategy } from "./middlewares/index";
import { createPusherRealtimeClient } from "./clients/realtime/pusher.client";

const app = server.getApp();

// Public health check
healthRoutes(app);

// Controller layer: instantiate real DynamoDB repositories and inject
// them into services. The service layer only depends on repo ports.
const conversationRepo = new ConversationRepository();
const messageRepo = new MessageRepository();
const userRepo = new UserRepository();

const conversationService = new ConversationService(conversationRepo, userRepo);
const messageService = new MessageService(messageRepo, conversationRepo);
const authService = new AuthService(userRepo);

// Public auth routes (no authentication required)
authRoutes(app, authService);

// Protected routes — require a valid JWT Bearer token
const authMiddleware = requireAuth(AuthStrategy.JWT);
const realtime = createPusherRealtimeClient();
conversationRoutes(app, conversationService, authMiddleware);
messageRoutes(app, messageService, authMiddleware, realtime);

export default app;

// Run the server directly when this file is the entry point (e.g. `npm run dev`).
if (require.main === module) {
  server.serve({
    port: Number(process.env.PORT) || 3000,
    host: process.env.HOST,
  });
}
