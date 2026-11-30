import { ConversationRepoPort } from "../repositories/conversation/conversation.repo.port";
import { UserRepoPort } from "../repositories/user/user.repo.port";
import { Conversation } from "../models/conversation.model";

export class ConversationService {
  constructor(private readonly repo: ConversationRepoPort, private readonly userRepo: UserRepoPort) {}

  /**
   * Fill in metadata for older rows and overlay the atomic per-user counters.
   * `conversation.unreadMessage` is kept as a legacy fallback for users that
   * have no counter item yet; counters win when present.
   */
  private async withMetadata(conversation: Conversation): Promise<Conversation> {
    const conversationId = conversation.PK.replace(/^CONVERSATION#/, "");
    const counts = await this.repo.getUnreadCounts(conversationId);
    const unreadMessage: Record<string, number> = {};

    for (const [userId, count] of Object.entries(conversation.unreadMessage ?? {})) {
      unreadMessage[userId] = count;
    }
    for (const [userId, count] of Object.entries(counts)) {
      unreadMessage[userId] = count;
    }

    return {
      ...conversation,
      participantNames: conversation.participantNames ?? [],
      lastMessage: conversation.lastMessage ?? "",
      unreadMessage,
    };
  }

  /** List all conversations seeded in the sample data. */
  async listConversations(): Promise<Conversation[]> {
    const conversations = await this.repo.listConversations();
    return Promise.all(conversations.map((c) => this.withMetadata(c)));
  }

  /** Get a single conversation by id. */
  async getConversation(id: string): Promise<Conversation | null> {
    const conversation = await this.repo.findById(id);
    return conversation ? this.withMetadata(conversation) : null;
  }

  /** List conversations for a given channel. */
  async listConversationsByChannel(channelId: string): Promise<Conversation[]> {
    const conversations = await this.repo.findByChannelId(channelId);
    return Promise.all(conversations.map((c) => this.withMetadata(c)));
  }

  /** List conversations a user participates in. */
  async listConversationsForUser(userId: string): Promise<Conversation[]> {
    const conversations = await this.repo.findByParticipant(userId);
    return Promise.all(conversations.map((c) => this.withMetadata(c)));
  }

  /** Create a new conversation with participant validation */
  async createConversation(channelId: string, participantIds: string[]): Promise<{ conversation: Conversation | null; errors: string[] }> {
    const errors: string[] = [];
    const usersById = new Map<string, { username: string }>();

    // Validate all participant IDs exist in the database
    for (const participantId of participantIds) {
      const user = await this.userRepo.findById(participantId);
      if (!user) {
        errors.push(`User with ID "${participantId}" does not exist`);
      } else {
        usersById.set(participantId, user);
      }
    }

    // Only create if no errors
    if (errors.length > 0) {
      return { conversation: null, errors };
    }

    // Generate a conversation ID
    const id = `conv_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const conversation: Conversation = {
      PK: `CONVERSATION#${id}`,
      SK: `CONVERSATION#${id}`,
      channelId,
      participants: participantIds,
      participantNames: participantIds.map((id) => usersById.get(id)!.username),
      lastMessage: "",
      unreadMessage: Object.fromEntries(participantIds.map((id) => [id, 0])),
      createdAt: new Date().toISOString(),
    };

    await this.repo.put(conversation);
    return { conversation, errors: [] };
  }
}
