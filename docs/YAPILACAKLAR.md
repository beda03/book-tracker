# Senin yapman gereken adımlar

Kod, Terraform, workflow'lar ve README hazır. Aşağıdakiler hesap, şifre, onay veya ekran kaydı gerektirdiği için senin yapman gerekiyor. Sırayla ilerle.

## 1. Hesaplar ve bütçe (her şeyden önce)
- [ ] Azure for Students hesabını aç → Cost Management'ta **5$ budget alert** kur
- [ ] AWS hesabını aç → root hesaba MFA ekle → Billing'de **5$ budget alert** kur
- [ ] Bilgisayarına araçları kur:
  ```bash
  brew install terraform azure-cli awscli
  ```
- [ ] Giriş yap: `az login` ve `aws configure` (AWS için admin yetkili bir IAM kullanıcısı aç, root'u kullanma)
- [ ] AWS hesabın organizasyon tarafından yalnızca **eu-north-1** bölgesine kısıtlı; tüm AWS ayarlarında bu bölgeyi kullan
- [x] Azure for Students aboneliği okul hesabıyla açık; yalnızca germanywestcentral, switzerlandnorth, italynorth, belgiumcentral, denmarkeast bölgeleri izinli (projede germanywestcentral kullanılıyor)

## 2. GitHub reposu
- [ ] GitHub'da yeni bir repo aç (örneğin `book-tracker`, public ya da hocayla paylaşılmış)
- [ ] Bu klasördeki dosyaları repoya ekle (henüz push etme, önce adım 3 ve 4'ü tamamla)
- [ ] Terraform dosyalarını biçimlendir ve kontrol et (CI'daki `fmt -check` adımı biçim hatasında durur):
  ```bash
  terraform fmt -recursive infra
  terraform -chdir=infra/aws init -backend=false && terraform -chdir=infra/aws validate
  terraform -chdir=infra/azure init -backend=false && terraform -chdir=infra/azure validate
  ```

## 3. Bootstrap (bir kez, kendi bilgisayarında)
```bash
cd infra/bootstrap
cp terraform.tfvars.example terraform.tfvars
```
- [ ] `terraform.tfvars` dosyasını doldur: `suffix` (3–6 küçük harf/rakam, örneğin `bk01`), GitHub kullanıcı adın, repo adı, Azure subscription ID (`az account show --query id -o tsv` ile bulabilirsin)
```bash
terraform init
terraform apply
terraform output github_variables
```
- [ ] Bootstrap, Microsoft girişi için iki uygulama kaydını da (SPA + API) senin hesabınla oluşturur; admin consent gerekmez

## 4. GitHub ayarları
- [ ] **Settings → Secrets and variables → Actions → Variables** sekmesine (Secrets'a değil) şunları ekle:
  - `github_variables` çıktısındaki tüm değerler: `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AWS_ROLE_ARN`, `AWS_REGION`, `TF_STATE_RG`, `TF_STATE_SA`, `TF_STATE_BUCKET`, `PROJECT_SUFFIX`, `AZURE_LOCATION`
  - `BUDGET_EMAIL`: bütçe uyarılarının gideceği e-posta
  - `GA_MEASUREMENT_ID`: adım 5'te alacağın değer
- [ ] **Settings → Environments** altında `production` adında bir environment oluştur
- [ ] **Settings → Branches** altında `main` için kural ekle: PR zorunlu, checkler geçmeli

## 5. Google Analytics 4
- [ ] analytics.google.com → yeni property → Web stream oluştur → **Measurement ID**'yi (`G-...`) kopyala ve `GA_MEASUREMENT_ID` variable'ı olarak ekle

## 6. İlk deploy
- [ ] Kodu `main`'e push et. **Deploy** workflow'u çalışır.
- [ ] Hata alırsan log'u bana gönder, birlikte düzeltiriz. İlk denemede şunlar çıkabilir: bölge kısıtı, Cosmos free tier'ın aboneliğinde zaten kullanılıyor olması, Key Vault RBAC gecikmesi (yeniden çalıştırmak çoğu zaman yeterli).
- [ ] Workflow özetinde site URL'si görünür. Şu variable'ı ekle:
  `CORS_ALLOWED_ORIGINS` = `["https://<site-adresi>","http://localhost:5173"]`
- [ ] Aynı adresi (sonunda `/` ile) `infra/bootstrap/terraform.tfvars` içindeki `spa_redirect_uris` listesine ekle ve orada `terraform apply` çalıştır (Microsoft girişi için)
- [ ] **Actions → Deploy → Run workflow** ile bir kez daha çalıştır (S3 CORS güncellenir)
- [ ] Azure budget API'si aboneliğinde hata verirse `CREATE_AZURE_BUDGET` = `false` yap (portaldan kurduğun budget zaten yeterli)

## 7. Uygulamayı test et
- [ ] Siteyi aç → **Sign in with Microsoft**. Giriş yalnızca kendi tenant'ındaki hesaplarla çalışır. Gerekirse Entra → Users bölümünden test kullanıcısı oluştur.
- [ ] Kitap ekle, sayfa ilerlemesini güncelle
- [ ] Bir kitap sayfasının fotoğrafını ve beğendiğin satırları yükle → birkaç saniye içinde küçük resim (thumbnail) görünmeli
- [ ] GA4 → Reports → **Realtime** ekranında `upload_quote` event'ini gör

## 8. PR akışını göster (video için)
- [ ] Yeni bir branch aç, küçük bir değişiklik yap (örneğin bir başlık metni), PR aç
- [ ] PR'da checklerin geçtiğini ve **Terraform plan** yorumunu gör
- [ ] Merge et → Deploy workflow'unun çalıştığını gör

## 9. README'yi tamamla
- [ ] Maliyet ekran görüntülerini al ve `docs/cost-azure.png`, `docs/cost-aws.png` olarak ekle
- [ ] Ekip üyeleri ve katkıları tablosunu doldur
- [ ] Video linkini ve site URL'sini ekle
- [ ] (İsteğe bağlı) Mermaid diyagramının ekran görüntüsünü de ekle

## 10. Demo videosu (en fazla 10 dakika)
- [ ] 1 dk: fikir ve mimari diyagram
- [ ] 4 dk: giriş, kitap ekleme ve ilerleme, fotoğraf yükleme, AWS CloudWatch'ta Lambda log'u, S3'teki thumbnails/ klasörü, thumbnail'in uygulamada görünmesi, GA4 Realtime
- [ ] 4 dk: Terraform kodu, PR'daki plan yorumu, merge sonrası deploy, Key Vault'taki secret'lar ve SSM parametresi, API'nin açılışta managed identity ile Key Vault'tan secret okuması
- [ ] 1 dk: maliyet ekranı ve neler geliştirilebilir (README'de liste var)
- [ ] YouTube'a unlisted olarak yükle, linki README'ye ekle

## 11. Temizlik
- [ ] **Actions → Destroy (manual)** çalıştır, onay için `destroy` yaz
- [ ] Bir hafta sonra iki hesabın faturasını da kontrol et
- [ ] Repoda secret olmadığını son kez doğrula: `brew install gitleaks && gitleaks detect`
