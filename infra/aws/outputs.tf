output "bucket_name" {
  value = aws_s3_bucket.uploads.bucket
}

output "aws_region" {
  value = var.aws_region
}

output "lambda_name" {
  value = aws_lambda_function.page_thumbnail.function_name
}

output "webhook_url_param" {
  value = local.webhook_url_param
}

# --- consumed by the Azure stack via terraform_remote_state, then stored in Key Vault
output "presigner_access_key_id" {
  value     = aws_iam_access_key.presigner.id
  sensitive = true
}

output "presigner_secret_access_key" {
  value     = aws_iam_access_key.presigner.secret
  sensitive = true
}

output "webhook_secret" {
  value     = random_password.webhook.result
  sensitive = true
}
