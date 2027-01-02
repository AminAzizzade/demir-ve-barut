# Durum ve yapılacaklar

Son güncelleme: 2 Ocak 2027

## Şu an neredeyiz

Kod tarafındaki işler bitti ve GitHub'da `online-modlar` dalında. `main` dalı eski, ona dokunulmadı. Oyun internette yayında.

- Biten işler: 1-6, 8, 9, 10, 11, 14, 15.
- Kullanıcıyı bekleyenler: 7 (gerçek telefon ve arkadaş maçı), 12 (bazı görsellerin kaynağı).
- Kalan: gerçek adreste tur sonundaki yaklaşık 4 saniyelik bekleme ve 13'ün kalan kısmı.
- Arayüz düzeni (YAPILACAKLAR 14-21): 14 ve 15 bitti (telefonda dokunulan kare doğru seçiliyor, yanlış yazan 10 yer düzeldi). Henüz GitHub'a gönderilmedi, plana göre şimdi yayınlanabilir. Sırada 16 var.

Oyunun adresi: https://demir-ve-barut.onrender.com (Render, ücretsiz plan, `online-modlar` dalı). Dala her gönderim sunucuyu yeniden başlatır.

### Son eklenenler

- Canlı modda temas kuralı: düşmana bitişik birlik en çok 1 kare yürür, temastan ayrılırsa can kaybeder.
- Rakip oyuncuların gizli bilgileri tarayıcıya hiç gitmez (`src/net/playerView.ts`).
- İstek, oda ve bağlantı sınırları (`server/limits.mjs`).
- Sıkıştırma ve görsel önbelleği, kopma uyarısı, kendiliğinden yeniden bağlanma.
- Maç sürerken sunucu uyanık kalır.
- Harita akıcı: zemin, duran birlikler ve şehirler bir kez çizilip kopyalanır (`src/renderer/spriteCache.ts`, `drawGround`).

### Denenenler

- Bütün testler geçiyor (298).
- 7 sahte oyuncuyla canlı 40 tur ve sıra tabanlı 10 tur.
- "Slow 4G" ile açılış süresi, bağlantının kesilip geri gelmesi.
- Dalın GitHub'daki hâli temiz bir klasöre kurulup açıldı.
- Gerçek adreste iki tarayıcıyla bütün akış, 20 dakika hamlesiz maç, kopan bağlantı ve adres sınırları.
- Kasma düzeltmesi gerçek adreste, masaüstünde: harita sürükleme 24-27 kareden 138 kareye çıktı.

### Denenmeyenler

- Gerçek bir telefon (özellikle iPhone Safari).
- Gerçek internet üzerinden 6-7 kişilik maç.
- Kasma düzeltmesinin gerçek telefondaki hâli.
- Maç betiğinin `--docker` seçeneği: bu bilgisayarda Docker açılmıyor.

## Kullanıcının kararları

- 6-7 kişi aynı Büyük Avrupa maçında oynayabilsin.
- Hem sıra tabanlı hem canlı mod olsun.
- Önce sıra tabanlı mod tamamlansın, canlı moda sonra bakılsın.
- Canlı modda kaçan ordu sorusunu kullanıcı açtı: "Bir orduya saldırı olsa, diğeri de saldırıdan önce davranıp onu geri çekse?" Çözüm önerisi temas kuralı, YAPILACAKLAR 8. iş.
