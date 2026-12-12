# Demo video script (target ~9 minutes, max 10)

Before recording:
- Open these tabs, already signed in: the live site, GitHub repo (README), Azure Portal (`rg-booktracker-bda26`), AWS Console (eu-north-1), GA4 Realtime, AWS Cost Explorer, Azure Cost Management.
- Prepare a small branch with a harmless change (e.g. a README line) and open a PR **10 minutes before recording**, so the checks and the terraform plan comment are already there.
- Have one page photo (JPEG/PNG, < 5 MB) on the desktop.
- Use only your own data. No other people's names or photos on screen.
- Close notifications. Never show `terraform.tfvars`, `aws configure`, or Key Vault secret **values**.

---

## 0:00–0:40 Intro
**Show:** README top.
**Say:** "This is Okuma Takipçisi, a reading tracker. Users sign in with Microsoft, add books, track progress and upload page photos. It runs on two clouds: Azure for the web app, API and database, AWS for private file storage and event-driven image processing. Everything is created with Terraform and deployed by GitHub Actions. This is a single-person project."

## 0:40–2:00 Architecture
**Show:** the Mermaid diagram in the README.
**Say:**
- "Azure, germanywestcentral: the front end is a Storage static website, the API is a Node container on Azure Container Apps, data is in Cosmos DB free tier, secrets are in Key Vault, logs in Log Analytics. My student subscription blocks all Azure Functions plans, so the serverless part is the AWS Lambda."
- "AWS, eu-north-1: a private S3 bucket and a Lambda function triggered by the S3 upload event, not by HTTP."
- "How the clouds talk: the Azure API creates a short-lived presigned S3 URL, the browser uploads the photo directly to S3, S3 triggers the Lambda, the Lambda makes a thumbnail and calls back the Azure API with an HMAC-signed webhook."
- "Why this split: Azure gives free Entra ID sign-in and a free Cosmos tier; AWS gives a simple event-driven pipeline on S3. Both regions are forced by my account policies, as explained in the README."

## 2:00–4:30 Live app
**Show:** the live site.
1. Click **Sign in** → Microsoft login with the school account. "The backend validates the Entra ID token: issuer, audience, scope and signature via JWKS."
2. **Add a book** (title, author, total pages).
3. **Update progress** (e.g. page 40). "Saved in Cosmos DB, partitioned by user id."
4. Open the book → **upload the page photo** with a short passage text.
   - "Generating thumbnail…" appears, then the thumbnail. "That was S3 → Lambda → webhook back to Azure."
   - Click the thumbnail to open the full image. "Both links are presigned and expire. The bucket itself is private."
5. Switch to **GA4 → Realtime**: show the events `login`, `add_book`, `update_progress`, `upload_quote`. "`upload_quote` and `add_book` are custom events."

## 4:30–6:00 Behind the scenes
- **AWS S3** bucket `booktracker-bda26-uploads` → Permissions: "Block all public access is on." Show `uploads/` and `thumbnails/` folders.
- **AWS Lambda** `booktracker-bda26-page-thumbnail` → Configuration → Triggers: "S3 ObjectCreated on prefix uploads/." Monitor → CloudWatch logs: show the run that just happened.
- **Azure Key Vault** `kv-booktracker-bda26` → Secrets list (names only): "The AWS presign key and webhook secret live here."
- **Container App** `ca-booktracker-bda26-api` → Secrets: "Secrets are Key Vault references, not values. The image comes from ACR and Cosmos is reached with a managed identity, no keys at all."

## 6:00–8:00 Infrastructure as code and CI/CD
- **Repo:** show `infra/bootstrap`, `infra/aws`, `infra/azure`. "Remote state: S3 for AWS, Azure Blob for Azure. Bootstrap creates the state stores and the OIDC trust; it is the only part run by hand, and the README lists it."
- **Pull request:** show the checks (tests, front-end build, Lambda tests, secret scan) and the **terraform plan comment**. "PRs run checks and plan for both clouds."
- **Actions → Deploy:** show a green run. "Merging to main applies both stacks and deploys the API and the website. GitHub logs in to AWS and Azure with OIDC, so there are no cloud keys stored in GitHub." Optionally show the Variables page: only IDs, no secrets.
- (If time) merge the PR live and show the deploy starting.

## 8:00–9:00 Cost and wrap-up
- **AWS Budgets** and **Azure budget**: "$5 monthly budget with email alerts on both accounts."
- **Cost Explorer / Cost Management:** "Actual cost so far: ~$0, well under the $30 limit." The estimate table is in the README.
- **Say:** "After the demo, everything is removed with the destroy workflow. Possible improvements: keyless AWS access from Azure, least-privilege deploy roles, a staging environment. Thanks for watching."
