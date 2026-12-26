# Haftalık denetim ve düzeltmeler

## Oyuncunun gördüğü değişiklikler

- **Tur sonu** · Ülkeler arası 95 ms geçiş korunuyor. Son ülkenin ardından yürüyüş varsa harita gezilebilir, emirler ve Space kilitli kalır. Animasyonlar erken biterse kilit hemen açılır. 1.400 ms sonunda kalan yürüyüşler son konumlarına geçer. Tarayıcı zamanlayıcılarının gecikmesi gerçek süreye eklenebilir.
- **Ordu** · Hedef satırında şehir veya en yakın şehrin çevresi ve arazi türü, her birliğin satırında bu tur ulaşabileceği yer, adım sayısı ve hareket masrafı gösterilir. Başlangıç karesi adım sayılmaz. Terhis onayı Divan içinde açılır. Vazgeç ve Esc birliği korur.
- **Şehir** · Yönetim ve Binalar ekranları bağlı topçu tesislerinin sayısını ve kullandıkları alanı gösterir. Not ile toplam aynı hesaplamayı kullanır. Bağlı şehir el değiştirdiyse tesis kendi devletinin en yakın şehrinde sayılır.
- **Cephe** · Ordu kayıtları `frontId` ile hedef şehir, rakip devlet, bağlı ordular, en iyi mesafe ve son ilerleme turunu saklayan cepheye bağlanır. İlk mesafe, cepheye bağlı en yakın komutana göre belirlenir. Altı tur boyunca komutanlar bu mesafeyi kısaltamazsa başka bir düşman şehri aranır. Tek hedef varsa aynı hedef yeniden değerlendirilebilir. Barış ve şehir devri sonrasında bir sonraki ordu düzenlemesinde geçersiz cepheler kaldırılır.
- **General** · Sabit 500 puanlık ceza kaldırıldı. İki tehdit altında yalnız kalan sağlıklı komutan için ek ceza 105, canı yarının altındaysa 240 puan. Her ilave tehdit 20 puan daha getirir. İki kare içinde hazır destek varsa yalnızlık cezası uygulanmaz. Hareket puanı ayrıca tehdit sayısını, komutanın sağlığını ve hedefe ilerlemeyi hesaba katar.
- **Savaş kararı** · Hedefe yakın birliklerin hazır olması kriz ve ültimatom reddedildiğinde yeniden denetlenir. Gönüllü ilan sırasında sonuç ilişki kaydına yazılır. Zorunlu katılımlar ayrı tutulur. Savaş veya sefer hazırlığı sırasında askerî üretim sivil yatırımlardan önce değerlendirilir. Cepheye yakın birliklerin modernizasyon için savaştan çekilmesi ertelenir. Düşmanın ulaşabileceği boş şehirlere piyade, avcı veya milis alımı önceliklidir. İflas ve bütçe açığı yoksa, açlık 25’in altındaysa bu savunma için ordu sınırı bir birlik esnetilebilir.
- **Kalibrasyon** · Hazır kuvvet, stratejik hedef veya olumsuz ilişki varsa savaş değerlendirmesine 12 veya 18 puan ekleyebilir. Kısa süreli hareketsizlikte millî hedef krizi deneme olasılığı %16’dan %24’e çıktı. Başkent garnizonu yakın tehdit altında şehri terk etmez. Diğer garnizonlar destekli bir saldırı yapabiliyorsa ya da tek yakın tehdidi bitirebiliyorsa çıkış yapabilir.

## Karşılaştırma

Büyük Avrupa senaryosunda aynı 30 tohumla 50'şer tur, toplam 1.500 tur. Önceki [haftalık karşılaştırma](../output/weekly-sim.json) ilk iki sütunu, [denetim koşusu](../output/audit-sim.json) son sütunu verir. Eski derlemede ekonomi de farklıydı. Üç sütun arasındaki farklar yalnızca general cezasının etkisini göstermez.

| Ölçüm | Eski referans | Denetim öncesi | Son sürüm |
|---|---:|---:|---:|
| Başarılı saldırı | 11.585 | 8.963 | 10445 |
| Referansa göre düşüş | — | %22,63 | %9,84 |
| Hareket reddi | 3.124 | 0 | 0 |
| Riskli general hamlesi / generalli hareket | 312 / 16.548 | 20 / 13.476 | 21 / 14040 |
| 100 generalli harekette risk | 1,89 | 0,15 | 0,15 |
| Başlangıç savaşı | 90 | 90 | 90 |
| Diğer katılımlar | 509 | 459 | 523 |
| İlan anında hazırlıksız | Ölçülmedi | Ölçülmedi | 0 / 156 |
| Ülke sırası sonunda hazırlık eşiği altında | 70 / 202 | 9 / 151 | 29 / 156 |
| İlk üç kendi turunda temas | 171 / 198 | 137 / 146 | 149 / 154 |
| Ülke sırası ortanca / 95. yüzdelik | 31,89 / 66,20 ms | 32,38 / 69,75 ms | 51,41 / 101,73 ms |

Denetim öncesine göre saldırı sayısı %16,53 arttı, 10.427 saldırılık alt sınır geçildi. İlan anında hazırlıksız savaş oranı %0,00, tur sonunda eşiğin altında kalanların oranı %18,59. İlk üç kendi turunda temas oranı %96,75.

**Sınırda kalan sonuç.** Aynı 30 tohum denge ayarında da kullanıldı. Muharebe sayısı eşiğin yalnızca 18 üzerinde. Bağımsız tohumlarda hedefin korunacağı henüz doğrulanmadı. Tur sonu göstergesi %18,59 ile eski %5,96 değerinden daha kötü. Bu gösterge için %5 hedefi sağlanmadı.

İlan anındaki denetim ile eski tur sonu göstergesi farklı soruları yanıtlar. Birlik hareketi, muharebe kayıpları ve yeni asker alımı aynı tur içinde hazır sayısını veya gerekli eşiği değiştirebilir. Eski sürümlerin ilan anındaki oranı bilinmiyor. İlan anı denetimi oyun motorunun kullandığı kurala dayanıyor. Başarılı saldırılar `attackUnit` çağrılarından sayılıyor. Kuşatma ve özel yetenekler ayrıca eklenmiyor. Süreler eşzamanlı çalışan altı işçi ve aynı bilgisayardaki diğer işlemlerden etkilenir.

## Yeniden çalıştırma

61 otomatik test geçti. Chrome’da normal yürüyüş beklemesi 539 ms, animasyon kareleri durdurulduğunda 1.427 ms ölçüldü. Osmanlı ile 19 turluk [karar günlüğünde](../output/weekly-replay.json) 1.150 kayıt var. Bunların 6’sı cephe hedefinin yeniden değerlendirilmesi.

 Arşivdeki hazır sürüm için `node server.mjs` ile [oyunu aç](http://localhost:5173). Kaynaklardan test ve derleme için önce `npm ci`, sonra `npm test` kullan.

```powershell
$env:SIM_OUTPUT='output/audit-sim.json'
node scripts/weekly-sim.mjs dist
node scripts/weekly-replay.mjs
```

İsteğe bağlı Chrome denetimi için Playwright ve Chrome yüklü ortamda `node scripts/audit-ui.cjs` ve `node scripts/audit-ui.cjs --no-frames` çalıştırılır. İkinci deneme animasyon karelerinin durduğu durumu sınar. Denetimde terhisin iptali test edildi. Gerçek bir oyuncu kaydındaki birlik terhis edilmedi.
