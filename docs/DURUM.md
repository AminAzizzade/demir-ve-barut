# Durum ve yapılacaklar

Son güncelleme: 2 Ocak 2027

## Şu an neredeyiz

Kod tarafındaki işler bitti ve GitHub'da `online-modlar` dalında. `main` dalı eski, ona dokunulmadı. Yeni sürüm henüz internette yayında değil.

- Biten işler: 1, 2, 3, 4, 8, 9, 10, 11.
- Kullanıcıyı bekleyenler: 5 (Render'da yayın), 7 (gerçek telefon ve arkadaş maçı), 12 (bazı görsellerin kaynağı).
- Yayından sonra yapılacaklar: 6 (yayını kontrol) ve 13'ün kalan kısmı.

Oyunun adresi: henüz yok. https://demir-ve-barut.onrender.com adresinde oyunun aralık ayından kalma eski bir sürümü açık (2 Ocak 2027'de bakıldı). Bu servis kullanıcınınsa dalını `online-modlar` yapmak yeterli.

### Son eklenenler

- Canlı modda temas kuralı: düşmana bitişik birlik en çok 1 kare yürür, temastan ayrılırsa can kaybeder.
- Rakip oyuncuların gizli bilgileri tarayıcıya hiç gitmez (`src/net/playerView.ts`).
- İstek, oda ve bağlantı sınırları (`server/limits.mjs`).
- Sıkıştırma ve görsel önbelleği, kopma uyarısı, kendiliğinden yeniden bağlanma.
- Maç sürerken sunucu uyanık kalır.

### Denenenler

- Bütün testler geçiyor (297).
- 7 sahte oyuncuyla canlı 40 tur ve sıra tabanlı 10 tur.
- "Slow 4G" ile açılış süresi, bağlantının kesilip geri gelmesi.
- Dalın GitHub'daki hâli temiz bir klasöre kurulup açıldı.

### Denenmeyenler

- Gerçek bir telefon (özellikle iPhone Safari).
- Gerçek internet üzerinden 6-7 kişilik maç.
- Bu sürümün Render üzerinde yayını. Adres sınırlarının Render'daki başlıklarla çalışması da orada denenecek.
- Maç betiğinin `--docker` seçeneği: bu bilgisayarda Docker açılmıyor.

## Kullanıcının kararları

- 6-7 kişi aynı Büyük Avrupa maçında oynayabilsin.
- Hem sıra tabanlı hem canlı mod olsun.
- Önce sıra tabanlı mod tamamlansın, canlı moda sonra bakılsın.
- Canlı modda kaçan ordu sorusunu kullanıcı açtı: "Bir orduya saldırı olsa, diğeri de saldırıdan önce davranıp onu geri çekse?" Çözüm önerisi temas kuralı, YAPILACAKLAR 8. iş.
