# KNGL Social X Topluluk Moderasyon Paneli ve Otomatik Tarayıcı Botu (Bulut Sürümü)

Bu proje, **KNGL Social Topluluğu** için belirtilen kara listedeki kelimeleri içeren gönderileri 7/24 arkaplanda (headless) tarayan ve moderatörlerin internet üzerinden erişebileceği (Glitch, Replit veya VPS üzerinde çalışan) modern bir web arayüzünde listeleyen tam otomatik bir bulut sistemidir.

---

## Sistem Özellikleri
- **7/24 Arka Plan Otomasyonu:** Sunucu üzerinde Chromium tarayıcısını tamamen arkaplanda çalıştırarak X topluluk sayfasını sürekli tarar.
- **Bulut Platform Uyumluluğu:** Linux sunucular (VPS), Glitch veya Replit ile tam uyumlu cross-platform tarayıcı başlatma motoru barındırır.
- **Çoklu Moderatör Desteği:** Tek bir moderatör ismine bağlı kalmak yerine, moderatörlerin sağ üstten kendi isimlerini seçebileceği veya yeni isim ekleyebileceği dinamik yapı. Tüm silme/yoksayma logları işlem yapan moderatörün adıyla kayıt edilir.
- **Toplu Gizleme (Action Engine):** Seçilen gönderiler için belirlenen topluluk kuralını otomatik olarak X rapor sayfasına gidip tıklayarak gizler.
- **Gelişmiş Medya Yakalama:** Tweet içerisindeki görselleri ve videoları algılayarak önizleme olarak panele aktarır.

---

## Bulut Platformlarına Dağıtım Kılavuzu

### 1. Replit ile Kurulum
1. GitHub deposu oluşturun ve bu klasördeki tüm dosyaları yükleyin.
2. Replit üzerinde **Import from GitHub** seçeneğini seçin.
3. Proje dili olarak **Node.js** seçin.
4. Replit botun stabil çalışması için Chromium paketini yüklemelidir. Replit konsolunda (Shell) şu komutları sırayla çalıştırın:
   ```bash
   npm install
   ```
5. `Run` butonuna basın. Replit otomatik olarak port açacak ve size `https://[proje-adi].[kullanici-adi].repl.co` şeklinde internete açık bir URL sunacaktır.

### 2. Glitch ile Kurulum
1. [Glitch.com](https://glitch.com/) adresine gidin ve **New Project -> Import from GitHub** seçin.
2. Github deponuzun linkini ekleyin.
3. Glitch otomatik olarak `package.json` dosyasını tarayarak bağımlılıkları yükleyecek ve `postinstall` betiği ile Chromium'u indirecektir.
4. Projeniz otomatik olarak derlenecek ve internete açık URL'si hazır hale gelecektir.

### 3. Bulut Sunucu (VPS / Ubuntu) ile Kurulum
Uzak Linux sunucunuzda çalıştırmak için:
1. Depoyu sunucunuza klonlayın:
   ```bash
   git clone <depo_url>
   cd x-moderator-bot
   ```
2. Bağımlılıkları ve Chromium'u yükleyin:
   ```bash
   npm install
   ```
3. (İsteğe bağlı) PM2 gibi bir proses yöneticisi ile uygulamayı arkaplanda sürekli açık tutun:
   ```bash
   npm install -g pm2
   # Sunucuyu başlat
   pm2 start server.js --name "x-mod-bot"
   # Sunucu durumunu izle
   pm2 logs
   ```

---

## Arayüz Kullanımı
- **Moderatör Seçimi:** Paneli açan her moderatör sağ üstteki karttan kendi adını seçebilir veya altındaki kutudan yeni moderatör ekleyebilir.
- **Post Seçimi:** Şüpheli kelimeler içeren tweetlerin yanındaki Checkbox'lar veya üstteki "Tümünü Seç" ile gönderiler seçilir.
- **Kural Seçimi:** Her satırın en sağındaki açılır menüden, gönderinin ihlal ettiği topluluk kuralı seçilir.
- **Gizle Eylemi:** Üstteki "Seçilenleri Gizle" butonuna tıklandığında bot arkaplanda sırasıyla X rapor sayfalarına gidip seçilen kuralları işaretleyerek tweetleri topluluktan gizler.
