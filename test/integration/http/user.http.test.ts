import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import type { FastifyInstance } from "fastify";
import { buildTestApp, runId, TestDbCleanup } from "../helpers/http-app";
import { createRequest, type TestRequest } from "../helpers/request";
import { UserRepository } from "../../../src/repositories/user/user.repository";
import { makeUser } from "../../helpers/fixtures";
import { signToken } from "../../../src/services/auth.service";

describe("HTTP /users (real repositories + test DynamoDB)", () => {
  let app: FastifyInstance;
  let request: TestRequest;
  let repo: UserRepository;
  let cleanup: TestDbCleanup;

  before(async () => {
    app = buildTestApp();
    request = await createRequest(app);
    repo = new UserRepository();
    cleanup = new TestDbCleanup();
  });

  after(async () => {
    await cleanup.cleanup();
    await app.close();
  });

  it("GET /users returns summaries without password fields", async () => {
    const username = runId("listed");
    const user = await repo.create(makeUser(runId("user"), { username }));
    cleanup.track(user);

    const response = await request.get("/users").query({ username });
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.total, 1);
    assert.equal(response.body.users.length, 1);
    assert.equal(response.body.users[0].PK, user.PK);
    assert.equal(response.body.users[0].email, user.email);
    assert.equal("passwordHash" in response.body.users[0], false);
    assert.equal("passwordSalt" in response.body.users[0], false);
  });

  it("GET /users applies limit and offset", async () => {
    const username = runId("paged");
    const users = Array.from({ length: 3 }, () =>
      makeUser(runId("user"), { username })
    );
    for (const user of users) {
      await repo.create(user);
    }
    cleanup.track(...users);

    const first = await request
      .get("/users")
      .query({ username, limit: 2, offset: 0 });
    assert.equal(first.statusCode, 200);
    assert.equal(first.body.users.length, 2);
    assert.equal(first.body.total, 3);
    assert.equal(first.body.limit, 2);

    const second = await request
      .get("/users")
      .query({ username, limit: 2, offset: 2 });
    assert.equal(second.statusCode, 200);
    assert.equal(second.body.users.length, 1);
    assert.equal(second.body.offset, 2);
  });

  it("GET /users returns an empty list for an unknown username", async () => {
    const response = await request.get("/users").query({ username: runId("missing") });
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.total, 0);
    assert.deepEqual(response.body.users, []);
  });

  it("PUT /users/me/device-key registers a public key and exposes it to participants", async () => {
    const userId = runId("devkey");
    const username = runId("devkey-user");
    const user = await repo.create(makeUser(userId, { username }));
    cleanup.track(user);
    const token = await signToken({ username, userID: userId, channelID: "" });

    const deviceKey = { deviceId: "device-a", publicKey: '{"kty":"EC"}' };
    const response = await app.inject({
      method: "PUT",
      url: "/users/me/device-key",
      headers: { authorization: `Bearer ${token}` },
      payload: deviceKey,
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json().deviceKeys, [deviceKey]);

    const publicKeys = await request
      .post("/users/public-keys")
      .send({ userIds: [userId] });
    assert.equal(publicKeys.statusCode, 200);
    assert.deepEqual(publicKeys.body.keys[userId], [deviceKey]);
  });

  it("PUT /users/me/device-key requires a Bearer token", async () => {
    const response = await app.inject({
      method: "PUT",
      url: "/users/me/device-key",
      payload: { deviceId: "device-a", publicKey: "key" },
    });
    assert.equal(response.statusCode, 401);
  });
});
