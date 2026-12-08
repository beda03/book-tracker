variable "project" {
  type    = string
  default = "booktracker"
}

variable "suffix" {
  description = "Same short unique suffix used in the bootstrap stack"
  type        = string
}

variable "aws_region" {
  type    = string
  default = "eu-central-1"
}

variable "cors_allowed_origins" {
  description = "Origins allowed to PUT/GET objects with presigned URLs (the Static Web App URL + local dev)"
  type        = list(string)
  default     = ["http://localhost:5173"]
}

variable "budget_email" {
  description = "Where AWS budget alerts are sent"
  type        = string
}
