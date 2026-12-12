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
  description = "Azure for Students only allows: germanywestcentral, switzerlandnorth, italynorth, belgiumcentral, denmarkeast"
  type        = string
  default     = "germanywestcentral"
}

variable "spa_redirect_uris" {
  description = "Sign-in redirect URIs of the front end. After the first deploy add the website URL (with trailing slash) and re-apply."
  type        = list(string)
  default     = ["http://localhost:5173/"]
}

variable "aws_region" {
  description = "The AWS organisation SCP only allows eu-north-1 (Stockholm)"
  type        = string
  default     = "eu-north-1"
}

variable "github_sub_prefix" {
  description = "GitHub OIDC subject prefix. Empty = repo:<owner>/<repo>. For repos with immutable subjects, see: gh api repos/<owner>/<repo>/actions/oidc/customization/sub"
  type        = string
  default     = ""
}
