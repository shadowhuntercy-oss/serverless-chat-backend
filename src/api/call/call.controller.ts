import { FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import { RealtimePort } from "../../clients/realtime/realtime.port";
import { TOPIC } from "../../clients/realtime/topics";
import { ConversationRepoPort } from "../../repositories/conversation/conversation.repo.port";
import { CallSignalSchema } from "./call.dto";

export class CallController {
  constructor(
    private readonly realtime: RealtimePort | undefined,
    private readonly conversationRepo: ConversationRepoPort,
  ) {}

  async signal(request: FastifyRequest, reply: FastifyReply): Promise<unknown> {
    let body: ReturnType<typeof CallSignalSchema.parse>;
    try {
      body = CallSignalSchema.parse(request.body);
    } catch (error) {
      if (error instanceof ZodError) {
        return reply.code(400).send({ message: "Invalid call signal", issues: error.issues });
      }
      throw error;
    }

    const fromUserId = request.user?.userID;
    if (!fromUserId) {
      return reply.code(401).send({ message: "Missing token" });
    }
    if (!this.realtime) {
      return reply.code(503).send({ message: "Realtime is not configured" });
    }

    const conversation = await this.conversationRepo.findById(body.conversationId);
    if (!conversation || !conversation.participants.includes(fromUserId)) {
      return reply.code(403).send({ message: "Not a participant of this conversation" });
    }
    if (!conversation.participants.includes(body.toUserId)) {
      return reply.code(400).send({ message: "Target user is not in this conversation" });
    }
    if (body.toUserId === fromUserId) {
      return reply.code(400).send({ message: "Cannot signal yourself" });
    }

    await this.realtime.publish({
      channel: body.toUserId,
      event: TOPIC.PRIVATE_CALL,
      payload: {
        conversationId: body.conversationId,
        fromUserId,
        toUserId: body.toUserId,
        type: body.type,
        payload: body.payload ?? null,
        sentAt: new Date().toISOString(),
      },
    });

    return reply.code(202).send({ ok: true });
  }
}
