# Demo video script (~9 minutes, max 10)

One continuous flow: open the tabs below **in this order, left to right**, and move one tab to the right at each step.
Use Chrome or Claude's browser pane, **not Safari** (Safari blocks Google Analytics, so the GA4 step would show nothing).

## Before recording

**Tabs, in order:**

| # | Tab | Exact page |
|---|---|---|
| 1 | GitHub | Repo home, README scrolled to the top |
| 2 | Live site | https://stbooktrackerwebbda26.z1.web.core.windows.net/ — **signed out** (you sign in on camera) |
| 3 | GA4 | Reports → Realtime overview |
| 4 | AWS S3 | Bucket `booktracker-bda26-uploads` → Objects |
| 5 | AWS Lambda | Function `booktracker-bda26-page-thumbnail` → Monitor → View CloudWatch logs (latest log stream) |
| 6 | Azure Portal | Resource group `rg-booktracker-bda26` → Overview (resource list) |
| 7 | Azure Portal | Key Vault `kv-booktracker-bda26` → Objects → Secrets |
| 8 | Azure Portal | Container App `ca-booktracker-bda26-api` → Application → Containers → Environment variables |
| 9 | GitHub | An open PR (prepared 10 min before) → Conversation tab, scrolled to the terraform plan comment |
| 10 | GitHub | Actions → Deploy → the latest green run |
| 11 | AWS | Billing and Cost Management → Budgets |
| 12 | Azure Portal | Cost Management → Budgets → `monthly-5usd` |

**Also:**
- On the desktop: one page photo (JPG or PNG, under 5 MB).
- The PR for tab 9: a branch with a harmless change (for example one README line). Open it **10 minutes before recording** so the checks and the terraform plan comment are already there.
- Close notifications. Never show `terraform.tfvars`, `aws configure`, Key Vault secret **values**, or card details.
- Only your own data on screen.

---

## 0:00–0:40 · Tab 1 — Intro (README top)
"This is Bedi's Library, a reading tracker. You sign in with Microsoft, put books on a shelf, move a bookmark as you read, and keep photos of pages you love. It runs on two clouds: Azure for the website, API and database, AWS for private file storage and event-driven image processing. Everything is built with Terraform and deployed by GitHub Actions. This is a single-person project."

## 0:40–2:00 · Tab 1 — Architecture (scroll down to the diagram)
- "Azure, Germany West Central: the website is a Storage static website, the API is a Node container on Azure Container Apps that scales to zero, data is in Cosmos DB free tier, secrets in Key Vault, logs in Log Analytics."
- "AWS, Stockholm: a private S3 bucket and a Lambda function. The Lambda is triggered by the S3 upload event, not by HTTP."
- "How the clouds talk: the Azure API gives the browser a short-lived presigned S3 link, the browser uploads the photo straight to S3, S3 triggers the Lambda, the Lambda makes a thumbnail and calls the Azure API back with an HMAC-signed webhook."
- "Why this split: Azure gives free Entra ID sign-in and a free Cosmos tier; AWS gives a simple event pipeline on S3. My student subscription blocks Azure Functions, so the serverless part is on AWS. The regions are forced by my account policies; the README explains both."

## 2:00–4:30 · Tab 2 — Live app
1. **Welcome page** (empty shelves) → **Sign in with Microsoft** → school account.
   "The API checks the Entra ID token on every request: signature, issuer, audience, expiry and the `access_as_user` scope."
2. **+ Put a new book on the shelf** → fill **Title**, **Author**, **Pages** → **Shelve it**.
   "The book is stored in Cosmos DB, partitioned by my user id, so nobody else can read it."
3. **Click the new book** on the shelf. The little reader walks over and brings it to you; the book opens.
4. Top right: type a page into **I'm on page** (for example 45) → **Move bookmark**. The progress bar moves.
5. **✎ Write a new page** → **From page** (e.g. 45) → **+ a photo of the page** (pick the photo) → type a line in **The lines you loved…** → **Tuck it into the book**.
   - "Developing the photo…" appears, then the thumbnail.
   - "That was the whole cross-cloud path: presigned upload to S3, S3 event, Lambda thumbnail, signed webhook back to Azure."
   - Click the photo to open it full size: "Both links are presigned and expire in minutes. The bucket itself is private."

## 4:30–5:00 · Tab 3 — GA4 Realtime
Scroll to **Event count by event name**: `login`, `add_book`, `update_progress`, `upload_quote`.
"These four are my custom events. `add_book` also carries the book title and page count as parameters." (Click `add_book` to show them, if there is time.)

## 5:00–6:30 · Tabs 4–8 — Behind the scenes
- **Tab 4, S3:** "The `uploads/` and `thumbnails/` folders; the photo I just uploaded and its thumbnail are here." Open **Permissions** briefly: "Block all public access is on."
- **Tab 5, Lambda logs:** refresh. "Here is the run that just happened: the thumbnail was made and the webhook got HTTP 200." Mention: "Triggered by S3 ObjectCreated on `uploads/`."
- **Tab 6, resource group:** "Everything on Azure: Container App and its environment, Container Registry, Cosmos DB, Key Vault, the website storage account and Log Analytics."
- **Tab 7, Key Vault secrets** (names only): "The AWS presign key and the webhook secret live only here."
- **Tab 8, Container App env vars:** "No secrets in the app settings, only the Key Vault URL. At startup the API reads its secrets from Key Vault with its managed identity. The same identity pulls the image from the registry and talks to Cosmos DB. No passwords anywhere."

## 6:30–8:15 · Tabs 1, 9, 10 — Infrastructure as code and CI/CD
- **Tab 1:** open the `infra` folder: `bootstrap`, `aws`, `azure`. "Remote state: S3 for AWS, Azure Blob for Azure. Bootstrap creates the state stores, the OIDC trust and the Entra app registrations. It is the only part applied by hand, and the README lists why."
- **Tab 9, PR:** show the green checks (tests, front-end build, Lambda tests, two secret scanners) and scroll to the **terraform plan comment**. "Every pull request runs the checks and a Terraform plan for both clouds."
- **Tab 10, Deploy run:** "Merging to main applies the AWS stack, then the Azure stack, then builds the API image and the website. GitHub signs in to AWS and Azure with OIDC, so no cloud keys are stored in GitHub."
- (If time) merge the PR from tab 9 and show the new Deploy run starting.

## 8:15–9:15 · Tabs 11, 12, 1 — Cost and wrap-up
- **Tab 11, AWS Budgets:** "A 5-dollar monthly budget with e-mail alerts. Spend so far: zero."
- **Tab 12, Azure budget:** "Same on Azure: 5 dollars a month, alerts at 80 and 100 percent, zero spent."
- **Tab 1, README → Cost section:** "The estimate is about 5 dollars a month if left running, under 1 dollar for the project period, far below the 30-dollar limit."
- **Close:** "After grading, everything is removed with the destroy workflow. Next steps would be keyless AWS access from Azure, a least-privilege deploy role, and a staging environment. Thanks for watching."
