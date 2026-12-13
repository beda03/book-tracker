# 📚 Book Tracker — a multi-cloud reading tracker (Azure + AWS)

Users sign in with **Microsoft Entra ID**, add the books they are reading, update their
reading progress, and **save passages they liked together with a photo of the page**. The photo
lands in a private **AWS S3** bucket, which **triggers an AWS Lambda** that validates the image,
writes a thumbnail back to S3 and calls back the **Azure API**, which updates the quote in **Cosmos DB**.

> 🎬 **Demo video:** [Watch on Google Drive](https://drive.google.com/file/d/1i7ApNutjewTt6r4e_H_DouxY94qi06Lv/view?usp=sharing) (5 min, English captions, no narration)
> 🌐 **Live URL:** https://stbooktrackerwebbda26.z1.web.core.windows.net/ (destroyed after grading)

---

## Architecture

```mermaid
flowchart LR
  user([Browser])

  subgraph Google
    ga[Google Analytics 4<br/>custom events]
  end

  subgraph Azure [Azure germanywestcentral]
    entra[Microsoft Entra ID<br/>SPA + API app registrations]
    swa[Storage static website<br/>React front end]
    func[Container Apps<br/>Node API container]
    acr[Container Registry]
    cosmos[(Cosmos DB<br/>free tier)]
    kv[Key Vault]
    logs[Log Analytics]
  end

  subgraph AWS [AWS eu-north-1]
    s3[(S3 private bucket<br/>uploads/)]
    lambda[Lambda page-thumbnail<br/>S3 ObjectCreated trigger<br/>Python + Pillow]
    ssm[SSM Parameter Store<br/>SecureString]
  end

  user -- sign-in --> entra
  user -- static files --> swa
  user -- gtag events --> ga
  user -- "REST + Bearer token" --> func
  func -- managed identity --> cosmos
  func -- "read secrets at startup (managed identity)" --> kv
  func -- "presigned PUT/GET URLs" --> s3
  user -- "PUT photo (presigned)" --> s3
  s3 -- "ObjectCreated event" --> lambda
  lambda -- "thumbnails/" --> s3
  lambda -- read HMAC key --> ssm
  lambda -- "HMAC-signed webhook" --> func
  func -.-> logs
  acr -- "image pull (managed identity)" --> func
  lambda -- "read callback URL" --> ssm
```

### Upload flow (cross-cloud, both directions)

1. Front end → **Azure API** `POST /books/{id}/quotes/upload-url` (Entra token validated).
2. API creates a `processing` quote in **Cosmos DB** and returns an **S3 presigned PUT URL** (5 min).
3. Browser uploads the photo **directly to the private S3 bucket** (AWS).
4. `s3:ObjectCreated` **event triggers the Lambda** (not HTTP).
5. Lambda checks the file really is a JPEG/PNG (deletes it otherwise), writes a 480 px
   thumbnail to `thumbnails/`, then calls the Azure webhook
   `POST /api/internal/quotes/processed`, signed with **HMAC-SHA256** + timestamp (replay protection).
6. API verifies the signature and marks the quote `ready` (thumbnail key + image size); the UI polls and shows the thumbnail.

## Which component runs where, and why

> **Azure region:** **germanywestcentral** — the Azure for Students subscription only allows
> germanywestcentral, switzerlandnorth, italynorth, belgiumcentral and denmarkeast.
>
> **Region:** all AWS resources run in **eu-north-1 (Stockholm)** — the AWS account is a member of an
> organisation whose SCP only allows that region. This is also why the Lambda produces thumbnails
> instead of OCR: Amazon Rekognition is not offered in eu-north-1.
>
> **Why Container Apps and not Azure Functions:** the Azure for Students subscription rejects every
> App Service plan ("not allowed to create or update the serverfarm" for Flex Consumption and
> Consumption; no quota for Free F1), in every allowed region. The API therefore runs as a small Node
> container on Azure Container Apps (consumption, scales to zero). The required event-driven
> serverless function is the AWS Lambda. The Container Apps environment is created with `azapi` in
> **WorkloadProfiles** mode (Consumption profile only): by default Azure now creates an *Express*
> environment, which cannot pull private ACR images with a managed identity.

| Component | Cloud | Service | Why |
|---|---|---|---|
| Web interface | Azure | Storage account static website (`$web`) | Static hosting for a few cents; Static Web Apps Free is not offered in the regions our subscription may use |
| Backend API | Azure | Azure Container Apps (Node 22 container, image in Azure Container Registry) | Scales to zero, monthly free grant, managed identity for ACR, Key Vault and Cosmos; Functions plans are blocked on our subscription |
| Database | Azure | Cosmos DB for NoSQL (free tier, 1000 RU/s cap) | Free forever tier; **keyless** — local auth disabled, Entra RBAC only |
| Authentication | Azure | Microsoft Entra ID (SPA + API app registrations, created in `infra/bootstrap`) | Required; API validates v2 access tokens (signature/JWKS, `iss`, `aud`, `exp`, `scp`) |
| Secrets (Azure side) | Azure | Key Vault (RBAC) | App settings only contain `@Microsoft.KeyVault(...)` references |
| Object storage | AWS | S3 (private, Block Public Access, SSE) | Cheap durable storage + native event notifications; only presigned URLs are used |
| Event-driven function | AWS | Lambda (Python 3.12 + Pillow), S3 `ObjectCreated` trigger | Required non-HTTP trigger; validates uploads and produces thumbnails next to the data |
| Secrets (AWS side) | AWS | SSM Parameter Store SecureString | Free (vs. Secrets Manager $0.40/secret/month), KMS-encrypted |
| Analytics | Google | GA4 (gtag.js) | Required; custom events below |
| Observability | Azure | Log Analytics for Container Apps logs (0.5 GB/day cap); CloudWatch for the Lambda | Free 5 GB/month |

**GA4 events:** `login`, `add_book`, `update_progress` (`percent`), **`upload_quote`** (`book_title`, `file_kb`).

## Security & secrets

- **No secrets in code, repo, or plain app settings.**
  - AWS presigner access key + webhook HMAC key → **Azure Key Vault**, read by the API **at startup from Key Vault with its user-assigned managed identity** (`api/src/lib/secrets.js`) and kept only in memory. The Container App configuration holds just the vault URL.
  - Webhook HMAC key on the AWS side → **SSM Parameter Store SecureString**, read by the Lambda's IAM role.
  - Cosmos DB and the container registry use **managed identity** (no connection strings, keys or registry passwords; ACR admin user disabled).
  - The Lambda reads the API callback URL from SSM (`/booktracker/webhook-url`), written by the Azure stack once the Container App exists.
  - The front end is uploaded to the `$web` container with Entra ID auth (`--auth-mode login`) — no storage keys.
- **CI/CD uses OIDC** on both clouds (federated credentials on Azure, IAM OIDC provider + role on AWS); there are **no cloud credentials in GitHub secrets**.
- Every pull request runs **gitleaks** over the full git history.
- Per-user data isolation: Cosmos partition key is the Entra `oid`; every query is scoped to it.
- The presigner IAM user can only `PutObject`/`GetObject` under `uploads/` of one bucket.
- Note: Terraform state contains the generated secrets — both state backends are private, encrypted, versioned and only reachable by the pipeline identity / owners.

## Repository layout

```
frontend/              React + Vite, MSAL.js (Entra sign-in), GA4
api/                   Node 22 API (container): books, quotes, webhook + tests, Dockerfile
lambda/page-thumbnail/ AWS Lambda (Python + Pillow): image validation, thumbnail, signed webhook + tests
infra/bootstrap/       one-time: remote state backends, GitHub OIDC on both clouds, Entra app registrations (local state)
infra/aws/             S3, Lambda, S3 trigger, SSM, IAM, AWS budget       (state: S3)
infra/azure/           website storage, Container Apps + ACR, Cosmos, Key Vault, Log Analytics, Azure budget, SSM callback URL (state: Azure Blob)
scripts/tf.sh          init (remote backend) + validate + plan/apply/destroy
scripts/build-lambda.sh  packages the Lambda with Pillow for the Linux runtime
.github/workflows/     pr.yml (checks + plan), deploy.yml (apply + deploy), destroy.yml (manual)
```

## CI/CD

| Trigger | Workflow | What happens |
|---|---|---|
| Pull request → `main` | `pr.yml` | API lint + tests, front-end build, Lambda tests, gitleaks, `terraform fmt`, `validate`, **`plan` for AWS and Azure posted as a PR comment** |
| Merge / push to `main` | `deploy.yml` | `terraform apply` AWS → Azure, build + push the API image to ACR and roll out a new Container App revision, build + upload front end to the Storage static website |
| Manual | `destroy.yml` | `terraform destroy` Azure → AWS (type `destroy` to confirm) |

## How to deploy

### Prerequisites
Azure subscription (Azure for Students), AWS account, GitHub repo, Terraform ≥ 1.10, Azure CLI, AWS CLI.
**Create a USD 5 budget alert on both accounts first.**

### 1. Bootstrap (once, from a laptop)
```bash
az login && aws configure   # your own admin identities
cd infra/bootstrap
cp terraform.tfvars.example terraform.tfvars   # fill in (git-ignored)
terraform init && terraform apply
terraform output github_variables
```

### 2. GitHub configuration
- **Settings → Secrets and variables → Actions → Variables**: add every key printed by `github_variables`, plus:
  - `BUDGET_EMAIL` — where budget alerts go
  - `GA_MEASUREMENT_ID` — `G-XXXXXXXXXX`
  - `CORS_ALLOWED_ORIGINS` — after the first deploy: `["https://<account>.z1.web.core.windows.net","http://localhost:5173"]`
  - `CREATE_AZURE_BUDGET` — `false` only if your subscription type rejects budgets via API
- **Settings → Environments**: create `production`.
- **Settings → Branches**: protect `main`: require a pull request and the three PR checks (`App build & tests`, `Secret scan (gitleaks)`, `Terraform plan (AWS + Azure)`), no force pushes, no deletion. Required approvals are 0 because this is a one-person project and GitHub does not let you approve your own PR.

### 3. First deploy
Push to `main` (or run **Deploy** manually). The workflow summary shows the site URL.
Then (a) set `CORS_ALLOWED_ORIGINS` with that URL and re-run **Deploy** so S3 accepts browser uploads, and
(b) add the URL (with a trailing `/`) to `spa_redirect_uris` in `infra/bootstrap/terraform.tfvars` and run
`terraform apply` there so Entra ID accepts the sign-in redirect.

### 4. Normal flow
Branch → PR (checks + plan comment) → merge → automatic deploy.

### Local development
```bash
cd api && cp .env.example .env && npm i && npm start   # http://localhost:8080
cd frontend && cp .env.example .env.local && npm i && npm run dev   # http://localhost:5173
```
(`.env` and `.env.local` are git-ignored.)

To preview the UI without Azure/AWS, run the frontend with an in-memory demo backend
(add `?signedout` to the URL to see the sign-in page):
```bash
cd frontend && VITE_DEMO=1 npm run dev
```

## Resources created manually (not by the app stacks)

| Resource | Why it is manual |
|---|---|
| Azure + AWS accounts, budget alerts | Must exist before anything else (the assignment requires the alert first). The AWS budget is *also* in Terraform; the Azure one is not, because Azure for Students rejects budgets created through the API (`CREATE_AZURE_BUDGET=false`), so it was made in the portal on the billing account. |
| `infra/bootstrap` (state storage account + S3 state bucket, GitHub OIDC app/federated credentials, AWS OIDC provider + role) | Chicken-and-egg: the pipeline needs these to authenticate and to store state. Still written in Terraform (local state), applied once by hand. |
| Entra ID app registrations (SPA + API) — in `infra/bootstrap` | The subscription lives in the university tenant. Students may create app registrations, but cannot grant the tenant-admin consent the pipeline would need to manage them, so they are created by the student in bootstrap. |
| GA4 property + web stream | Google Analytics has no Terraform support in our scope. |
| GitHub repo variables, `production` environment, branch protection on `main` | Repository settings, not managed by Terraform in this project. |

## Cost

| Service | Pricing model | Expected cost |
|---|---|---|
| Storage static website | per GB stored / transferred | < $0.05 |
| Azure Container Apps (consumption, scale to zero) | Free monthly grant (180k vCPU-s, 360k GiB-s, 2M requests) | $0 |
| Azure Container Registry Basic | ~$0.167 / day | ~ $5 / month if kept; ~$0.50 for the few days of the project |
| Cosmos DB | Free tier 1000 RU/s + 25 GB, capped at 1000 RU/s | $0 |
| Key Vault | $0.03 / 10k operations | < $0.01 |
| Log Analytics | 5 GB/month free, 0.5 GB/day cap | $0 |
| Storage accounts (website + tfstate) | per GB / operation | ~ $0.05 |
| S3 (uploads + tfstate) | per GB / request | < $0.05 |
| Lambda | 1M requests/month free | $0 |
| SSM Parameter Store (standard) | free | $0 |
| **Total** | | **~ $5 / month if left running, < $1 for the project period; destroyed after the demo (well under the $30 limit)** |

### Actual cost and budget alerts

Both accounts have a USD 5 monthly budget with e-mail alerts (80 % actual, 100 % forecast).
Actual spend so far (13 Dec 2026): **$0.00 on Azure, $0.00 on AWS**.

**Azure** — budget `monthly-5usd` on the billing account:

![Azure budget: 0.00 USD spent of 5.00 USD](docs/budget-azure.png)

**AWS** — month-to-date cost on the billing page (all usage is covered by the free tier). The account has two
USD 5 budgets with e-mail alerts: `monthly-5usd` (made first, in the console) and `booktracker-bda26-monthly`
(from Terraform, `infra/aws`).

![AWS billing: 0.00 USD month to date](docs/cost-aws.png)

## Contributions

Single-person project: **Bedia Ayseki** designed and built everything (Azure and AWS infrastructure,
API, Lambda, front end, GA4, CI/CD, README and the demo video).

## What we would improve

- Replace the AWS presigner access key with **keyless federation** (Azure managed identity → AWS `AssumeRoleWithWebIdentity`).
- Least-privilege IAM policy for the GitHub deploy role instead of `AdministratorAccess`.
- OCR of the page photo (Rekognition/Textract) once a region offering it is allowed; dead-letter queue for failed events.
- Rate limiting on the API, and required reviews on `main` once there is a second maintainer.
- Staging environment with its own state and manual approval before production.
- Custom domain + CDN/Front Door with CSP headers in front of the static website.

## Clean-up

Run **Actions → Destroy (manual)** (type `destroy`), then optionally `terraform destroy` in `infra/bootstrap`.
