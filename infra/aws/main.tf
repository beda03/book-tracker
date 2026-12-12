# -----------------------------------------------------------------------------
# AWS STACK (eu-north-1): private S3 bucket for page photos, event-driven Lambda
# (validates the upload + writes a thumbnail), SSM SecureString for the webhook secret, a narrowly-scoped IAM
# user the Azure API uses to presign S3 URLs, and a budget alert.
# Applied BEFORE the Azure stack (the Azure stack reads this stack's outputs).
# -----------------------------------------------------------------------------

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws     = { source = "hashicorp/aws", version = "~> 6.0" }
    random  = { source = "hashicorp/random", version = "~> 3.6" }
    archive = { source = "hashicorp/archive", version = "~> 2.7" }
  }
  # bucket / key / region are passed with -backend-config (see workflows)
  backend "s3" {}
}

provider "aws" {
  region = var.aws_region
  default_tags {
    tags = { project = var.project, managed_by = "terraform", stack = "aws" }
  }
}

data "aws_caller_identity" "current" {}

locals {
  name = "${var.project}-${var.suffix}"
  # Written by infra/azure once the Container App URL is known
  webhook_url_param = "/${var.project}/webhook-url"
}

# ============================ S3 (private) ===================================

resource "aws_s3_bucket" "uploads" {
  bucket        = "${local.name}-uploads"
  force_destroy = true # lets `terraform destroy` clean up after the demo
}

resource "aws_s3_bucket_public_access_block" "uploads" {
  bucket                  = aws_s3_bucket.uploads.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  rule { object_ownership = "BucketOwnerEnforced" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

# Browser uploads go straight to S3 with a presigned PUT URL
resource "aws_s3_bucket_cors_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  cors_rule {
    allowed_methods = ["PUT", "GET"]
    allowed_origins = var.cors_allowed_origins
    allowed_headers = ["content-type"]
    max_age_seconds = 3000
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  rule {
    id     = "abort-incomplete-uploads"
    status = "Enabled"
    filter {}
    abort_incomplete_multipart_upload { days_after_initiation = 1 }
  }
}

# ===================== Webhook secret (SSM SecureString) ======================

resource "random_password" "webhook" {
  length  = 48
  special = false
}

resource "aws_ssm_parameter" "webhook_secret" {
  name        = "/${var.project}/webhook-secret"
  description = "HMAC key shared by the Lambda and the Azure API webhook"
  type        = "SecureString" # encrypted with the AWS-managed KMS key (free)
  value       = random_password.webhook.result
}

# ========================= Lambda (page thumbnail) ===========================

# lambda/page-thumbnail/build is produced by scripts/build-lambda.sh (app.py + Pillow)
data "archive_file" "lambda" {
  type        = "zip"
  source_dir  = "${path.module}/../../lambda/page-thumbnail/build"
  output_path = "${path.module}/build/page-thumbnail.zip"
}

data "aws_iam_policy_document" "lambda_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "lambda" {
  name               = "${local.name}-page-thumbnail"
  assume_role_policy = data.aws_iam_policy_document.lambda_trust.json
}

data "aws_iam_policy_document" "lambda" {
  statement {
    sid       = "ReadAndRejectUploads"
    actions   = ["s3:GetObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.uploads.arn}/uploads/*"]
  }
  statement {
    sid       = "WriteThumbnails"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.uploads.arn}/thumbnails/*"]
  }
  statement {
    sid     = "ReadWebhookSecret"
    actions = ["ssm:GetParameter"]
    resources = [
      aws_ssm_parameter.webhook_secret.arn,
      "arn:aws:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter${local.webhook_url_param}",
    ]
  }
  statement {
    sid       = "Logs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.lambda.arn}:*"]
  }
}

resource "aws_iam_role_policy" "lambda" {
  name   = "page-thumbnail"
  role   = aws_iam_role.lambda.id
  policy = data.aws_iam_policy_document.lambda.json
}

resource "aws_cloudwatch_log_group" "lambda" {
  name              = "/aws/lambda/${local.name}-page-thumbnail"
  retention_in_days = 7
}

resource "aws_lambda_function" "page_thumbnail" {
  function_name    = "${local.name}-page-thumbnail"
  role             = aws_iam_role.lambda.arn
  runtime          = "python3.12"
  handler          = "app.handler"
  filename         = data.archive_file.lambda.output_path
  source_code_hash = data.archive_file.lambda.output_base64sha256
  timeout          = 30
  memory_size      = 512

  environment {
    variables = {
      WEBHOOK_URL_PARAM    = local.webhook_url_param
      WEBHOOK_SECRET_PARAM = aws_ssm_parameter.webhook_secret.name
    }
  }

  depends_on = [aws_cloudwatch_log_group.lambda, aws_iam_role_policy.lambda]
}

# ---- Event trigger: S3 ObjectCreated under uploads/ -> Lambda ---------------

resource "aws_lambda_permission" "s3" {
  statement_id  = "AllowS3Invoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.page_thumbnail.function_name
  principal     = "s3.amazonaws.com"
  source_arn    = aws_s3_bucket.uploads.arn
}

resource "aws_s3_bucket_notification" "uploads" {
  bucket = aws_s3_bucket.uploads.id
  lambda_function {
    lambda_function_arn = aws_lambda_function.page_thumbnail.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "uploads/"
  }
  depends_on = [aws_lambda_permission.s3]
}

# ============ IAM user used by the Azure API to presign S3 URLs ==============
# Its access key is written to Azure Key Vault by the Azure stack; it is never
# stored in code, the repo or plain app settings.

resource "aws_iam_user" "presigner" {
  name = "${local.name}-api-presigner"
}

data "aws_iam_policy_document" "presigner" {
  # The API only presigns uploads (PUT to uploads/) and downloads (GET of photos and thumbnails).
  # Thumbnails are written by the Lambda, so the API key cannot overwrite them.
  statement {
    sid       = "PresignUpload"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.uploads.arn}/uploads/*"]
  }
  statement {
    sid       = "PresignDownload"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.uploads.arn}/uploads/*", "${aws_s3_bucket.uploads.arn}/thumbnails/*"]
  }
}

resource "aws_iam_user_policy" "presigner" {
  name   = "presign-uploads"
  user   = aws_iam_user.presigner.name
  policy = data.aws_iam_policy_document.presigner.json
}

resource "aws_iam_access_key" "presigner" {
  user = aws_iam_user.presigner.name
}

# ================================ Budget =====================================

resource "aws_budgets_budget" "monthly" {
  name         = "${local.name}-monthly"
  budget_type  = "COST"
  limit_amount = "5"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.budget_email]
  }
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.budget_email]
  }
}
