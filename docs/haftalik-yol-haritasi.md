# Demir ve Barut — Haftalık Uygulama Yol Haritası

[Son denetim ve düzeltmeler](haftalik-denetim.md)

[Uygulama raporu, test sonuçları ve açık hedefler](haftalik-uygulama-raporu.md)

Bu plan, `docs/` altındaki tüm tasarım belgelerini tek bir uygulama sırasına bağlar. Kodlamaya geçildiğinde her aşama derlenip test edilerek ilerlenecektir.

---

## Paket 1 — Oynanış Akışı, Tur Kilidi ve Bölgeli Barış (İlk Öncelik)
**Referans:** `diplomasi-ve-bolgeli-baris.md`

1. **AI Tur Sırası Kilidi (`engine.ts`, `main.ts`, `hud.ts`):**
   * Oyuncu `TURU BİTİR`e bastığında AI devletleri sırayla oynar.
   * AI sırası sürerken üstte *"⏳ Yapay Zekâ Sırası: [Ülke] hamle yapıyor..."* uyarısı görünür.
   * Bu süre boyunca oyuncu **yalnızca haritayı gezebilir ve yakınlaştırabilir**; birlik seçme, hareket, saldırı, şehir/diplomasi/teknoloji aksiyonları ve `Space` tamamen kilitlidir.
2. **Eyalet (Bölge) Haritası & Bölgeli Barış (`diplomacy.ts`, `diplomacyView.ts`, `hud.ts`):**
   * Her şehrin sahip olduğu bölge altıgenlerini hesaplayan `getCityProvinceTileKeys` ve `transferCityWithRegion` eklenir.
   * AI barış teklifi penceresine **"⚖ Müzakere Et"** butonu eklenir; tıklanınca Barış Masası o ülkeye açılır.
   * Barış masasında işgal edilmemiş sınır şehirleri + bölgesi de yüksek savaş skoruyla talep edilebilir; AI kabul/karşı teklif sistemiyle pazarlık yürür.

---

## Paket 2 — Yeni Şehir Slotları, Üniversite Bilimi, Arazi Kalesi, Ekonomi Kalibrasyonu ve Büyük Projeler
**Referans:** `sehir-ekonomi-yeni-tasarim.md`, `ekonomi-erzak-denge.md`, `buyuk-projeler.md`

1. **Yeni Slot & Yükseltme Zinciri (`balanceV5.ts`, `buildings.ts`, `economy.ts`):**
   * Genel şehir slotları Sv.1→7: **`2 / 3 / 3 / 4 / 4 / 5 / 5`**.
   * **Tersane** (liman şehirlerinde) ve **Topçu Dökümhanesi** (Sv.1→4) şehir slotuna dahil edilir.
   * Aynı daldaki yükseltmeler (*Pazar → Banka*, *Dökümhane → Fabrika*, *Akademi → Üniversite*, *Çiftlik → Gelişmiş Çiftlik*) aynı slot içinde gelişir.
   * Otomatik şehir bilimi kaldırılır; sadece başkentte küçük başlangıç tabanı kalır, asıl bilim **Akademi → Üniversite** ile üretilir.
2. **Otomatik Şehir Savunması & Arazi Kalesi (`economy.ts`, `combat.ts`, `mapRenderer.ts`):**
   * Şehir içindeki `star_fort` binası kaldırılır; şehir savunması doğrudan **şehir seviyesine (Sv.1→7)** bağlanır.
   * Haritada boş stratejik kara altıgenlerine kurulabilen **Arazi Kalesi / Tabya** (ayrı HP, kuşatma, onarım, harita görseli) eklenir.
   * **Demiryolu İstasyonu**, **Tahıl Ambarı / Erzak Deposu** ve **Lojistik Merkezi** slot dışı altyapı olarak çalışır.
3. **Ekonomi & Erzak Kalibrasyonu (`balanceV4.ts`, `balanceV5.ts`, `food.ts`):**
   * Şehir başı bedava erzak sıkılaştırılır (`perCityProduction: 1.0`, `perCityLevelProduction: 0.25`, ova `+0.5`) → tarım binaları ve erzak ticareti gerçekten stratejik olur.
   * Sabit devlet taban altını `90 → 60`, şehir taban altını `7 → 9` ayarlanır.
4. **8 Büyük Devlet Projesi (`projects.ts`, `balanceV5.ts`):**
   * Ülke başına **en fazla 3 Büyük Proje** sınırı, teknoloji + şehir altyapısı önkoşulları, inşaat sırası bedelleri ve **Avrupa’da ilk tamamlayan devlete +15 İtibar + 5 tur Altın Çağ** ödülü eklenir.

---

## Paket 3 — Savaş Aklı (V5.1 – V5.4)
**Referans:** `ordu_yonetimi.md.txt`

1. **V5.1 — Motor & Karar Güvenilirliği:** Ortak adım doğrulayıcısı (barıştaki yabancı şehirden geçiş hatası = 0), hareket + saldırının birlikte değerlendirilmesi, general ayrılma/yaralanma bekleme tekliği, ikmal/işgal sırası düzeltmesi, ortak hazırlık denetimi.
2. **V5.2 — Oyuncu Ordu Komutası (`CommandedArmy`):** 1 General + en fazla 5 bağlı birlik, ordu kurma/adlandırma, *Birlikte / Dengeli / Serbest* yürüyüş, 5 düzen (*Dengeli, Taarruz, Savunma, Kuşatma, Yürüyüş*), *Takip / Manuel / Mevziyi Koru / Otomatik Muharebe* kontrol modları, manuel emir önceliği, bütünlük (0–100).
3. **V5.3 — Yapay Zekâ Orduları:** AI’ın da aynı 1+5 komuta sistemiyle birlikte hareket etmesi, desteksiz general risk kontrolü, odak ateş ve geri çekilme örtüsü.
4. **V5.4 — Genelkurmay & Cepheler:** Hedef seç → seferber ol → toplan → hazırlığı denetle → diplomatik karar ver → harekâtı yürüt akışı; Belgrad/Sofya kabul testleri ve 30 tohumlu karşılaştırmalı simülasyon.

---

## Paket 4 — V5 Arayüzü, Testler ve Canlı Tarayıcı Doğrulaması
* V5 üst barı (5. kaynak **🌾 Erzak** + detay penceresi), yeni Şehir Paneli (Nüfus, 7 seviye, Slot/Altyapı ayrımı), Arazi Kalesi menüsü, Ordu Komuta paneli, Millî Hedefler & Krizler, 8 Büyük Proje, Yedek Ordu / Terhis, 3 Millî Doktrin.
* Tüm birim testleri, karşılaştırmalı simülasyonlar ve tarayıcıda canlı oynanış kontrolü.
