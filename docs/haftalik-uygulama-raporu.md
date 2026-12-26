# Demir ve Barut · Haftalık uygulama raporu

Bu rapor ilk teslimi anlatır. [Son denetim ve ölçümler](haftalik-denetim.md) güncel sürümü kapsar.

18 Aralık 2026 · [Uygulama planı](haftalik-yol-haritasi.md)

Dört pakette de çalışan değişiklikler var. Savaş yapay zekâsı için iki denge hedefi açık kaldı. Hazırlıksız savaş oranı yaklaşık %5,96 ve tur başına muharebe sayısındaki düşüş %22,63.

## Oyunu çalıştırma

Arşivi açıp proje kökünde Node.js ile `node server.mjs` çalıştır. Tarayıcıda [oyunu aç](http://localhost:5173). Hazır derleme dist dizininde. Kaynakları değiştireceksen önce `npm ci`, ardından `npm run dev` kullan. `npm test` derleme ve testleri birlikte çalıştırır.

## Uygulanan kurallar

1. **Tur ve diplomasi** · Yapay zekâ devletleri sırayla oynar. Oyuncu bu sırada haritayı gezip yakınlaştırabilir. Barış teklifinde Müzakere Et seçeneği teklifin şartlarıyla masayı açar. Savaş skoru yeterliyse işgal edilmemiş sınır şehirleri talep edilebilir. Kara kareleri en yakın şehre bağlıdır. Devirde üçüncü devletlerin toprakları korunur.
2. **Şehir ve ekonomi** · Yedi seviyede genel alan sayısı 2 / 3 / 3 / 4 / 4 / 5 / 5. Tersane ve topçu tesisi alan kullanır. Pazar ve Banka gibi aynı dalın binaları tek alan paylaşır. İstasyon, ambar ve lojistik merkezi altyapıdır. Yeni seferde kapasiteyi aşan başlangıç binaları aynı devletin uygun şehirlerine dağıtılır. Eski kayıtlar bu dağıtımdan geçmez.
3. **Gelir ve savunma** · Devlet tabanı 60 altın. Şehir tabanı önceki 7 yerine yol haritasındaki 9 altın, sonraki her seviye +4. Başkent bilim tabanı 8. Diğer şehirlerde bilim için Akademi ve Üniversite önemlidir. Temel erzak şehir başına 1, seviye başına 0,25 ve ovada ek 0,5. Surlar seviyeye bağlıdır. Eski Yıldız Kale kayıtları desteklenir. Harita tabyasının 100 canı var. Yapım 160 altın ve 26 sanayi, 40 can onarım 40 altın ve 6 sanayi.
4. **Projeler ve Divan** · Sekiz projeden en çok üçü tamamlanabilir. Her projenin ilk galibi 15 itibar ve 5 tur Altın Çağ kazanır. Divan üzerinden erzak, proje koşulları ve geçici maliyetler, millî hedefler, kriz, doktrin, ordu ve yedekler yönetilir.
5. **Ordu** · Bir generalli birlik en fazla beş üyeye komuta eder. Üç yürüyüş biçimi, beş düzen ve dört kontrol modu bulunur. Komutan kaybında takip durur. Yapay zekâ aynı üyelik sınırlarını kullanır. Hedefe yakınlık, destek, tehlike ve yaralı komutanı koruma hareket puanına girer. Savaş hazırlığı yakındaki hazır kuvveti ve açlığı denetler.

### Örnek yürüyüş

Divan → Ordu ekranında generalli bir kara birliği seç. Orduya Tuna Ordusu adını ver ve Ordu kur düğmesine bas. Dört kare içindeki uygun beş kara birliğini ata. Takip ve Dengeli ilerle seçeneklerini seç. Bir üyeye haritadan bireysel hareket emri ver. Ardından komutanı seçip hedefe tıkla. Önizlemede o üyenin bireysel emir aldığını ve diğer dört üyenin yollarını kontrol et. Orduyu yürüt düğmesine bas. Bağımsız görev tercihi kapatılana kadar sürer, bireysel emrin önceliği ise o tur için geçerlidir.

## Ölçüm sonuçları

[Ham sonuçlar](../output/weekly-sim.json) · Büyük Avrupa, her sürüm için aynı 30 tohum, 50 tur. Pasif oyuncu dağılımı Osmanlı 8, Avusturya 8, Fransa 7 ve Prusya 7. Olaylar ve teklifler temizlendi, krizler reddedildi. Her iki tarafta da 1.500 tur tamamlandı. Erken zafer görülmedi.

| Ölçüm | Önceki derleme | Yeni derleme | Değerlendirme |
|---|---:|---:|---|
| Reddedilen tüm hareketler | 3.124 | 0 | Yeni koşularda yabancı şehir hatası da yok |
| Başlangıç savaşları | 90 | 90 | İlanlara dahil edilmedi |
| Diğer katılımlar | 509 | 459 | Ana ilan ve ültimatom dışında |
| Hazırlıksız / izlenen yeni ilan | 70/202 (%34,65) | 9/151 (%5,96) | %5 altı hedefi kaçtı |
| İlk üç turda temas | 171/198 (%86,36) | 137/146 (%93,84) | %85 üstü |
| Riskli general hareketi / tüm generalli hareketler | 312/16.548 | 20/13.476 | Ham sayıda %93,59 düşüş |
| 100 generalli hareket başına risk | 1,89 | 0,15 | Oranda %92,13 düşüş |
| Başarılı saldırı / tur | 11.585 / 1.500 = 7,72 | 8.963 / 1.500 = 5,98 | En çok %10 düşüş hedefi kaçtı |
| Yapay zekâ ülke sırası ortanca / 95. yüzdelik | 31,89 / 66,20 ms | 32,38 / 69,75 ms | Altı paralel işçiyle ölçüldü |

**Yöntem sınırları.** Karşılaştırma için eski ekonomi çalışmasından kalan derleme kullanıldı. Bina ve ekonomi kuralları da farklı olduğundan muharebe düşüşü yalnızca yapay zekâya bağlanamaz. Ölçüm son sınır komşuluğu, oyuncu yürüyüşü, günlük ve arayüz düzeltmelerinden önce alındı. Ana ilan ve ültimatomlar gönüllü savaş tahminidir. Hazırlık ülke sırası sonunda ölçüldü. Temas, üç kendi sırası izlenen savaşlarda rakibe saldırı veya rakip şehrine giriş olarak sayıldı. General riski şehir dışında iki karede savaşabilir dost veya müttefik desteği olmadan iki düşmanın hareket ve menziline girme ölçüsüdür. Süreler ölçüm kodunun yükünden de etkilenir.

Arşiv kökünde `node scripts/weekly-sim.mjs baseline dist` güncel sürümle karşılaştırmayı yineler ve ham sonuç dosyasını yeniler. Sürüm 0 eski derlemedir.

## Doğrulama ve açık işler

- 55 test geçti, atlanan test yok. Yeni testler arasında bölge devri, proje sınırı, ordu kaydı, tabya, iki cephede tek üyelik, küçük devlet, açlık, abluka ve başkent savunması bulunuyor.
- Sofya T17 kaydında yasak güzergâh hareket puanı harcamadan reddedildi ve alternatif yol çalıştı. Belgrad T8 kaydında hazırlık denetimi olumsuz sonuç verdi ve kayıtlı kriz reddedilebildi.
- `node scripts/weekly-replay.mjs` ile Osmanlı, Mulberry32 tohumu 1, ilk olay seçeneği ve teklifleri reddetme kurallarıyla 19 tur tamamlandı. İlk sürümde 843 hareket ve bekleme kararı kaydedildi. Bu koşuda Belgrad krizi kendiliğinden çıkmadı. Eski kayıtların birebir SHA-256 karşılaştırması yapılmadı.
- Chrome’da yeni sefer, Divan sekmeleri, ordu kurma, ülke sırası uyarısı, Space kilidi, oyuncuya dönüş, kayıtlı kriz ve hazırlanan barış teklifinden masaya geçiş kontrol edildi. Uzun süreli aktif insan seferi ve tüm ekranların görsel karşılaştırması yapılmadı.
- Kalıcı çok cepheli sefer planlama, süresiz bekleme ve ulaşılmaz hedeflerin yeniden tahsisi henüz tam kapsamlı değil. Karar günlüğü hareket ve beklemeye odaklanıyor. Her saldırı ve diplomatik ret gerekçesini kapsamıyor. Her koşuda çift emir ve kayıt kaybını denetleyen bağımsız bir sayaç yok.
- Sonraki denge çalışmasında aynı ekonomiyle iki savaş motorunu karşılaştırmak, hazırlığı ilan anında kaydetmek ve temas kurulduktan sonra orduların neden saldırmadığını ölçmek gerekiyor.
