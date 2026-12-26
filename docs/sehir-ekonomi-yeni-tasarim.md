# Demir ve Barut — Yeni Şehir, Slot, Bilim ve Arazi Kalesi Tasarımı

**Hedef:** Her şehirde her şeyin yapılabildiği "her şeye kadir şehir" yapısını bitirip şehirleri gerçek rollere (Ticaret, Sanayi, Tarım, Bilim, Askerî, Deniz Üssü) ayırmak; bilimi üniversite yatırımına bağlamak; savunmayı şehir seviyesine oturtup kaleleri arazide stratejik noktalara taşımak.

---

## 1. Şehir Slot Sistemi (Seçim Zorunlu)

* Şehir seviyesine göre **genel bina slotu** `2 → 5` arasında sınırlı kalır:

| Şehir Seviyesi | Tür | Gerekli Nüfus | Genel Slot | Doğal Şehir Savunması | İdarî Bakım |
|---:|---|---:|---:|---:|---:|
| 1 | Kasaba | Başlangıç | **2** | +%20 | 0 |
| 2 | Şehir | 40.000 | **3** | +%28 | 0 |
| 3 | Gelişmiş Şehir *(Uzmanlık açılır)* | 60.000 | **3** | +%36 | 4 |
| 4 | Büyük Şehir | 90.000 | **4** | +%44 | 12 |
| 5 | Sanayi Şehri *(Çağ II)* | 130.000 | **4** | +%52 | 24 |
| 6 | Metropol *(Çağ III)* | 180.000 | **5** | +%60 | 48 |
| 7 | İmparatorluk Merkezi *(Çağ IV, max 2)* | 250.000 | **5** | +%70 | 85 |

* En büyük başkent bile en fazla **5 ana bina dalını** barındırabilir.
* Aynı dal içindeki yükseltmeler (ör. *Pazar → Banka*, *Akademi → Üniversite*, *Tersane Sv.1 → Sv.4*) **ekstra slot tüketmez**, mevcut slotun içinde gelişir.

---

## 2. Şehir Slotuna Dahil Olan Ana Binalar (Rol Seçimi)

| # | Ana Bina Dalı | Gelişim Zinciri (Tek Slot) | Temel İşlevi |
|---|---|---|---|
| 1 | **💰 Ticaret** | Pazar → Ticaret Bankası | Altın geliri ve memnuniyet |
| 2 | **⚙ Sanayi** | Demir Dökümhanesi → Sanayi Fabrikası | Sanayi üretimi |
| 3 | **🌾 Tarım** | Çiftlik → Gelişmiş Çiftlik → Sulama / Gıda İşleme | Erzak üretimi |
| 4 | **🎓 Bilim** | Akademi → Üniversite | **Asıl bilim üretimi** |
| 5 | **🪖 Kışla** | Kışla → Harp Akademisi | Piyade/Avcı üretimi, İnsan Gücü, Birlik & General XP |
| 6 | **🐎 Süvari** | Süvari Akademisi | Hafif & Ağır Süvari üretimi, Süvari XP |
| 7 | **💣 Topçu Dökümhanesi** | Atölye → Dökümhane → Ağır Silah Fab. → İmparatorluk Arsenali | Tüm topçu sınıflarının üretimi *(1 slot yer)* |
| 8 | **⚓ Tersane** *(yalnızca kıyı/liman)* | Tersane Sv.1 → Sv.4 | Savaş gemisi üretimi, tamiri ve modernizasyonu *(1 slot yer)* |
| 9 | **✚ Sahra Hastanesi** | Sahra Hastanesi | Nüfus büyümesi, İnsan Gücü, ucuz takviye |

### Bilim Üretimi Kuralı
* Şehirlerin seviye başına otomatik verdiği bedava `+2 Bilim` kaldırılır.
* Yalnızca **başkentte** oyunun 1. turda kilitlenmemesi için küçük bir başlangıç tabanı (ör. `+6 / +8 Bilim`) bulunur.
* Gerçek teknolojik ilerleme, oyuncunun bilinçli olarak **Akademi → Üniversite** (ve Bilim Merkezi uzmanlığı) kurduğu şehirlerden gelir.

---

## 3. Şehir Slotuna Dahil Olmayanlar (Altyapı, Savunma & Harita)

* **🛡 Doğal Şehir Savunması (Otomatik):** Şehir içine ekstra Yıldız Kale binası **kurulmaz**. Şehrin savunma yüzdesi ve sur dayanıklılığı doğrudan **şehir seviyesine (Sv.1 → Sv.7)** ve varsa **Kale Şehri** uzmanlığına göre otomatik hesaplanır.
* **🏰 Arazi Kalesi / Tabya (Haritada Ayrı Altıgen):**
  * Şehirlerden bağımsız olarak haritadaki uygun boş kara karelerine (sınır geçişi, nehir kenarı, dağ geçidi, boğaz kıyısı) kurulur.
  * Kendi dayanıklılık (HP) değerine sahiptir, içinde duran dost birliğe güçlü savunma ve kuşatma direnci sağlar, topçuyla yıpratılabilir ve altın+sanayi ile onarılabilir.
  * Düşman tarafından ele geçirilebilir.
* **🚆 Ulaşım & Depo Altyapısı (Slot Dışı):**
  * **Demiryolu İstasyonu** *(Çağ III — +2 hex ikmal menzili ve ekonomik bağlantı)*
  * **Tahıl Ambarı → Merkezî Erzak Deposu** *(erzak stoklama altyapısı)*
  * **Lojistik Merkezi** *(ikmal birlikleri ve +1 hex ikmal menzili)*
* **🏛 Şehir Uzmanlığı:** Sv.3’te 1 kez seçilir, slot yemez (*Ticaret, Sanayi, Askerî, Bilim, Kale Şehri, Deniz Üssü, Tarım Merkezi*).
* **🏆 8 Büyük Devlet Projesi:** Tek şehre değil tüm imparatorluğa aittir (3.000–6.000 Altın, 6–12 tur, kalıcı bakım).

---

## 4. Örnek Şehir Rolleri

* **Başkent (5 slot):** Ticaret + Bilim (Üniversite) + Kışla + Topçu Dökümhanesi + Sahra Hastanesi
* **Kıyı / Donanma Şehri (4 slot):** Tersane + Ticaret + Sanayi + Topçu *(bilim ve süvari yok)*
* **İç Tarım & Bilim Şehri (3–4 slot):** Tarım + Ticaret + Bilim + Sahra Hastanesi *(askerî bina yok)*
* **Cephe Gerisi Üretim Şehri (4 slot):** Kışla + Süvari + Topçu + Sanayi *(sınır geçitlerine ayrıca haritada Arazi Kalesi kurulur)*
