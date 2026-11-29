import { describe, it, beforeEach } from "node:test";
import assert from "node:assert";
import { AuthService, hashPassword, verifyPassword } from "../../../src/services/auth.service";

// Ensure JWT_SECRET is set for jose (dotenv loads from root .env, not src/.env.dev)
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-key-for-unit-tests";
import { UserRepoMock } from "../../../src/repositories/user/user.repo.mock";
import { User } from "../../../src/models/user.model";

const now = () => new Date().toISOString();

const seedUser: User = {
  PK: "USER#u1",
  SK: "USER#u1",
  username: "alice",
  email: "alice@example.com",
  ...hashPassword("password123"),
  createdAt: now(),
};

describe("AuthService (unit, with mock repo)", () => {
  let mockRepo: UserRepoMock;
  let service: AuthService;

  beforeEach(() => {
    mockRepo = new UserRepoMock();
    mockRepo.seed([seedUser]);
    service = new AuthService(mockRepo);
  });

  it("register creates a new user and returns a token", async () => {
    const { user, token } = await service.register({
      username: "bob",
      email: "bob@example.com",
      password: "secret123",
    });
    assert.ok(user);
    assert.strictEqual(user.username, "bob");
    assert.strictEqual(user.email, "bob@example.com");
    assert.ok(!("passwordHash" in user));
    assert.ok(!("passwordSalt" in user));
    assert.ok(typeof token === "string" && token.length > 0);

    // Verify the user was persisted
    const found = await mockRepo.findByEmail("bob@example.com");
    assert.ok(found !== null);
    assert.strictEqual(found?.username, "bob");
  });

  it("register rejects duplicate email", async () => {
    await assert.rejects(
      service.register({
        username: "alice2",
        email: "alice@example.com",
        password: "secret123",
      }),
      (err: Error) => err.message === "Email already registered"
    );
  });

  it("register rejects duplicate username", async () => {
    await assert.rejects(
      service.register({
        username: "alice",
        email: "alice2@example.com",
        password: "secret123",
      }),
      (err: Error) => err.message === "Username already taken"
    );
  });

  it("login succeeds with correct credentials", async () => {
    const { user, token } = await service.login({
      email: "alice@example.com",
      password: "password123",
    });
    assert.ok(user);
    assert.strictEqual(user.username, "alice");
    assert.ok(typeof token === "string" && token.length > 0);
  });

  it("login rejects wrong password", async () => {
    await assert.rejects(
      service.login({
        email: "alice@example.com",
        password: "wrongpassword",
      }),
      (err: Error) => err.message === "Invalid email or password"
    );
  });

  it("login rejects unknown email", async () => {
    await assert.rejects(
      service.login({
        email: "nobody@example.com",
        password: "password123",
      }),
      (err: Error) => err.message === "Invalid email or password"
    );
  });

  it("hashPassword produces a 60-char hex hash and a UUID salt", () => {
    const { passwordHash, passwordSalt } = hashPassword("testpass");
    assert.strictEqual(passwordHash.length, 60);
    assert.ok(/^[0-9a-f]{60}$/.test(passwordHash));
    assert.ok(/^[0-9a-f-]{36}$/.test(passwordSalt));
  });

  it("verifyPassword returns true for correct password", () => {
    const { passwordHash, passwordSalt } = hashPassword("correctpass");
    assert.ok(verifyPassword("correctpass", passwordHash, passwordSalt));
  });

  it("verifyPassword returns false for wrong password", () => {
    const { passwordHash, passwordSalt } = hashPassword("correctpass");
    assert.ok(!verifyPassword("wrongpass", passwordHash, passwordSalt));
  });
});
