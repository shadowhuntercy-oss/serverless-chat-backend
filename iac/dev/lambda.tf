# Lambda, its dependency layer, and API Gateway are managed by serverless.yml.
#
# Terraform keeps ownership of the supporting infrastructure:
# - S3 artifacts bucket (Serverless uses it as its deployment bucket)
# - DynamoDB table
# - IAM execution role assumed by the Serverless-managed function
