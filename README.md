# Serverless TypeScript API

Fastify API running on AWS Lambda with DynamoDB, JWT auth, DynamoDB transactions, and Pusher Channels realtime events.

## Stack

- **Runtime:** Node.js 20 (matches `serverless.yml`)
- **Framework:** Fastify 5, `@fastify/aws-lambda`
- **Language:** TypeScript (strict mode)
- **Database:** DynamoDB single-table design using `PK` / `SK` string keys plus one overloaded `GSI1` for secondary access patterns
- **Auth:** JWT with `jose`
- **Validation:** Zod DTOs
- **Realtime:** Pusher Channels via `pusher`
- **Infra:** Terraform (`iac/dev`) + Serverless Framework (`serverless.yml`)
- **Tests:** Node's built-in test runner + Supertest

## Project layout

```text
src/
  api/                  # Controllers, routes, DTOs, Swagger docs
    auth/
    conversation/
    health/
    message/
    user/
  clients/realtime/     # Pusher adapter, RealtimePort, mock, TOPIC enum
  db/                   # DynamoDB client and transaction unit-of-work
  models/               # Zod schemas and inferred domain types
  repositories/         # Repo ports, DynamoDB implementations, in-memory mocks
  scripts/              # Seed script
  services/             # Domain use-cases (auth, conversations, messages, users)
  types/                # Ambient TS declarations
  env.ts                # Loads src/.env.dev before modules read process.env
  server.ts             # Fastify instance, dependency wiring, all routes, local server helper
  handler.ts            # Lambda handler using server.getServer()
  .env.dev              # Dev config (gitignored)
  .env.test             # Test config (gitignored)
test/
  unit/                 # Service/client tests using mocks
  integration/http/     # HTTP tests with real repos against the test table
  helpers/              # Fixtures, fake transaction, DynamoDB cleanup
  README.md             # Test-specific setup and conventions
iac/dev/                # Terraform for DynamoDB, IAM, S3, API Gateway inputs
scripts/zip.py          # Zip helper used by build scripts
```

## Prerequisites

- Node.js 20+
- `pnpm` (or npm; `pnpm-lock.yaml` is committed)
- AWS CLI with the profile referenced by `AWS_PROFILE`
- Terraform, if you want to create/update infrastructure from `iac/dev`
- Python 3, for the zip scripts
- A DynamoDB test table named `serverless-test-items` in `ap-southeast-2` with `PK`/`SK` string keys and the `GSI1` index described below

Install dependencies:

```bash
pnpm install
```

## Configuration

Two env files are used:

- `src/.env.dev` — loaded explicitly by `src/server.ts` for local/dev runs
- `src/.env.test` — loaded with `override: true` by the HTTP integration test helper

Neither file is committed (`.env.*` is in `.gitignore`). Fill them with your own values.

Key groups:

```text
AWS_REGION, REGION, AWS_PROFILE
DYNAMODB_TABLE, DYNAMODB_TABLE_ARN, DYNAMODB_ENDPOINT, DB_TYPE
S3_BUCKET_NAME, S3_BUCKET_ARN, S3_BUCKET_REGION, S3_ENDPOINT
JWT_SECRET
PUSHER_APP_ID, PUSHER_KEY, PUSHER_SECRET, PUSHER_CLUSTER
```

Pusher notes:

- Leave the `PUSHER_*` variables unset to disable realtime publishing.
- Choose a Pusher cluster based on where your users are, not your AWS region. For Malaysia, `ap1` (Singapore) is the usual choice.
- Use the same cluster value in your client (`pusher-js`) and on the server.

Never paste real secrets into source code or commit env files. Rotate any credential that has been shared.

## Running locally

```bash
npm run dev        # starts Fastify on http://localhost:3000
npm run typecheck  # tsc --noEmit
npm run build      # compile to dist/
npm run seed       # seed sample users/channels/conversations/messages into the dev table
```

The production Lambda entry point is `dist/handler.handler`.

## API

Routes registered by `src/server.ts`:

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Register a user |
| `POST` | `/auth/login` | Public | Login and receive a JWT |
| `GET` | `/health` | Public | Health check |
| `GET` | `/users` | Public | List users with optional `?username=&limit=&offset=` |
| `GET` | `/conversations` | Bearer | List conversations, optionally `?channelId=` |
| `GET` | `/conversations/:id` | Bearer | Get one conversation |
| `POST` | `/conversations` | Bearer | Create a conversation; the creator is the authenticated user |
| `GET` | `/users/:userId/conversations` | Bearer | List conversations for a user |
| `GET` | `/conversations/:id/messages` | Bearer | List messages, newest first |
| `POST` | `/conversations/:id/messages` | Bearer | Send a message |
| `POST` | `/messages/bulk` | Bearer | Send queued offline messages in compose-time order (max 25) |
| `POST` | `/conversations/:id/read` | Bearer | Reset the authenticated user's unread counter |

All route modules are registered in `src/server.ts`. The HTTP integration test app in `test/integration/helpers/http-app.ts` registers the same routes with mock realtime publishing.

Swagger schemas are defined in each route folder as `*.swagger.ts`. No Swagger UI is mounted yet.

### Auth

Register:

```bash
curl -X POST http://localhost:3000/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"username":"alice","email":"alice@example.com","password":"secret123"}'
```

Login:

```bash
curl -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"alice@example.com","password":"secret123"}'
```

Use the returned token as `Authorization: Bearer <token>` on protected routes.

### Conversations

Create:

```bash
curl -X POST http://localhost:3000/conversations \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <token>' \
  -d '{"channelId":"c1","participantIds":["u1","u2"]}'
```

A conversation stores:

```ts
{
  channelId: string
  participants: string[]
  participantNames: string[]
  lastMessage: string
  unreadMessage: Record<string, number> // userId -> count
  createdAt: string
}
```

New conversations start with `lastMessage: ""`, zero unread counts for each participant, and names resolved from the users' `username` values. Older rows without these fields are defaulted on read.

### DynamoDB key design

All entities live in one table with `PK` (HASH) and `SK` (RANGE). Point reads use exact keys:

| Entity | PK | SK |
| --- | --- | --- |
| User | `USER#<id>` | `USER#<id>` |
| Conversation | `CONVERSATION#<id>` | `CONVERSATION#<id>` |
| Message | `CONVERSATION#<id>` | `MESSAGE#<id>` |

One overloaded GSI (`GSI1PK` / `GSI1SK`, projection `ALL`) serves every non-key access pattern:

| Access pattern | GSI1PK | GSI1SK |
| --- | --- | --- |
| User by username | `USERNAME#<username>` | `USER#<id>` |
| All users | `USERLIST#ALL` | `<createdAt>#USER#<id>` |
| Conversations by channel | `CHANNEL#<channelId>` | `<createdAt>#CONVERSATION#<id>` |
| Conversations by participant | `PARTICIPANT#<userId>` | `<createdAt>#CONVERSATION#<id>` |
| All conversations | `CONVLIST#ALL` | `<createdAt>#CONVERSATION#<id>` |
| Messages by conversation | `MESSAGES#<conversationId>` | `<createdAt>#MESSAGE#<id>` |

Conversations write small `LINK#...` items into the same partition as the conversation, each carrying one GSI1 key; list queries read those links and then `BatchGet` the conversation items. User registration also writes conditional `EMAIL#<email>` / `USERNAME#<username>` lookup items so uniqueness is enforced by DynamoDB, not just by a check-then-write in the service. All list/lookup paths use `Query`/`GetItem`; there are no production table scans.

Unread counts use one counter item per user in the conversation partition: `PK = CONVERSATION#<id>`, `SK = UNREAD#<userId>`, numeric attribute `count`. Sending enqueues `ADD count :one` for every participant except the sender, so concurrent sends cannot lose increments. The API still returns an `unreadMessage` map: `ConversationService` reads the counter items with `Query(SK begins_with "UNREAD#")` and overlays them on the legacy conversation field as a fallback.

Changing the base key schema of an existing table requires creating a new table and migrating/backfilling the GSI and lookup items — Terraform will show a replacement if the deployed dev table still uses `hash_key = "id"`. The stale API Gateway/Lambda resources left over from the Serverless migration have been removed from Terraform state, so `terraform plan` is now cycle-free. See [`docs/dynamodb-migration.md`](docs/dynamodb-migration.md) before applying the table replacement; it documents both the empty-dev-table path and the backfill path for non-empty environments.

### Messages and realtime

Send:

```bash
curl -X POST http://localhost:3000/conversations/<conversationId>/messages \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <token>' \
  -d '{"content":"hello"}'
```

The sender is always the `userID` claim in the Bearer token; a body `senderId` is ignored, so a client cannot spoof who is excluded from unread counts.

`POST /conversations/:id/messages` uses a controller-managed unit of work:

1. `MessageController` reads the sender from `request.user` and calls `beginTransaction()`.
2. `MessageService` validates the conversation and enqueues: put the message, update the conversation's `lastMessage`/`lastMessageId`/`updatedAt`, and `ADD` one to each non-sender's unread counter item.
3. The controller calls `commit()`; all writes succeed or fail together via DynamoDB `TransactWriteCommand`.
4. After commit, a `TOPIC.PRIVATE_MESSAGE` event is published through `RealtimePort` to each non-sender participant's userId channel.

The event payload contains `conversationId`, `messageId`, `senderId`, `content`, and `createdAt`. Realtime delivery is a post-commit side effect, so a Pusher outage does not roll back a stored message.

Mark read:

```bash
curl -X POST http://localhost:3000/conversations/<conversationId>/read \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <token>' \
  -d '{"lastReadAt":"2026-01-02T03:04:05.000Z"}'
```

`lastReadAt` is the timestamp of the newest message the client has rendered; omit it to treat everything up to the request time as read. The authenticated user must be a participant, and the response is `{ "conversationId": "...", "unread": 0 }`.

The unread counter is not blindly zeroed. `ConversationRepository.markRead` writes the remaining count in a transaction that also condition-checks the conversation's `lastMessageId` snapshot. The ID is unique per send, so two messages in the same millisecond still invalidate the snapshot. If a send commits between the client's read position and this write, the condition fails, `MessageService` reloads the conversation/messages, and only messages after `lastReadAt` stay unread. This prevents a concurrent send from being lost during the reset.

Each counter also stores a `lastReadAt` watermark. The counter update is conditional on the stored watermark being older than the incoming `lastReadAt`, so two mark-read requests that finish out of order are monotonic: an in-flight older request returns the already-current count instead of moving the read position backwards and resurrecting messages the user has seen.

When `POST /conversations` succeeds, a `TOPIC.PRIVATE_CONVERSATION` event is published to every other participant's userId channel with the created conversation response. The creator is excluded because the API response already adds it locally. Connected clients use the event to append the new conversation to their list immediately. Like message events, this is a post-create side effect and a realtime outage does not fail the request.

## Testing

See [`test/README.md`](test/README.md) for full details.

```bash
npm run test:unit        # services/clients with mock repos, no AWS access
npm run test:integration # HTTP tests with real repos against the test table
npm test                 # both suites
npm run test:watch       # watch unit tests
```

Integration tests:

- use `src/.env.test` and require `DYNAMODB_TABLE` to contain `test`
- inject `RealtimeClientMock`, so no Pusher network calls are made
- keep records in the test table after each run by design
- delete tracked records only when `CLEANUP_TEST_DB=1`

Create the test table once if it does not exist:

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

All HTTP tests use the shared Supertest helper at `test/integration/helpers/request.ts`.

## Build and deploy

```bash
npm run build:app          # clean and compile dist/
npm run build:deps         # build .artifacts/layer/nodejs for the Lambda layer
npm run zip:app            # .artifacts/app.zip
npm run zip:package        # package.zip containing the prod layer
npm run package:serverless # serverless package
npm run deploy:lambda      # serverless deploy
```

`serverless.yml` expects these environment variables at deploy time:

```text
AWS_REGION
STAGE
S3_BUCKET
LAMBDA_ROLE_ARN
DYNAMODB_TABLE
LAMBDA_LAYER_NAME
LAMBDA_FUNCTION_NAME
JWT_SECRET
PUSHER_APP_ID      # optional
PUSHER_KEY         # optional
PUSHER_SECRET      # optional
PUSHER_CLUSTER     # optional, defaults to ap1
```

JWT is required by the deployed API. The Pusher variables are optional; if they are absent, realtime publishing is disabled.

## CI/CD

`.github/workflows/deploy.yml` has two jobs:

- `test` runs in the GitHub environment `test`. It reads `DYNAMODB_TABLE` and AWS credentials from that environment (or repo-level values if environment values are not set), then runs unit and HTTP integration tests. AWS credentials are configured **before** the integration tests.
- `deploy` runs in the GitHub environment `dev` after `test` passes. It reads deploy credentials, Lambda/S3 variables, `JWT_SECRET`, and Pusher secrets, then deploys with Serverless Framework.

Repository-level secrets/variables are visible to both jobs. Environment-level values with the same name override them.

Terraform state and config live in `iac/dev`. Terraform outputs provide the DynamoDB table, S3 bucket, IAM role ARN, and IAM credentials used to populate `src/.env.dev`.

`dist/` and `.artifacts/` are generated output and are ignored by Git.
