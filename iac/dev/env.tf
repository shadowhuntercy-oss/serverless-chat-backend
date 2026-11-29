variable "aws_profile" {
  description = "AWS CLI profile name"
  type        = string
  default     = "default"
}

resource "local_file" "dev_env" {
  filename = "${path.module}/../../src/.env.dev"
  content = templatefile("${path.module}/templates/env.tftpl", {
    aws_region               = var.aws_region
    aws_profile              = var.aws_profile
    table_name               = aws_dynamodb_table.items.name
    table_arn                = aws_dynamodb_table.items.arn
    bucket_name              = aws_s3_bucket.artifacts.bucket
    bucket_arn               = aws_s3_bucket.artifacts.arn
    deploy_access_key_id     = aws_iam_access_key.deploy_user.id
    deploy_secret_access_key = aws_iam_access_key.deploy_user.secret
    app_access_key_id        = aws_iam_access_key.app_user.id
    app_secret_access_key    = aws_iam_access_key.app_user.secret
  })
  file_permission = "0600"
}