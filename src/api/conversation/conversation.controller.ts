import { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { ConversationService } from "../../services/conversation.service";
import { ConversationParams, CreateConversationBodySchema } from "./conversation.dto";

export class ConversationController {
  constructor(private readonly service: ConversationService) {}

  /** POST /conversations - Create a new conversation */
  async createConversation(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const body = CreateConversationBodySchema.parse(request.body);
    const result = await this.service.createConversation(
      body.channelId,
      body.participantIds
    );

    if (result.errors.length > 0) {
      return reply.code(400).send({ errors: result.errors });
    }

    return reply.code(201).send({
      PK: result.conversation!.PK,
      SK: result.conversation!.SK,
      channelId: result.conversation!.channelId,
      participants: result.conversation!.participants,
      participantNames: result.conversation!.participantNames,
      lastMessage: result.conversation!.lastMessage,
      unreadMessage: result.conversation!.unreadMessage,
      createdAt: result.conversation!.createdAt,
    });
  }

  /** GET /conversations/:id - Get a single conversation */
  async getConversation(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const params = z.object({ id: z.string().min(1) }).parse(request.params);
    const conversation = await this.service.getConversation(params.id);
    if (!conversation) {
      return reply.code(404).send({ message: "Conversation not found" });
    }
    return reply.send({
      PK: conversation.PK,
      SK: conversation.SK,
      channelId: conversation.channelId,
      participants: conversation.participants,
      participantNames: conversation.participantNames,
      lastMessage: conversation.lastMessage,
      unreadMessage: conversation.unreadMessage,
      createdAt: conversation.createdAt,
    });
  }

  /** List all conversations (optionally filtered by channel) */
  async listConversations(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const query = z
      .object({ channelId: z.string().min(1).optional() })
      .parse(request.query);
    const conversations = query.channelId
      ? await this.service.listConversationsByChannel(query.channelId)
      : await this.service.listConversations();
    return reply.send(conversations);
  }

  /** List conversations a user participates in */
  async listConversationsForUser(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const params = z.object({ userId: z.string().min(1) }).parse(request.params);
    const conversations = await this.service.listConversationsForUser(params.userId);
    return reply.send(conversations);
  }
}
