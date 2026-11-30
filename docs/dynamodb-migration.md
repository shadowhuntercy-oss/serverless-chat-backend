# DynamoDB single-table migration

The application now expects a table with `PK` (HASH), `SK` (RANGE), and one
overloaded GSI `GSI1` (`GSI1PK` / `GSI1SK`, projection `ALL`). The deployed dev
table `serverless-dev-items` still has `hash_key = "id"`, so Terraform must
replace it before the new code can run against dev.

## State cleanup (already done)

`iac/dev/terraform.tfstate` contained 14 resources left over from before the
Serverless migration (API Gateway deployment/integrations/methods/stage,
Lambda function and permission, bootstrap S3 object, three SSM parameters).
They are no longer in configuration, and their destroy graph formed a cycle
with the DynamoDB replacement. They were removed from state with `terraform
state rm` (the resources themselves were **not** deleted from AWS). Terraform
created a timestamped state backup, and a pre-clean copy was also saved at
`/tmp/opencode/terraform.tfstate.pre-clean`.

After cleanup, `terraform plan` is cycle-free:

```text
Plan: 2 to add, 1 to change, 1 to destroy
```

The single destroy is the old `serverless-dev-items` table.

## Path A — dev table is empty (current situation)

`serverless-dev-items` currently reports `ItemCount = 0`, so there is no data
to preserve:

```bash
aws dynamodb describe-table --table-name serverless-dev-items \
  --region ap-southeast-2 --query Table.ItemCount --output text
```

You can therefore apply the replacement directly:

```bash
cd iac/dev
terraform apply
cd ../..
pnpm seed   # optional: restore sample users/channels/conversations/messages
```

The apply also updates the Lambda DynamoDB IAM policy and regenerates
`src/.env.dev`. Deploy the Lambda afterwards so it picks up the regenerated
environment file.

## Path B — non-empty table (safe backfill)

For an environment that has data, do **not** apply the in-place replacement.
Use a new physical table and backfill:

1. Create the new table (example for dev):

   ```bash
   aws dynamodb create-table \
     --table-name serverless-dev-items-v2 \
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

2. Preview the mapping (no writes):

   ```bash
   SOURCE_DYNAMODB_TABLE=serverless-dev-items \
   TARGET_DYNAMODB_TABLE=serverless-dev-items-v2 \
   pnpm migrate:db
   ```

3. Backfill:

   ```bash
   SOURCE_DYNAMODB_TABLE=serverless-dev-items \
   TARGET_DYNAMODB_TABLE=serverless-dev-items-v2 \
   pnpm migrate:db:apply
   ```

   The script maps users, conversations, messages and channels to the new
   entity keys, GSI1 link/listing items, conditional email/username lookup
   items, and one `UNREAD#<userId>` counter per conversation participant (seeded
   from the legacy `unreadMessage` map). The target table should be empty.

4. Verify counts and a few queries:

   ```bash
   aws dynamodb describe-table --table-name serverless-dev-items-v2 \
     --region ap-southeast-2 --query Table.ItemCount --output text

   aws dynamodb query --table-name serverless-dev-items-v2 \
     --region ap-southeast-2 \
     --index-name GSI1 \
     --key-condition-expression 'GSI1PK = :pk' \
     --expression-attribute-values '{":pk":{"S":"CONVLIST#ALL"}}'
   ```

5. Cut over:

   - Set `DYNAMODB_TABLE=serverless-dev-items-v2` in the GitHub `deploy`
     environment (CI otherwise defaults to `${RESOURCE_PREFIX}-items`).
   - Redeploy the Lambda with `pnpm deploy:lambda`.
   - Smoke-test the HTTP endpoints. Keep the old table untouched for rollback.

6. Reconcile Terraform:

   ```bash
   cd iac/dev
   terraform state rm aws_dynamodb_table.items
   # change `name` in dynamodb.tf to "serverless-dev-items-v2"
   terraform import aws_dynamodb_table.items serverless-dev-items-v2
   terraform plan   # expect no table replacement
   ```

   Once the new table is verified, delete the old `serverless-dev-items`
   manually.

Rollback at any point before step 6 is just pointing `DYNAMODB_TABLE` back to
the old table and redeploying the Lambda.
