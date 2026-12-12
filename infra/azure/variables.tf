variable "project" {
  type    = string
  default = "booktracker"
}

variable "suffix" {
  description = "Same short unique suffix used in the other stacks"
  type        = string
}

variable "location" {
  description = "Azure for Students only allows: germanywestcentral, switzerlandnorth, italynorth, belgiumcentral, denmarkeast"
  type        = string
  default     = "germanywestcentral"
}

variable "api_client_id" {
  description = "Client ID of the API app registration (output of infra/bootstrap)"
  type        = string
}

variable "aws_state_bucket" {
  description = "S3 bucket holding the AWS stack state (from bootstrap)"
  type        = string
}

variable "aws_region" {
  type    = string
  default = "eu-north-1"
}

variable "budget_email" {
  type = string
}

variable "create_budget" {
  description = "Some offers (e.g. certain student/sponsored subscriptions) do not support budgets via API - set false then and create it in the portal"
  type        = bool
  default     = true
}
