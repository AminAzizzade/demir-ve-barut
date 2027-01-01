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

## Sıradaki iş: yayına almak

1. Dalı GitHub'a gönder: `git push -u origin online-modlar`
2. Render'da kur: https://render.com/deploy?repo=https://github.com/AminAzizzade/demir-ve-barut/tree/online-modlar
   Ayarlar `render.yaml` içinde hazır. Bu link kurulum sayfasıdır, oyunun adresi değildir. Hesabı ve onayı kullanıcı verir.
3. Render'ın verdiği `...onrender.com` adresini kontrol et: `/healthz`, ana sayfa, oda kurma, Hemen Oyna, telefondan giriş.
4. Arkadaşlarla gerçek bir deneme maçı yap, çıkan sorunları buraya yaz.

Render'ın ücretsiz planında sunucu 15 dakika kimse girmezse uyur, sonraki ilk açılış gecikir. Disk kalıcı değildir: sunucu yeniden başlarsa süren maçlar kaybolabilir.

## Kullanıcının kararları

- 6-7 kişi aynı Büyük Avrupa maçında oynayabilsin.
- Hem sıra tabanlı hem canlı mod olsun.
- Önce sıra tabanlı mod tamamlansın, canlı moda sonra bakılsın.

## Açık karar: canlı modda kaçan ordu

Kullanıcının sorusu: "Bir orduya saldırı olsa, diğeri de saldırıdan önce davranıp onu geri çekse?"

Bugün komutu sunucuya önce ulaşan kazanır. Yani hızlı davranan oyuncu ordusunu kaçırabilir. Öneri bir **temas kuralı**: düşmana bitişik ordu serbestçe çekilemesin, çekilirse bedel ödesin. Kural yazılmadı, ayrıntısı kullanıcıya sorulmalı.

## Sonraya kalanlar

Bunlar öneri, kullanıcı henüz istemedi:

- **Rakip bilgisini gizleme:** Sunucu bütün oyunculara durumun tamamını gönderiyor. Tarayıcı araçlarını bilen biri rakibin altınını ve ordularını görebilir.
- **Kötüye kullanım koruması:** İstek sayısı sınırı yok. Yalnızca oda sayısı sınırlı (60).
- **Görsellerin kaynağı:** Herkese açılmadan önce `assets/` içindeki görsellerin kullanım hakkı kontrol edilmeli.
- Kendi alan adı (örneğin .io) ve İngilizce sürüm.
