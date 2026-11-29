# ============================================================================
# Outputs: DB Connection (DynamoDB)
# ============================================================================
output "dynamodb_table_name" {
  description = "DynamoDB table name"
  value       = aws_dynamodb_table.items.name
}

output "dynamodb_table_arn" {
  description = "DynamoDB table ARN"
  value       = aws_dynamodb_table.items.arn
}

output "dynamodb_endpoint" {
  description = "DynamoDB endpoint URL"
  value       = "https://dynamodb.${var.aws_region}.amazonaws.com"
}

# ============================================================================
# Outputs: S3 CI/CD
# ============================================================================
output "s3_bucket_name" {
  description = "S3 artifacts bucket name"
  value       = aws_s3_bucket.artifacts.bucket
}

output "s3_bucket_arn" {
  description = "S3 artifacts bucket ARN"
  value       = aws_s3_bucket.artifacts.arn
}

output "s3_bucket_region" {
  description = "S3 bucket region"
  value       = var.aws_region
}

output "s3_endpoint" {
  description = "S3 endpoint URL"
  value       = "https://s3.${var.aws_region}.amazonaws.com"
}

# ============================================================================
# Outputs: Lambda execution role
# ============================================================================
output "lambda_role_name" {
  description = "IAM role assumed by the Serverless-managed Lambda function"
  value       = aws_iam_role.lambda_execution.name
}

output "lambda_role_arn" {
  description = "IAM role ARN passed to Serverless as LAMBDA_ROLE_ARN"
  value       = aws_iam_role.lambda_execution.arn
}

# ============================================================================
# Outputs: IAM Access Keys
# ============================================================================
output "deploy_user_name" {
  description = "IAM deployment user name"
  value       = aws_iam_user.deploy_user.name
}

output "deploy_access_key_id" {
  description = "IAM deployment user access key ID"
  value       = aws_iam_access_key.deploy_user.id
  sensitive   = true
}

output "deploy_secret_access_key" {
  description = "IAM deployment user secret access key"
  value       = aws_iam_access_key.deploy_user.secret
  sensitive   = true
}

output "app_user_name" {
  description = "IAM application user name"
  value       = aws_iam_user.app_user.name
}

output "app_access_key_id" {
  description = "IAM application user access key ID"
  value       = aws_iam_access_key.app_user.id
  sensitive   = true
}

output "app_secret_access_key" {
  description = "IAM application user secret access key"
  value       = aws_iam_access_key.app_user.secret
  sensitive   = true
}

# ============================================================================
# Outputs: API Gateway
# ============================================================================
# The API Gateway URL is managed by serverless.yml. Use `serverless info`.

# ============================================================================
# Outputs: Env file path
# ============================================================================
output "env_file_path" {
  description = "Path to generated .env.dev file"
  value       = local_file.dev_env.filename
}