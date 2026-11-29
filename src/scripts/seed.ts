import { UserRepository } from "../repositories/user/user.repository";
import { ChannelRepository } from "../repositories/channel/channel.repository";
import { ConversationRepository } from "../repositories/conversation/conversation.repository";
import { MessageRepository } from "../repositories/message/message.repository";
import { User } from "../models/user.model";
import { Channel } from "../models/channel.model";
import { Conversation } from "../models/conversation.model";
import { Message } from "../models/message.model";

const now = (offsetSeconds = 0): string =>
  new Date(Date.now() + offsetSeconds * 1000).toISOString();

// A UUID v7–compliant salt (version nibble = 7, variant = 8..b) for sample users.
const SAMPLE_SALT = "01923456-789a-7bcd-8f01-23456789abcd";
// 60-char placeholder password hash to satisfy UserSchema.
const SAMPLE_HASH =
  "$2b$10$abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJK";

const USERS: Omit<User, "PK" | "SK" | "createdAt">[] = [
  {
    username: "alice",
    email: "alice@example.com",
    passwordHash: SAMPLE_HASH,
    passwordSalt: SAMPLE_SALT,
  },
  {
    username: "bob",
    email: "bob@example.com",
    passwordHash: SAMPLE_HASH,
    passwordSalt: SAMPLE_SALT,
  },
  {
    username: "carol",
    email: "carol@example.com",
    passwordHash: SAMPLE_HASH,
    passwordSalt: SAMPLE_SALT,
  },
];

const CHANNELS: Omit<Channel, "PK" | "SK" | "createdAt">[] = [
  { name: "general", description: "General discussion" },
  { name: "random", description: "Random chatter" },
];

const CONVERSATIONS: Omit<Conversation, "PK" | "SK" | "createdAt">[] = [
  {
    channelId: "c1",
    participants: ["u1", "u2"],
    participantNames: ["alice", "bob"],
    lastMessage: "",
    unreadMessage: { u1: 0, u2: 0 },
  },
  {
    channelId: "c1",
    participants: ["u2", "u3"],
    participantNames: ["bob", "carol"],
    lastMessage: "",
    unreadMessage: { u2: 0, u3: 0 },
  },
  {
    channelId: "c2",
    participants: ["u1", "u3"],
    participantNames: ["alice", "carol"],
    lastMessage: "",
    unreadMessage: { u1: 0, u3: 0 },
  },
];

const MESSAGES: Omit<Message, "PK" | "SK" | "createdAt">[] = [
  { conversationId: "conv1", senderId: "u1", content: "Hey Bob, how's it going?" },
  { conversationId: "conv1", senderId: "u2", content: "Hi Alice! All good here." },
  { conversationId: "conv2", senderId: "u2", content: "Carol, you around?" },
  { conversationId: "conv3", senderId: "u1", content: "Hey Carol" },
];

async function seed() {
  const userRepo = new UserRepository();
  const channelRepo = new ChannelRepository();
  const conversationRepo = new ConversationRepository();
  const messageRepo = new MessageRepository();

  console.log("Seeding sample data into DynamoDB table:", process.env.DYNAMODB_TABLE);

  // Users
  for (let i = 0; i < USERS.length; i++) {
    const id = `u${i + 1}`;
    const item: User = {
      ...USERS[i],
      PK: UserRepository.pk(id),
      SK: UserRepository.sk(id),
      createdAt: now(-1000 - i * 10),
    };
    await userRepo.put(item);
    console.log(`  created user ${id} (${item.username})`);
  }

  // Channels
  for (let i = 0; i < CHANNELS.length; i++) {
    const id = `c${i + 1}`;
    const item: Channel = {
      ...CHANNELS[i],
      PK: ChannelRepository.pk(id),
      SK: ChannelRepository.sk(id),
      createdAt: now(-900 - i * 10),
    };
    await channelRepo.put(item);
    console.log(`  created channel ${id} (${item.name})`);
  }

  // Conversations
  const conversationIds = ["conv1", "conv2", "conv3"];
  for (let i = 0; i < CONVERSATIONS.length; i++) {
    const id = conversationIds[i];
    const item: Conversation = {
      ...CONVERSATIONS[i],
      PK: ConversationRepository.pk(id),
      SK: ConversationRepository.sk(id),
      createdAt: now(-800 - i * 10),
    };
    await conversationRepo.put(item);
    console.log(
      `  created conversation ${id} (channel ${item.channelId}, participants ${item.participants.join(
        ", "
      )})`
    );
  }

  // Messages
  for (let i = 0; i < MESSAGES.length; i++) {
    const id = `m${i + 1}`;
    const item: Message = {
      ...MESSAGES[i],
      PK: MessageRepository.conversationPk(MESSAGES[i].conversationId),
      SK: MessageRepository.messageSk(id),
      createdAt: now(-700 - i * 10),
    };
    await messageRepo.put(item);
    console.log(
      `  created message ${id} in conversation ${item.conversationId} by ${item.senderId}`
    );
  }

  console.log("Seed complete.");
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
