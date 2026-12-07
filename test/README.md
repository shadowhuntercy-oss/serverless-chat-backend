# Test layout

- `test/unit/**`: service tests using the in-memory `src/repositories/**/*.repo.mock.ts` implementations. No AWS access required.
- `test/integration/http/**`: HTTP tests using Fastify + supertest with the real controllers, services and DynamoDB repositories, backed by the dedicated test table from `src/.env.test`.
- `test/integration/helpers/http-app.ts`: builds the real app, injects a DynamoDB client configured from `.env.test`, and tracks items created by each test.
- `test/integration/helpers/request.ts`: shared supertest helper (`createRequest`) used by every HTTP test in `test/integration`.
- `test/helpers/fake-transaction.ts`: in-memory `WriteTransaction` used by service unit tests.

`POST /conversations/:id/messages` uses a unit-of-work: `MessageController` calls `beginTransaction()`, `MessageService` enqueues the message put and conversation update, and the controller commits the DynamoDB transaction (or rolls back on error). A `TOPIC.PRIVATE_MESSAGE` event is then published through `RealtimePort` to each non-sender participant's userId channel; HTTP tests inject `RealtimeClientMock`, while `src/server.ts` uses the Pusher adapter when Pusher env vars are configured.

`POST /conversations` publishes a `TOPIC.PRIVATE_CONVERSATION` event to every other participant's userId channel after the conversation is stored, so connected clients can append it to their conversation list immediately. The creator is excluded. The conversation HTTP tests assert these events through the same `RealtimeClientMock`.

## Prerequisites for integration tests

The integration tests need AWS credentials for the profile in `src/.env.test` (`default`) and an **existing** table named `serverless-test-items` in `ap-southeast-2` with `PK`/`SK` string keys and the overloaded `GSI1` index. Create it once with:

```bash
aws dynamodb create-table \
  --table-name serverless-test-items \
  --region ap-southeast-2 \
  --attribute-definitions \
    AttributeName=PK,AttributeType=S \
    AttributeName=SK,AttributeType=S \
    AttributeName=GSI1PK,AttributeType=S \
    AttributeName=GSI1SK,AttributeType=S \
  --key-schema AttributeName=PK,KeyType=HASH AttributeName=SK,KeyType=RANGE \
  --global-secondary-indexes \
    'IndexName=GSI1,KeySchema=[{AttributeName=GSI1PK,KeyType=HASH},{AttributeName=GSI1SK,KeyType=RANGE}],Projection={ProjectionType=ALL}' \
  --billing-mode PAY_PER_REQUEST
```

If the table already exists without the index, add it with `aws dynamodb update-table --global-secondary-index-updates`.

The helper refuses to run if `DYNAMODB_TABLE` does not contain `test`, so the dev table can never be written to. Each test uses unique ids, and the records it creates are **kept** in the test table after the run. Set `CLEANUP_TEST_DB=1` when you do want the tracked items removed instead.

In CI, the `test` job supplies `DYNAMODB_TABLE` as an environment variable from the GitHub `test` environment, so `src/.env.test` is not needed on the runner.

## Commands

```bash
npm run test:unit        # services with mock repos
npm run test:integration # HTTP endpoints against the test table
npm test                 # both suites
npm run typecheck
```

The scripts use `find` to expand test files so they work on Node 20, which does not expand quoted globs passed to `node --test`.
