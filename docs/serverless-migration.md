# Terraform -> Serverless handover

`serverless.yml` now owns:

- the Lambda function
- the dependency layer
- API Gateway routes, deployment, stage, and invoke permission

Terraform still owns:

- the S3 artifacts bucket (Serverless uses it as its deployment bucket)
- the DynamoDB table
- the Lambda execution role
- IAM users and access keys

## First deploy after this change

The Terraform config no longer declares the Lambda, API Gateway, or SSM deploy-key
parameters, so the next `terraform apply` will destroy them. That is intentional
for this dev setup. Run it **before** the first Serverless deploy:

```bash
cd iac/dev
terraform plan
terraform apply
cd ../..
pnpm deploy:lambda
pnpm exec serverless info
```

Do not run `terraform state rm` for these resources first. If you remove them from
state without destroying them, the Serverless deploy will fail because the Lambda
and API Gateway names are still taken.

The API Gateway URL will change. Update any clients or `src/.env.dev` values that
depend on `API_INVOKE_URL`.

For a no-downtime production migration, import the existing Lambda and API
Gateway into the Serverless CloudFormation stack instead of recreating them.

## Repository variables

Required:

- `S3_BUCKET`
- `LAMBDA_FUNCTION_NAME`

Optional:

- `AWS_REGION` (default `ap-southeast-2`)
- `STAGE` (default `dev`)
- `RESOURCE_PREFIX` (default `${LAMBDA_FUNCTION_NAME%-lambda}`)
- `LAMBDA_LAYER_NAME` (default `${RESOURCE_PREFIX}-deps`)

Secrets:

- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`

The workflow derives `DYNAMODB_TABLE` as `${RESOURCE_PREFIX}-items` and
`LAMBDA_ROLE_ARN` as the Terraform-created `${RESOURCE_PREFIX}-lambda-execution`
role in the caller's account.
