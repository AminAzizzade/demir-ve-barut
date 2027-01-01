# Durum ve yapılacaklar

Son güncelleme: 2 Ocak 2027

## Şu an neredeyiz

Oyun online oynanabiliyor ama henüz internette yayında değil. Bütün iş yerelde, `online-modlar` dalında duruyor. GitHub'da yalnızca eski `main` (770a621) var.

Dalda `main` üstüne üç iş kaydı ve bu notların kaydı var:

1. Canlı ve sıra tabanlı online modlar, oyuncular arası onay, sunucu güvenliği ve yeni görseller
2. Hemen Oyna: açık maça katılma, başlamış maçta ülke devralma, maça dönme
3. Telefon düzeni, iki parmakla yakınlaştırma, saldırıdan önce dokunarak onay

### Denenenler

- `npm test`: 271 testin 271'i geçiyor.
- Tarayıcıda üç oyuncuyla Hemen Oyna, canlı mod ve sıra tabanlı mod denendi. Kopan oyuncunun dönmesi ve sunucu yeniden başlayınca maçın sürmesi de çalıştı.
- Telefon düzeni, telefon boyutundaki tarayıcıda dik ve yatay denendi.
- Dalın temiz kopyası Render'ın komutlarıyla kuruldu ve açıldı (bilgisayarda, Render'da değil).

### Denenmeyenler

- Gerçek bir telefon (özellikle iPhone Safari).
- Gerçek internet üzerinden 6-7 kişilik maç.
- Render üzerinde yayın.

## Sıradaki işler

Hepsi sırasıyla [YAPILACAKLAR.md](YAPILACAKLAR.md) içinde. İlk bölüm oyunu yayına almak.

Oyunun adresi: henüz yok

## Kullanıcının kararları

- 6-7 kişi aynı Büyük Avrupa maçında oynayabilsin.
- Hem sıra tabanlı hem canlı mod olsun.
- Önce sıra tabanlı mod tamamlansın, canlı moda sonra bakılsın.
- Canlı modda kaçan ordu sorusunu kullanıcı açtı: "Bir orduya saldırı olsa, diğeri de saldırıdan önce davranıp onu geri çekse?" Çözüm önerisi temas kuralı, YAPILACAKLAR 8. iş.
