variable "project" {
  type    = string
  default = "booktracker"
}

variable "suffix" {
  description = "Same short unique suffix used in the other stacks"
  type        = string
}

variable "location" {
  description = "Region for everything except the Static Web App (must allow Flex Consumption + Cosmos free tier for your subscription)"
  type        = string
  default     = "swedencentral"
}

variable "swa_location" {
  description = "Static Web Apps Free is only available in some regions"
  type        = string
  default     = "westeurope"
}

variable "aws_state_bucket" {
  description = "S3 bucket holding the AWS stack state (from bootstrap)"
  type        = string
}

variable "aws_region" {
  type    = string
  default = "eu-central-1"
}

variable "budget_email" {
  type = string
}

variable "create_budget" {
  description = "Some offers (e.g. certain student/sponsored subscriptions) do not support budgets via API - set false then and create it in the portal"
  type        = bool
  default     = true
}
