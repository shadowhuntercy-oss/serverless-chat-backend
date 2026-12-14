// Integration tests run the real routes/services/repositories against the
// dedicated DynamoDB test table. Load .env.test before anything else so the
// dev table can never be used.
import dotenv from "dotenv";
import { resolve } from "path";
import { randomUUID } from "crypto";
import Fastify, { type FastifyInstance } from "fastify";
import {
  DeleteCommand,
  type DynamoDBDocumentClient,
} from "@aws-sdk/lib-dynamodb";
import {
  createDynamoDBDocumentClient,
  setDynamoDBDocumentClient,
} from "../../../src/db/dynamodb.client";
import { authRoutes } from "../../../src/api/auth/auth.route";
import { healthRoutes } from "../../../src/api/health/health.route";
import { userRoutes } from "../../../src/api/user/user.route";
import {
  conversationRoutes,
} from "../../../src/api/conversation/conversation.route";
import { messageRoutes } from "../../../src/api/message/message.route";
import { AuthService } from "../../../src/services/auth.service";
import { ConversationService } from "../../../src/services/conversation.service";
import { MessageService } from "../../../src/services/message.service";
import { UserRepository } from "../../../src/repositories/user/user.repository";
import { ConversationRepository } from "../../../src/repositories/conversation/conversation.repository";
import { MessageRepository } from "../../../src/repositories/message/message.repository";
import { requireAuth, AuthStrategy } from "../../../src/middlewares";
import { RealtimeClientMock } from "../../../src/clients/realtime/realtime.client.mock";
import type { AttachmentStorePort } from "../../../src/clients/attachment/s3AttachmentStore";

dotenv.config({ path: resolve(__dirname, "../../../src/.env.test"), override: true });

const tableName = process.env.DYNAMODB_TABLE;
if (!tableName || !/test/i.test(tableName)) {
  throw new Error(
    `HTTP integration tests require a dedicated test table, got DYNAMODB_TABLE=${tableName ?? "undefined"}`
  );
}

let client: DynamoDBDocumentClient | undefined;

/** Shared realtime double so HTTP tests can assert published events. */
export const realtimeMock = new RealtimeClientMock();

export function setupTestDb(): DynamoDBDocumentClient {
  if (!client) {
    client = createDynamoDBDocumentClient();
    setDynamoDBDocumentClient(client);
  }
  return client;
}

/** Build the real HTTP app with real repositories backed by the test table. */
export function buildTestApp(
  options: { attachmentStore?: AttachmentStorePort | null } = {}
): FastifyInstance {
  setupTestDb();
  const app = Fastify({ logger: false });

  const userRepo = new UserRepository();
  const conversationRepo = new ConversationRepository();
  const messageRepo = new MessageRepository();
  const messageService = new MessageService(messageRepo, conversationRepo);
  messageService.attachmentStore = options.attachmentStore;

  authRoutes(app, new AuthService(userRepo));
  healthRoutes(app);
  userRoutes(app, requireAuth(AuthStrategy.JWT));
  conversationRoutes(
    app,
    new ConversationService(conversationRepo, userRepo),
    requireAuth(AuthStrategy.JWT),
    realtimeMock
  );
  messageRoutes(
    app,
    messageService,
    requireAuth(AuthStrategy.JWT),
    realtimeMock
  );

  return app;
}

export function runId(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}

/**
 * Tracks items created by a test. They are deliberately kept in the test
 * table after a run; set CLEANUP_TEST_DB=1 to remove them instead.
 */
export class TestDbCleanup {
  private readonly keys: Array<{ PK: string; SK: string }> = [];

  track(...items: Array<{ PK: string; SK: string }>): void {
    for (const { PK, SK } of items) {
      this.keys.push({ PK, SK });
    }
  }

  async cleanup(): Promise<void> {
    if (process.env.CLEANUP_TEST_DB !== "1") {
      this.keys.length = 0;
      return;
    }

    const db = setupTestDb();
    for (const key of this.keys) {
      await db.send(new DeleteCommand({ TableName: tableName, Key: key }));
    }
    this.keys.length = 0;
  }
}
