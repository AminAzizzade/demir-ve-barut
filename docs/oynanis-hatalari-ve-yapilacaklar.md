# Demir ve Barut — Oynanış Hataları ve Yapılacaklar Listesi

## Uygulama sonucu · 19 Aralık 2026

- **Barış şartları** — Teklif, şartların kimin lehine olduğunu saklar. Kazanan yapay zekâ önce ele geçirdiği şehirleri ister. Belgrad gibi işgal edilmiş normal şehirler 40 kredi tutar. Bütçesi hiçbir işgalini korumuyorsa kazanan taraf teklifini erteler. Beyaz barış için iki skor da 18’in altında ve iki tarafın barış isteği en az 52 olmalıdır.
- **Tahliye** — Şehir devirlerinden sonra işgal kareleri ve tabyalar düzeltilir. Askerî geçiş hakkı yoksa iki tarafın kara birlikleri kendi en yakın uygun boş karesine çekilir. Gemi konumları korunur. Uygun boş kare kalmadığında birlik yerinde kalır.
- **Yürüyüş** — Birliği veya takip modundaki komutanı seç, **Hedefe Gönder** düğmesine bas ve haritada boş bir kare ya da garnizonsuz şehir seç. İlk hareket hemen yapılır. Kalan rota oyuncunun her yeni turunda tekrar hesaplanır. Düşman iki kare içinde görüldüğünde veya sıradaki hareket bu mesafeye girecekse yürüyüş durur. Elle verilen emir veya **Yürüyüşü İptal Et** düğmesi hedefi siler.
- **Şehirler** — Başkentlere beş alan sınırına kadar bir genel alan eklendi. İstanbul üçüncü seviyede dört genel alana sahip.
- **Doğrulama** — Derleme ve 161 test geçti. [Oynanış testleri](../tests/weekly.test.mjs) ve [yürüyüş ekranı](../output/ui-check/1280-auto-march.jpg) incelenebilir.

Aşağıdaki kök nedenler ve kod örnekleri düzeltme öncesindeki davranışı belgeler.

---

## Hata #1: Kazanan Yapay Zekânın Oyuncuya "Beyaz Barış" Teklif Edip Fetihlerini Geri Vermesi

### Gözlenen Durum
- Avusturya oyuncuya saldırdı, **Belgrad**’ı ele geçirdi ve **Selanik**’e doğru ilerlerken (oyuncu bariz şekilde mağlup durumdayken) Avusturya oyuncuya barış teklifi gönderdi.
- Barış kabul edilince **savaş öncesi sınırlara dönüldü**; Avusturya kazandığı Belgrad’ı bedavaya geri verdi.

### Kök Neden (Kod Tespiti)
1. **[`diplomacyAI.ts:278`](../src/core/systems/diplomacyAI.ts):**
   ```ts
   if (myWarScore >= 50 && rel.warTurns >= 5) desire += 30; // Kazandığını cebe indirmek ister
   ```
   Avusturya savaşta açık ara önde olduğu için (`myWarScore >= 50`) *"kazandığını cebe indirmek"* amacıyla barış isteği (`desire >= 52`) tetikleniyor.
2. **[`diplomacyAI.ts:448-467`](../src/core/systems/diplomacyAI.ts):**
   AI → Oyuncu barış teklifi üretilirken kod **her zaman oyuncuyu kazanan, yapay zekâyı kaybeden** varsayıyor:
   ```ts
   const playerScore = getWarScoreFor(state, pId, nationId);
   const demands = getAvailablePeaceDemands(state, pId, nationId);
   let budget = Math.max(0, playerScore);
   ```
   Avusturya kazanıyor olsa bile `playerScore <= 0` olduğu için `budget = 0` çıkıyor, `offeredIds = []` oluyor ve yapay zekâ oyuncuya **Beyaz Barış** gönderiyor.
3. **[`engine.ts:1116-1118`](../src/core/engine.ts):**
   Teklif kabul edildiğinde `signPeaceTreaty` her zaman oyuncuyu `proposerId` (talepleri alan taraf) olarak çağırıyor:
   ```ts
   const res = signPeaceTreaty(this.state, pId, fromId, offer.demandIds ?? [], true);
   ```
   `DiplomaticOffer` nesnesinde "talepleri kim alıyor / kazanan kim?" bilgisi olmadığı için yapay zekâ oyuncudan **şehir ilhakı, tazminat veya ganimet** talep edemiyor.
4. **[`diplomacy.ts:1224-1230`](../src/core/systems/diplomacy.ts):**
   `offeredIds` boş olduğundan `annexedCityIds` boş kalıyor ve `signPeaceTreaty` işgal altındaki Belgrad’ı `transferCityWithRegion` ile otomatik olarak oyuncuya iade ediyor.

### Çözüm ve Yapılacaklar
- [x] **`DiplomaticOffer` tipini genişlet (`src/core/types.ts`):**
  - `peaceWinnerId?: string` (veya `peaceDemanderId?: string`) alanı ekle; barış teklifindeki `demandIds` maddelerinin hangi taraf lehine uygulanacağını net tut.
- [x] **AI → Oyuncu barış teklifi üretimini iki yönlü yap (`src/core/systems/diplomacyAI.ts`):**
  - `aiScore = getWarScoreFor(state, nationId, pId)` ve `playerScore = getWarScoreFor(state, pId, nationId)` değerlerini birlikte kontrol et.
  - **Durum A — AI kazanıyorsa (`aiScore >= 18`):**
    - AI oyuncuya **Beyaz Barış ASLA teklif etmesin** (yalnızca çok ağır çok cepheli kriz/çöküş istisnası hariç).
    - `getAvailablePeaceDemands(state, nationId, pId)` üzerinden kendi `aiScore` bütçesine göre **ele geçirdiği şehri (örn. Belgrad)** + tazminat/ganimet maddelerini seçsin ve `peaceWinnerId = nationId` olarak **Zafer Barışı Teklifi** göndersin.
    - Mesaj metni de net olsun: *"Avusturya zafer şartlarını dayatıyor: Belgrad’ın devri, Savaş Tazminatı..."* (Oyuncu kabul ederse şartlar uygulanır, reddederse savaş devam eder.)
  - **Durum B — Oyuncu kazanıyorsa (`playerScore > 0`):**
    - Mevcut davranış korunsun: `peaceWinnerId = pId`, AI kendi vereceği tavizleri önerir.
  - **Durum C — Dengeli / Yıpranmış savaş (`aiScore < 18 && playerScore < 18`):**
    - Ancak iki taraf da yıpranmışsa Beyaz Barış önerilsin.
- [x] **`respondToOffer` içinde kazanan tarafı doğru bağla (`src/core/engine.ts`):**
  - `const winnerId = offer.peaceWinnerId ?? pId;`
  - `const loserId = winnerId === pId ? fromId : pId;`
  - `signPeaceTreaty(this.state, winnerId, loserId, offer.demandIds ?? [], true)` şeklinde çağır.
- [x] **Test ekle (`tests/weekly.test.mjs`):**
  - Avusturya Belgrad’ı almış ve `aiScore >= 40` iken oyuncuya Beyaz Barış değil **Belgrad’ı talep eden** teklif ürettiğini ve oyuncu kabul ettiğinde Belgrad’ın Avusturya’da kaldığını doğrula.

---

## Hata #2: Barış Sonrası Düşman Ordularının Oyuncu Toprağında Mahsur Kalması

### Gözlenen Durum
- Barış imzalandıktan sonra Belgrad’ı geçip **Selanik** yönüne yürümüş olan Avusturya birliklerinin bir kısmı Osmanlı sınırları içinde kaldı ve otomatik olarak kendi ülkelerine çekilmedi.

### Kök Neden (Kod Tespiti)
1. **[`provinces.ts:70-80`](../src/core/systems/provinces.ts):**
   `transferCityWithRegion` yalnızca **el değiştiren şehrin eyalet kareleri (`region.has(hexKey(u.coord))`)** içindeki birlikleri tahliye ediyor.
   - Avusturya birlikleri Belgrad eyaletinden çıkıp **Niş / Üsküp / Selanik** eyaletlerinin içine (henüz şehri düşmemiş Osmanlı topraklarına) ilerlediği için Belgrad iade edilirken bu birlikler `region` kümesinde görünmüyor ve tahliye edilmiyor!
2. **[`diplomacy.ts:1224-1265`](../src/core/systems/diplomacy.ts):**
   `signPeaceTreaty` fonksiyonunun sonunda:
   - İki taraf arasındaki **şehri düşmemiş işgal edilmiş sınır karelerinin** (`t.ownerNationId`) sahipliği eyalet sahibine (`state.cities[t.provinceCityId].nationId`) geri döndürülmüyor.
   - Askerî geçiş hakkı (`rel.militaryAccess`) yokken **eski düşman toprağında kalan tüm kara birliklerini** (hem `proposerId` hem `targetId` için) kendi en yakın boş sınır/şehir karesine tahliye eden genel bir `evacuateUnitsAfterPeace(state, proposerId, targetId)` adımı bulunmuyor!
3. **[`provinces.ts:79`](../src/core/systems/provinces.ts):**
   Tahliye sırasında `occupied.add(hexKey(u.coord))` yapılıyor ancak birliğin ayrıldığı eski kare `occupied` kümesinden silinmiyor; ayrıca kara/deniz birimi ayrımı yapılmıyor.

### Çözüm ve Yapılacaklar
- [x] **Barış sonrası sınır/kare normalizasyonu (`src/core/systems/diplomacy.ts` + `provinces.ts`):**
  - `signPeaceTreaty` içinde tüm şehir devirleri tamamlandıktan sonra, haritadaki her kara karesi için:
    - Eğer karenin eyalet şehri (`tile.provinceCityId`) `proposerId` veya `targetId` ülkesine aitse ve karenin `ownerNationId` değeri savaşta işgal eden diğer tarafta kalmışsa, karenin sahipliğini (ve varsa tabyasını) eyalet şehrinin güncel sahibine döndür.
- [x] **Çift yönlü otomatik ordu tahliyesi — `evacuateForeignUnitsAfterPeace(state, a, b)`:**
  - `signPeaceTreaty` sonunda, eğer `rel.militaryAccess` aktif değilse:
    - `a` ülkesinin `b` toprağında kalan **tüm kara birliklerini** `a` ülkesinin en yakın boş, geçilebilir kara karesine taşı (öncelik: kendi sınırına/en yakın dost şehrine yakın boş kare).
    - `b` ülkesinin `a` toprağında kalan **tüm kara birliklerini** `b` ülkesinin en yakın boş, geçilebilir kara karesine taşı.
    - Tahliye sırasında `occupied.delete(oldKey)` ve `occupied.add(newKey)` işlemlerini doğru güncelle; deniz birliklerini kara tahliyesine sokma.
    - Tahliye edilen birlikler için kısa bir günlük kaydı (`🕊 Barış sonrası X birlik kendi sınırlarına çekildi`) ekle.
- [x] **Test ekle (`tests/weekly.test.mjs`):**
  - Avusturya ordusu henüz düşmemiş Selanik eyaleti içinde dururken barış imzalandığında:
    1. Selanik’teki işgal edilmiş Osmanlı karelerinin tekrar Osmanlı’ya döndüğünü,
    2. Tüm Avusturya kara birliklerinin Osmanlı toprağından çıkıp kendi sınırlarına taşındığını doğrula.

---

## Özellik #3: Uzaktaki Birlik ve Ordular İçin Çok Turlu Otomatik Yürüyüş (Hedefe Sevk)

### İhtiyaç
- Uzak şehirlerde üretilen veya başka cephede kalan birlikleri / orduları her tur tek tek 2–3 kare tıklayarak cepheye taşımak yorucu.
- Oyuncu bir birliğe veya orduya haritada uzak bir hedef (şehir veya kara/deniz karesi) verebilmeli; birlik her tur otomatik olarak o hedefe doğru ilerlemeli.

### Tasarım ve Uygulama Planı
- [x] **Veri Modeli (`src/core/types.ts`):**
  - `Unit` içine `autoMarchTarget?: HexCoord | null` alanı ekle (Save/Load ile korunur).
  - `CommandedArmy` içinde zaten bulunan `targetCoord: HexCoord | null` alanını çok turlu ordu sevki için aktif hâle getir.
- [x] **Harita Etkileşimi (`src/main.ts` + `src/ui/hud.ts`):**
  - Seçili birlik/komutan varken **menzil dışındaki** geçilebilir bir dost/boş kareye veya şehre tıklandığında (veya sağ tık / küçük menüde **"🧭 Hedefe Gönder"** butonuna basıldığında) `autoMarchTarget` / `army.targetCoord` atanır.
  - İlk adım o turda hareket puanı varsa **hemen** atılır; kalan mesafe sonraki turlarda otomatik devam eder.
  - Seçili birliğin veya ordunun menüsünde hedef adı + kalan tahmini tur sayısı ve tek tıkla **"✕ Yürüyüşü İptal Et"** butonu görünür.
- [x] **Harita Görselleştirmesi (`src/renderer/mapRenderer.ts`):**
  - Otomatik yürüyüş hedefi olan seçili birlik/ordu için hedefine giden kesikli rota çizgisi ve hedef karede küçük bir bayrak/hedef işareti çizilir.
- [x] **Otomatik Tur İlerlemesi (`src/core/engine.ts` + `src/core/hex/pathfinding.ts`):**
  - A* / BFS çok turlu yol bulucu (`findLongPath`) yalnızca yasal geçiş karelerini (`legalStep`) kullanarak sonraki en iyi ulaşılabilir adımı seçer.
  - Oyuncu turu bittiğinde (veya yeni tur başladığında) `autoMarchTarget` tanımlı ve o tur manuel emir verilmemiş birlikler otomatik olarak bir tur ilerler.
- [x] **Güvenlik / Otomatik Durdurma Kuralları:**
  - Birlik hedefe ulaştığında `autoMarchTarget = null` olur.
  - Birliğin 1–2 kare yakınına **düşman birliği** girerse veya rota tıkanırsa otomatik yürüyüş **durur** ve oyuncu bildirim alır (*"⚠ [Birlik], [yer] yakınında düşman gördüğü için durdu"*), böylece birlikler körü körüne pusuya yürümez.
  - Oyuncu birliğe manuel hareket/saldırı/düzen emri verirse otomatik yürüyüş iptal edilir.
- [x] **Test ekle (`tests/weekly.test.mjs`):**
  - Uzak hedef verilen piyadenin 3 tur boyunca otomatik ilerleyip hedefe ulaştığını, düşman yaklaşınca durduğunu ve Save/Load sonrası hedefini koruduğunu doğrula.

---

## Ek düzenlemeler
- [x] **Şehir Slot Dengesi (İsteğe Bağlı):** Başkentlere `+1` bonus slot verilmesi veya Sv.3+ şehir slotlarının gözden geçirilmesi (İstanbul Sv.3’te Pazar + Tersane + Topçu Tesisi ile 3/3 doluyor).
- [x] **AI Zafer Barışı Müzakere Seçeneği:** Oyuncu AI’ın sunduğu zafer barışını reddederse savaşın devam etmesi, isterse Diplomasi ekranından karşı şart sunabilmesi.
