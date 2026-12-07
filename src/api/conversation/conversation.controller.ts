import { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { ConversationService } from "../../services/conversation.service";
import { RealtimePort } from "../../clients/realtime/realtime.port";
import { TOPIC } from "../../clients/realtime/topics";
import { ConversationParams, CreateConversationBodySchema } from "./conversation.dto";

export class ConversationController {
  constructor(
    private readonly service: ConversationService,
    private readonly realtime?: RealtimePort
  ) {}

  /** POST /conversations - Create a new conversation */
  async createConversation(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const body = CreateConversationBodySchema.parse(request.body);
    const creatorId = request.user?.userID;
    if (!creatorId) {
      return reply.code(401).send({ message: "Missing token" });
    }

    const result = await this.service.createConversation(
      body.channelId,
      body.participantIds
    );

    if (result.errors.length > 0) {
      return reply.code(400).send({ errors: result.errors });
    }

    const conversation = result.conversation!;
    const response = {
      PK: conversation.PK,
      SK: conversation.SK,
      channelId: conversation.channelId,
      participants: conversation.participants,
      participantNames: conversation.participantNames,
      lastMessage: conversation.lastMessage,
      unreadMessage: conversation.unreadMessage,
      createdAt: conversation.createdAt,
    };

    // Notify the other participants who are online. The creator already added
    // the conversation through the API response, so sending the event back to
    // them would only cause a duplicate.
    // Delivery is a post-create side effect, so a realtime outage must not fail
    // a conversation that is already stored.
    if (this.realtime) {
      const recipients = new Set(conversation.participants);
      recipients.delete(creatorId);

      for (const participantId of recipients) {
        try {
          await this.realtime.publish({
            channel: participantId,
            event: TOPIC.PRIVATE_CONVERSATION,
            payload: response,
          });
        } catch (error) {
          console.error("Failed to publish realtime conversation event", error);
        }
      }
    }

    return reply.code(201).send(response);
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
