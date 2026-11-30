import { randomUUID, scryptSync, timingSafeEqual } from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { UserRepoPort } from "../repositories/user/user.repo.port";
import { User } from "../models/user.model";
import { AuthUser, AuthUserSchema } from "../schemas/auth";

const JWT_EXPIRY = "7d";

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not set");
  return new TextEncoder().encode(secret);
}

/** Derive a simple user id from the DynamoDB PK (USER#<id> -> <id>). */
export function userIdFromPk(pk: string): string {
  return pk.replace(/^USER#/, "");
}

/** Hash a password with a random salt. Returns { passwordHash, passwordSalt }. */
export function hashPassword(password: string): {
  passwordHash: string;
  passwordSalt: string;
} {
  const salt = randomUUID();
  // 30 bytes = 60 hex chars, matching UserSchema.passwordHash length (60).
  const hashBuffer = scryptSync(password, salt, 30);
  return {
    passwordHash: hashBuffer.toString("hex"),
    passwordSalt: salt,
  };
}

/** Verify a plaintext password against a stored hash+salt. */
export function verifyPassword(
  password: string,
  storedHash: string,
  storedSalt: string
): boolean {
  const hashBuffer = scryptSync(password, storedSalt, 30);
  const expected = Buffer.from(storedHash, "hex");
  if (hashBuffer.length !== expected.length) return false;
  return timingSafeEqual(hashBuffer, expected);
}

/** Sign a JWT containing auth user claims. */
export function signToken(payload: Omit<AuthUser, "role"> & { role?: string }): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(JWT_EXPIRY)
    .sign(getJwtSecret());
}

/** Verify and decode a JWT. Returns the AuthUser payload. */
export async function verifyToken(token: string): Promise<AuthUser> {
  const { payload } = await jwtVerify(token, getJwtSecret());
  return AuthUserSchema.parse(payload);
}

export class AuthService {
  constructor(private readonly userRepo: UserRepoPort) {}

  /** Register a new user. Returns the created user (without sensitive fields) and a JWT. */
  async register(input: {
    username: string;
    email: string;
    password: string;
  }): Promise<{ user: Omit<User, "passwordHash" | "passwordSalt">; token: string }> {
    const existingByEmail = await this.userRepo.findByEmail(input.email);
    if (existingByEmail) {
      throw new Error("Email already registered");
    }

    const existingByUsername = await this.userRepo.findByUsername(input.username);
    if (existingByUsername) {
      throw new Error("Username already taken");
    }

    const { passwordHash, passwordSalt } = hashPassword(input.password);
    const id = randomUUID();
    const now = new Date().toISOString();

    const user: User = {
      PK: `USER#${id}`,
      SK: `USER#${id}`,
      username: input.username,
      email: input.email,
      passwordHash,
      passwordSalt,
      createdAt: now,
    };

    try {
      await this.userRepo.createUnique(user);
    } catch (error) {
      // The pre-checks above give friendly errors in the common case; this
      // covers the race where another registration wins between check and put.
      if (
        error instanceof Error &&
        (error.name === "ConditionalCheckFailedException" ||
          error.name === "TransactionCanceledException")
      ) {
        throw new Error("Email already registered or username already taken");
      }
      throw error;
    }

    const token = await signToken({
      username: input.username,
      userID: id,
      channelID: "",
      role: "user",
    });

    const { passwordHash: _, passwordSalt: __, ...userWithoutSecrets } = user;
    return { user: userWithoutSecrets, token };
  }

  /** Login with email and password. Returns the user and a JWT. */
  async login(input: {
    email: string;
    password: string;
  }): Promise<{ user: Omit<User, "passwordHash" | "passwordSalt">; token: string }> {
    const user = await this.userRepo.findByEmail(input.email);
    if (!user) {
      throw new Error("Invalid email or password");
    }

    const valid = verifyPassword(input.password, user.passwordHash, user.passwordSalt);
    if (!valid) {
      throw new Error("Invalid email or password");
    }

    const token = await signToken({
      username: user.username,
      userID: userIdFromPk(user.PK),
      channelID: "",
      role: "user",
    });

    const { passwordHash: _, passwordSalt: __, ...userWithoutSecrets } = user;
    return { user: userWithoutSecrets, token };
  }
}
