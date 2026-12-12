import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { UserService } from "../../../src/services/user.service";
import { UserRepoMock } from "../../../src/repositories/user/user.repo.mock";
import { makeUser } from "../../helpers/fixtures";

describe("UserService (unit, with mock repo)", () => {
  let repo: UserRepoMock;
  let service: UserService;

  beforeEach(() => {
    repo = new UserRepoMock();
    repo.seed([
      makeUser("u1", { username: "alice", email: "alice@example.com" }),
      makeUser("u2", { username: "bob", email: "bob@example.com" }),
      makeUser("u3", { username: "alice-two", email: "alice2@example.com" }),
    ]);
    service = new UserService(repo);
  });

  it("getById returns the matching user", async () => {
    const user = await service.getById("u1");
    assert.ok(user);
    assert.equal(user.username, "alice");
    assert.equal(user.email, "alice@example.com");
  });

  it("getById returns null for an unknown id", async () => {
    assert.equal(await service.getById("missing"), null);
  });

  it("getByUsername returns the matching user", async () => {
    const user = await service.getByUsername("bob");
    assert.ok(user);
    assert.equal(user.PK, "USER#u2");
  });

  it("getByUsername returns null for an unknown username", async () => {
    assert.equal(await service.getByUsername("nobody"), null);
  });

  it("listByUsernameAndPaginate returns every active user by default", async () => {
    const result = await service.listByUsernameAndPaginate();
    assert.equal(result.total, 3);
    assert.equal(result.items.length, 3);
    assert.equal(result.limit, 10);
    assert.equal(result.offset, 0);
  });

  it("listByUsernameAndPaginate filters by username", async () => {
    const result = await service.listByUsernameAndPaginate("alice");
    assert.equal(result.total, 1);
    assert.equal(result.items[0].username, "alice");
  });

  it("listByUsernameAndPaginate applies offset and limit", async () => {
    const firstPage = await service.listByUsernameAndPaginate(undefined, 2, 0);
    assert.equal(firstPage.items.length, 2);
    assert.equal(firstPage.total, 3);
    assert.equal(firstPage.limit, 2);

    const secondPage = await service.listByUsernameAndPaginate(undefined, 2, 2);
    assert.equal(secondPage.items.length, 1);
    assert.equal(secondPage.offset, 2);
  });

  it("listByUsernameAndPaginate returns an empty page past the end", async () => {
    const result = await service.listByUsernameAndPaginate("nobody", 10, 0);
    assert.deepEqual(result.items, []);
    assert.equal(result.total, 0);
  });

  it("registerDeviceKey stores and replaces a device public key", async () => {
    const first = await service.registerDeviceKey("u1", {
      deviceId: "device-a",
      publicKey: "key-one",
    });
    assert.deepEqual(first?.deviceKeys, [
      { deviceId: "device-a", publicKey: "key-one" },
    ]);

    const replaced = await service.registerDeviceKey("u1", {
      deviceId: "device-a",
      publicKey: "key-two",
    });
    assert.deepEqual(replaced?.deviceKeys, [
      { deviceId: "device-a", publicKey: "key-two" },
    ]);

    const secondDevice = await service.registerDeviceKey("u1", {
      deviceId: "device-b",
      publicKey: "key-three",
    });
    assert.deepEqual(secondDevice?.deviceKeys, [
      { deviceId: "device-a", publicKey: "key-two" },
      { deviceId: "device-b", publicKey: "key-three" },
    ]);
  });

  it("registerDeviceKey returns null for an unknown user", async () => {
    const result = await service.registerDeviceKey("missing", {
      deviceId: "device-a",
      publicKey: "key-one",
    });
    assert.equal(result, null);
  });

  it("getDeviceKeys returns keys only for the requested users", async () => {
    await service.registerDeviceKey("u1", {
      deviceId: "device-a",
      publicKey: "key-one",
    });
    await service.registerDeviceKey("u2", {
      deviceId: "device-b",
      publicKey: "key-two",
    });

    const keys = await service.getDeviceKeys(["u1", "missing", "u1"]);
    assert.deepEqual(keys, {
      u1: [{ deviceId: "device-a", publicKey: "key-one" }],
      missing: [],
    });
  });
});
