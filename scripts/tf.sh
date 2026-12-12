#!/usr/bin/env bash
# Usage: scripts/tf.sh <aws|azure> <plan|apply|destroy>
# Runs terraform init (remote state) + validate + the requested action.
# Cloud auth comes from OIDC env vars set by the workflow (no stored keys).
set -euo pipefail

stack="$1"
action="$2"
dir="infra/$stack"

# Optional list variable passed as a JSON string, e.g. ["https://x.z1.web.core.windows.net","http://localhost:5173"]
if [ -n "${CORS_ALLOWED_ORIGINS:-}" ]; then
  export TF_VAR_cors_allowed_origins="$CORS_ALLOWED_ORIGINS"
fi

case "$stack" in
  aws)
    "$(dirname "$0")/build-lambda.sh"
    terraform -chdir="$dir" init -input=false \
      -backend-config="bucket=$TF_STATE_BUCKET" \
      -backend-config="key=aws/terraform.tfstate" \
      -backend-config="region=$AWS_REGION" \
      -backend-config="use_lockfile=true"
    ;;
  azure)
    terraform -chdir="$dir" init -input=false \
      -backend-config="resource_group_name=$TF_STATE_RG" \
      -backend-config="storage_account_name=$TF_STATE_SA" \
      -backend-config="container_name=tfstate" \
      -backend-config="key=azure.terraform.tfstate" \
      -backend-config="use_oidc=true" \
      -backend-config="use_azuread_auth=true"
    ;;
  *) echo "unknown stack $stack" >&2; exit 1 ;;
esac

terraform -chdir="$dir" validate -no-color

case "$action" in
  plan)
    terraform -chdir="$dir" plan -input=false -no-color -lock-timeout=5m -out=tfplan
    terraform -chdir="$dir" show -no-color tfplan > "$dir/plan.txt"
    ;;
  apply)   terraform -chdir="$dir" apply -input=false -auto-approve -lock-timeout=5m ;;
  destroy) terraform -chdir="$dir" destroy -input=false -auto-approve -lock-timeout=5m ;;
  *) echo "unknown action $action" >&2; exit 1 ;;
esac
