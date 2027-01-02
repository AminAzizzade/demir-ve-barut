# Durum ve yapılacaklar

Son güncelleme: 2 Ocak 2027

## Şu an neredeyiz

Arayüz düzeni (14-20) bitti. Kod GitHub'da `online-modlar` dalında. `main` dalı eski, ona dokunulmadı. Oyun internette yayında.

- Biten işler: 1-6, 8-11, 14-20.
- Kullanıcıyı bekleyenler: 7 (gerçek telefon ve arkadaş maçı), 12 (bazı görsellerin kaynağı), 21 (oyunu bilmeyen üç kişiyle deneme).
- Kalan: tur sonundaki beklemeler (gerçek adreste yaklaşık 4 saniye, tek kişilikte 9-13 saniye) ve 13'ün kalan kısmı.

Oyunun adresi: https://demir-ve-barut.onrender.com (Render, ücretsiz plan, `online-modlar` dalı). Dala her gönderim sunucuyu yeniden başlatır.

### Son eklenenler

- Harita ekranının yeni düzeni: altta tek çubuk ve sıradaki işi gösteren büyük düğme (`src/ui/bottomBar.ts`), online'da oyuncu listesi (`src/ui/players.ts`).
- Hedef kutusu, oyuncunun puanı ve sırası, tek adımlı ilk tur rehberi (`src/ui/guide.ts`, `src/core/systems/standing.ts`).
- Tur özeti: ben oynamazken olanlar tur başında küçük kutuda (`src/core/systems/turnReport.ts`, `src/ui/reportBox.ts`). Günlük turlara göre gruplu.
- Ekran adları sadeleşti, emojiler çizgi simge oldu (`src/ui/icons.ts`), en küçük yazı 12, düğme masaüstünde 32, telefonda 40 piksel.
- Telefonda dokunulan kare doğru seçiliyor, yanlış yazan 10 yer düzeldi.
- Canlı modda temas kuralı: düşmana bitişik birlik en çok 1 kare yürür, temastan ayrılırsa can kaybeder.
- Rakip oyuncuların gizli bilgileri tarayıcıya hiç gitmez (`src/net/playerView.ts`).
- İstek, oda ve bağlantı sınırları (`server/limits.mjs`).
- Sıkıştırma ve görsel önbelleği, kopma uyarısı, kendiliğinden yeniden bağlanma.
- Maç sürerken sunucu uyanık kalır.
- Harita akıcı: zemin, duran birlikler ve şehirler bir kez çizilip kopyalanır (`src/renderer/spriteCache.ts`, `drawGround`).

### Denenenler

- Bütün testler geçiyor (333).
- Yeni arayüz Chrome'da üç boyda (1400×850, 390×844, 844×390): bütün ekranlar, tek kişilik, canlı ve sıra tabanlı oyunda beşer tur.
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
- Şehirde ordu varken asker üretilemez (2 Ocak 2027). Ekran nedenini ve çözümünü söyler.
- 16-20 bitince hepsi tek seferde yayınlanır.
- Canlı modda kaçan ordu sorusunu kullanıcı açtı: "Bir orduya saldırı olsa, diğeri de saldırıdan önce davranıp onu geri çekse?" Çözüm önerisi temas kuralı, YAPILACAKLAR 8. iş.
