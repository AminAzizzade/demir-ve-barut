# Demir ve Barut — Diplomasi, Eyalet (Bölge) Sistemi ve Bölgeli Barış Müzakeresi

**Hedef:** Barış antlaşmalarını tek karelik çirkin koparmalardan kurtarıp **şehir + tam eyalet arazisi** devrine geçirmek; yapay zekâdan gelen barış tekliflerini doğrudan **müzakere masasına** taşımak; ültimatom ve savaş ilanlarını gerçek cephe hazırlığına bağlamak.

---

## 1. Mevcut Diplomasi Çekirdeği (Korunacak Sistemler)

Mevcut Diplomasi V3 + V5 çekirdeğindeki çalışan tüm sistemler korunur:
* **Devlet Üst Aklı (Staatsräson):** Her devlet birincil/ikincil tehdidini, güç dengesini ve müttefik ihtiyacını kendi hesaplar.
* **Şeffaf Puanlama + Kesin Stratejik Vetolar:** Stratejik çıkar yoksa para/ilişki basarak ittifak kurulamaz; ret sebepleri sayısal tabloyla görünür.
* **Savunma / Saldırı İttifakı Ayrımı:** Savunma çağrısına katılım yüksek, saldırı çağrısında müttefik kendi çıkarını ve mesafeyi hesaplar.
* **Çok Turlu AI Plan Hafızası & Millî Hedefler:** Her devletin haritadaki gerçek şehirlere bağlı 1 Ana, 2 İkincil, 1 İmparatorluk hedefi vardır.
* **Diplomatik Krizler & Ambargo:** Şehir/çekirdek talebi, nüfuz alanı, himaye serbest bırakma krizleri (5 yanıt seçeneği: *Kabul, Ret, Altınla Uzlaşma, Karşı Bölge, Müttefik Desteği*).
* **Avrupa Koalisyonu & Ortak Barış Konferansı:** Kıtasal hegemonya endeksine karşı koalisyon kurulur; katkı payına göre toplu barış yapılır.
* **Savaş Yarası, Rövanşizm ve Vatan Savunması.**

---

## 2. Her Şehrin Kendi Bölgesi (Eyalet / Vilayet Sistemi)

### Kural
* Haritadaki **her kara altıgeni**, en yakın olduğu şehrin **bölgesine (eyaletine)** aittir (`cityId → tileKeys[]`).
* Bir ülkenin haritadaki toprakları, elinde tuttuğu şehirlerin bölgelerinin birleşiminden oluşur — yani ülkeler arasında sahipsiz delikler veya tek karelik kopuk adacıklar oluşmaz.
* Her şehrin bölge sınırı haritada ince eyalet çizgisiyle (veya barış masasında şehrin üstüne gelince vurgulanarak) görülebilir.

### Şehir Devri (Fetih / Barış / Kriz)
Bir şehir barış antlaşması, koalisyon konferansı veya diplomatik kriz sonucu el değiştirdiğinde **yalnızca şehir karesi değil, o şehrin tüm bölgesi** devredilir:
1. Şehir (`city.nationId`) yeni sahibe geçer (`occupationTurns = 0`).
2. O şehrin bölgesine bağlı ve eski sahibe ait **tüm kara altıgenleri** (`tile.ownerNationId`) yeni sahibe devredilir.
3. Barışta tüm şehir devirleri bittikten sonra işgal altındaki kareler ve tabyalar eyalet sahibine döner. Geçiş hakkı olmayan iki tarafın kara birlikleri en yakın boş dost kara karesine çekilir.
4. Savaş sırasında işgal edilip barışta **ilhak edilmeyen** şehirlerin ve bölgelerinin tamamı eski sahibine temizce iade edilir.

---

## 3. Barış Müzakeresi Akışı

### A) AI Barış Teklifi Geldiğinde 3 Seçenek
Teklifte şartların kimin lehine uygulanacağı kayıtlıdır. Üç seçenek vardır.
1. **✔ Teklifi Kabul Et:** AI’ın sunduğu paketi hemen imzalar.
2. **⚖ Müzakere Et** seçeneği karşı ülkenin barış masasını açar. Oyuncunun alacağı tavizler taslağa eklenir. Karşı tarafın dayattığı şartlarda oyuncu kendi taleplerini boş bir taslakta hazırlar.
3. **✖ Teklifi Reddet:** Elçiyi geri gönderir, savaş sürer.

### B) Barış Masasında Bölge Talebi
* Oyuncu (veya AI) yalnızca savaş sırasında bizzat işgal ettiği şehirleri değil, **yeterli savaş skoruna sahipse düşmanın sınır şehirlerini (bölgesiyle birlikte)** de talep edebilir:
  * **İşgal edilmiş şehir + bölgesi:** Normal şehir 40, liman 57, başkent 75 kredi
  * **İşgal edilmemiş ama sınır komşusu düşman şehri + bölgesi:** Daha yüksek maliyet (+15 kredi ek bedel) — böylece büyük meydan savaşını kazanıp yüksek savaş skoru toplayan taraf, tek tek her şehre girmeden de sınır eyaletini masada isteyebilir!
* **AI Barış Kabulü ve Karşı Teklif (Counter-Offer):**
  * Oyuncu seçtiği paketle "Teklif Gönder" dediğinde AI gerçek savaş durumuna göre (başkent tehlikesi, ordu kaybı, savaş desteği, ekonomi, talep edilen şehrin stratejik değeri) değerlendirir.
  * AI reddederse masayı devirmez; **kabul edebileceği en yakın bölge + tazminat paketini Karşı Teklif olarak** gerekçesiyle sunar. Oyuncu bunu tek tıkla kabul edebilir veya pazarlığı güncelleyebilir.

---

## 4. Gerçek Orduya Bağlı Ültimatom ve Savaş Hazırlığı

(`ordu_yonetimi.md.txt` — Savaş Aklı V5.1 ve V5.4 ile birebir uyumlu)
* Hiçbir AI devleti sınırda gerçek ordusu yokken *"sınırlarınıza ordu yığdı"* ültimatomu gönderemez.
* Gönüllü savaş ilanı, şehir/çekirdek krizi ve ültimatom öncesinde ortak **hazırlık denetimi** çalışır:
  * Hedef sınıra yasal yoldan ulaşabilecek yeterli sayıda muharip birlik toplanmış olmalıdır.
  * Hazırlık yoksa AI önce barış zamanında ordularını toplanma noktasına kaydırır (2–5 tur).
  * 6 turda yığınak/erişim sağlanamazsa planı veya hedefi günceller, boş tehdit savurmaz.
