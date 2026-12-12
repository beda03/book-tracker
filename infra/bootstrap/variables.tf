variable "project" {
  type    = string
  default = "booktracker"
}

variable "suffix" {
  description = "Short unique lowercase suffix for globally-unique names (e.g. your initials + 2 digits)"
  type        = string
  validation {
    condition     = can(regex("^[a-z0-9]{3,6}$", var.suffix))
    error_message = "suffix must be 3-6 lowercase letters/digits."
  }
}

variable "github_owner" {
  description = "GitHub user or organisation that owns the repo"
  type        = string
}

variable "github_repo" {
  description = "GitHub repository name"
  type        = string
}

variable "azure_subscription_id" {
  type = string
}

variable "azure_location" {
  type    = string
  default = "swedencentral"
}

variable "aws_region" {
  description = "The AWS organisation SCP only allows eu-north-1 (Stockholm)"
  type        = string
  default     = "eu-north-1"
}
