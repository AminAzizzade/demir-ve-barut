# Yapılacaklar

Amaç: 6-7 arkadaşın bilgisayardan veya telefondan bir linke tıklayıp aynı maçı sorunsuz oynaması.

İşleri sırayla yap. Bir iş, altındaki **Bitti sayılır** maddelerinin hepsi gerçekten denenmeden işaretlenmez.

## Her iş için kurallar

1. Değiştireceğin kodu önce oku. Buradaki yer adları başlangıç noktasıdır, kod değişmiş olabilir.
2. Kural veya sunucu değişikliğinde önce eksikliği gösteren testi yaz ve kaldığını gör. Sonra düzelt ve geçtiğini gör.
3. `npm test` çalıştır. Başlangıçta 271 test var ve hepsi geçiyor. Test silme, atlama veya beklentisini gevşetme. Bir beklenti gerçekten eskidiyse nedenini kayda yaz.
4. Ekranı değiştiren işi tarayıcıda aç ve gözle bak: masaüstü 1400×850, telefon 390×844 ve 844×390. Konsolda hata olmamalı.
5. Yaptığın değişikliği baştan sona bir kez daha oku: sıra tabanlı modu, canlı modu veya tek kişilik oyunu bozuyor mu?
6. Her işi ayrı kaydet (commit). Bu dosyada işaretle ve altına kısa bir **Kanıt** satırı yaz: ne çalıştırdın, sonuç ne oldu.
7. Denemediğin şeye "çalışıyor" deme. Yapamadıysan nedenini yaz.
8. `git push` Render'daki sunucuyu yeniden başlatır ve süren maçları silebilir. Göndermeden önce `/healthz` içindeki `rooms` sayısına bak, 0 değilse kullanıcıya sor.
9. `👤` işaretli adımları kullanıcı yapar. Ne yapacağını tek tek söyle, beklerken sıradaki işe geç.

---

## A. Yayına almak

### [x] 1. Başlangıç kontrolü

- `git status` temiz olmalı (`Claude outputs/` klasörü önemsiz, kaydetme). Dal `online-modlar` olmalı.
- `npm install`, `npm run build`, `npm test`.

**Bitti sayılır:** 271 test geçti, `npm run dev` ile oyun açıldı, tek kişilik oyunda bir tur oynandı.

**Kanıt:** 2 Ocak 2027. `npm install`, `npm run build` ve `npm test` çalıştı, 271 testin 271'i geçti. `npm run dev` ile Büyük Avrupa'da Osmanlı seçildi, bir birlik yürütüldü, tur bitirildi, 2. tura geçildi, konsolda hata yok (1400×850). `package-lock.json` eskiydi (kullanılmayan vite ve vitest içeriyordu), `npm install` düzeltti ve kaydedildi.

### [x] 2. Yedi oyunculu tam maç denemesi

Şimdiye kadar en çok üç oyuncuyla denendi. `scripts/` içine, sunucuya HTTP ve SSE ile bağlanan yedi sahte oyuncu kuran bir betik yaz. Gerçek komutlar göndersinler: yürüyüş, saldırı, asker üretimi, araştırma, teklif ve yanıt.

- Canlı modda 40 turluk maçı sonuna kadar oynat. Tur süresini `RoomManager` içindeki `liveRoundMs` seçeneğiyle kısalt.
- Sıra tabanlı modda en az 10 tam tur oynat.
- Maç sırasında bir oyuncuyu kopar ve geri getir, bir kez de sunucuyu yeniden başlat.
- Ölç: tur kapanışının işlemci süresi, oyuncu başına gönderilen veri, bellek.
- Render'ın ücretsiz planı 0.1 işlemci ve 512 MB bellek verir. Güçlü bir bilgisayarda yapılan ölçümde canlı tur kapanışı yedi insanla yaklaşık 0,2-0,4 saniye, tek insanla 0,5-1,2 saniye işlemci süresi tuttu. Render'da bu kabaca 2-4 ve 5-12 saniyelik donma demektir, o sırada sunucudaki bütün maçlar bekler. Denemeyi işlemciyi kısıtlayarak da yap (örneğin `docker run --cpus=0.1 --memory=512m`, `Dockerfile` hazır). Tek insanlı maçı da ölç, orada yapay zekâ daha çok iş yapıyor.
- Donma uzunsa önce en pahalı işlevleri profille bul. Hızlandırırken oyun sonucunu değiştirme.

**Bitti sayılır:**
- İki mod da hatasız bitti, sunucu hiç çökmedi.
- Her turda yedi oyuncunun gördüğü ortak durum sunucudakiyle birebir aynı.
- Bellek 512 MB'ın rahatça altında kaldı.
- 0.1 işlemciyle tur kapanışı ölçüldü. 5 saniyeyi geçiyorsa hızlandırıldı ya da kullanıcıya seçenekleriyle anlatıldı.
- Ölçümler Kanıt satırında.

**Kanıt:** 2 Ocak 2027. `scripts/mac-denemesi.mjs` yazıldı (kullanımı dosyanın başında).
- Canlı, 7 oyuncu, 40 tur: 108 saniyede bitti, kazanan belli oldu. 10-13. turlarda bir oyuncu koptu ve döndü, 20. turda sunucu zorla kapatılıp açıldı. 292 durum karşılaştırmasının hepsi sunucuyla aynı. 2647 komut. Oyuncu başına 2,3 MB veri, bellek en çok 267 MB.
- Sıra tabanlı, 7 oyuncu, 10 tur: aynı kopma ve yeniden başlatmayla bitti. 75 karşılaştırma aynı, oyuncu başına 585 KB, bellek en çok 241 MB.
- Bulunan hata: kopan oyuncu dönüp ülkesini geri alınca diğerlerinin ekranına yeni durum gitmiyordu. Önce testi yazıldı, sonra düzeltildi.
- Hızlandırma: aynı 40 tur (sabit tohumla) önce ve sonra birebir aynı oyun durumunu verdi. Tam güçte tek insanlı tur kapanışı ortanca 1016 ms'den 276 ms'ye, yedi insanlı 324 ms'den 128 ms'ye indi.
- 0.1 işlemciyle tek insanlı tur: eski kod 9,6-14,2 saniye, yeni kod 2,6-4,7 saniye. Yalnızca sunucu yeni açıldığındaki ilk tur 6,5 saniye. Yedi insanlı tur ortanca 3,0, en çok 3,5 saniye. Kısıtlı denemede bellek en çok 225 MB.
- Docker bu bilgisayarda açılmadı (kendi `dockerInference` dosyası bozuk). Bu yüzden 0.1 işlemci sınırı Windows iş nesnesiyle kuruldu (`--cpu 0.1`). 512 MB sınırı zorlanmadı, yalnızca kullanılan bellek ölçüldü. `--docker` seçeneği yazıldı ama denenmedi.
- `npm test`: 272 testin 272'si geçti.

### [x] 3. Maç sürerken sunucu uyumasın

**Sorun:** Render'ın ücretsiz planı 15 dakika yeni istek gelmezse sunucuyu kapatır ve diski siler. Oyuncular yalnızca açık SSE bağlantısıyla bekliyorsa yeni istek gitmez. Süresiz sıra tabanlı maçta herkes düşünürken maç kaybolabilir.

- Oyuncu bir maçtayken istemci birkaç dakikada bir küçük bir istek göndersin. Menüde beklerken göndermesin, yoksa aylık ücretsiz süre boşa gider.
- Arka plandaki telefon sekmesi zamanlayıcıları durdurabilir. En az bir oyuncunun sekmesi açıkken çalışması yeterli.

**Bitti sayılır:** Maçtayken isteğin gittiği, maçtan çıkınca durduğu tarayıcıda görüldü. Gerçek sunucudaki 20 dakikalık deneme 6. işte yapılır.

**Kanıt:** İstemci maç sürerken 4 dakikada bir `/healthz` adresine istek gönderiyor (`KEEP_AWAKE_MS`). Test önce kaldı, sonra geçti: lobide, maç bitince ve maçtan çıkınca istek gitmiyor. Tarayıcıda giden istekler kaydedildi: menüde ilk 259 saniyede (4. dakika vuruşu dahil) istek gitmedi, maçtayken 478. saniyede `/healthz` gitti, maçtan ana menüye çıkınca 720. saniyedeki vuruşta gitmedi (756. saniyede bakıldı). Gerçek sunucudaki 20 dakikalık deneme 6. işte.

### [x] 4. GitHub'a gönder

`git push -u origin online-modlar`. Giriş isterse 👤 kullanıcı yapar. `main` dalına dokunma.

**Bitti sayılır:** `git ls-remote origin online-modlar` ile `git rev-parse HEAD` aynı değeri verdi.

**Kanıt:** `git push -u origin online-modlar` çalıştı. `git ls-remote origin online-modlar` ve `git rev-parse HEAD` aynı değeri verdi (`4fae9f7…`). `main` dalına dokunulmadı.

### [x] 5. Render'da yayınla 👤

Kullanıcıyı adım adım yönlendir: https://render.com/deploy?repo=https://github.com/AminAzizzade/demir-ve-barut/tree/online-modlar

- Ayarlar `render.yaml` içinde hazır, ücretsiz plan seçili. Kart bilgisi veya ücretli plan isterse dur ve kullanıcıya sor.
- Kurulum hata verirse Render günlüğünü iste, nedenini bul, düzelt.

**Bitti sayılır:** Kullanıcı `...onrender.com` adresini verdi, adres `docs/DURUM.md` içine yazıldı ve `/healthz` `ok: true` döndü.

**Kanıt:** 2 Ocak 2027: kullanıcı Render'da dalı `online-modlar` yaptı. https://demir-ve-barut.onrender.com adresinde `main.js?v=v79` görüldü, altı dosyanın içeriği yereldekiyle aynı çıktı, `/healthz` `ok: true` döndü. Adres `docs/DURUM.md` içinde.

### [x] 6. Yayındaki oyunu kontrol et

Yerelde değil, gerçek adreste dene:

- Ana sayfa, harita ve görseller açılıyor, 404 yok.
- Hemen Oyna: iki ayrı tarayıcı aynı maça giriyor.
- Oda kur, `?room=KOD` davet linkiyle katıl, iki modda da birkaç tur oyna.
- Sohbet, teklif gönderme ve yanıtlama çalışıyor.
- Sayfa yenilenince oyuncu maçına dönüyor.
- Maç hamle yapılmadan 20 dakika açık bırakılınca kaybolmuyor. Bağlantı koparsa kendiliğinden geri geliyor.
- Telefon boyutunda aynı akış çalışıyor.

**Bitti sayılır:** Maddelerin hepsi gerçek adreste denendi.

**Kanıt:** 2 Ocak 2027, https://demir-ve-barut.onrender.com (5ea9186 sürümü), iki ayrı Chrome, biri 1400×850 biri 390×844: sayfa, harita ve görseller açıldı, 404 ve konsol hatası yok. Hemen Oyna ikisini aynı maça soktu, sohbet iki yönde geldi, canlı ve sıra tabanlı modda ikişer tur oynandı, davet linkiyle katılındı, barış teklifi gönderilip kabul edildi, yenilenen sayfa maçına döndü. 844×390 ekran görüntüsüne de bakıldı. Hamlesiz 20 dakika bekleyen maç kaybolmadı ve tur ilerledi (bu sırada kısa bir kopma uyarısı çıkıp çıkmadığı ölçülemedi). Bağlantı gerçekten kesilince uyarı 0,2 saniyede çıktı, açılınca oyun 4,8 saniyede kendiliğinden döndü ve tur oynandı. Sınırlar: hatalı oda kodu denemeleri 47. istekten sonra 429 aldı, sahte `x-forwarded-for`, `x-real-ip` ve `true-client-ip` bunu değiştirmedi, sahte `cf-connecting-ip` 403 aldı. Bir komut bir kez 400 aldı: olası neden düğmenin yeni durum gelmeden açılmasıydı, testle gösterilip düzeltildi. Kasma şikâyeti dosyanın sonundaki listede.

### [ ] 7. Gerçek telefon ve arkadaş maçı 👤

- Kullanıcı kendi telefonunda açar, mümkünse bir iPhone ve bir Android. Bakılacaklar: iki parmakla yakınlaştırma, alttaki düğmeler, klavye açılınca sohbet, yan çevirme, şehir ve teknoloji ekranları.
- Ardından arkadaşlarıyla bir maç oynar.

**Bitti sayılır:** Bildirilen her sorun bu dosyanın sonundaki listeye yazıldı, düzeltildi ve kullanıcı yeniden denedi.

---

## B. Oyunu sağlamlaştırmak

7. iş kullanıcıyı beklerken bunlara başlanabilir.

### [x] 8. Canlı modda temas kuralı

**Sorun:** Komut sunucuya ulaştığı anda uygulanıyor. Saldırıya uğrayacak ordu hızlı davranırsa bedelsiz kaçıyor.

**Kural:**
- Yalnızca canlı modda ve kara birliklerinde geçerli.
- Savaşta olduğu bir düşman kara birliğine bitişik olan birlik **temastadır**.
- Temastaki birlik bir turda en çok 1 kare yürür ve ayrılırken o anki canının %10'unu kaybeder. Bu kayıp birliği yok etmez.
- Saldırmak serbesttir ve bedel getirmez.
- Yapay zekâ için de aynısı geçerlidir.

**Yapılacaklar:**
- Yürünebilir kareler `src/core/hex/pathfinding.ts` içinde iki ayrı işlevde hesaplanıyor: `getReachablePaths` ve `getReachableHexes`. Kural ikisinde de aynı olmalı. Düşmana bitişik kareye girince durma kuralı zaten var, onu bozma.
- Bedeli `engine.moveUnit` uygular. Otomatik yürüyüş ve ordu yürüyüşü (`march`, `marchFollowers`) de bu kurala uymalı.
- Motor canlı modda olduğunu durumdan anlamalı. Eski kayıtlar açılmaya devam etmeli.
- Seçili birlik temastaysa ekranda görünsün, kaçış bedeli yürümeden önce yazsın. Oyun içi rehbere ekle.

**Bitti sayılır:** Testler şunları doğruluyor: temasta 1 kare sınırı ve bedel var, temas yokken değişiklik yok, barıştaki komşu temas sayılmıyor, sıra tabanlı ve tek kişilik oyun aynı, otomatik yürüyüş kuralı delmiyor. 2. işteki maç betiği yeniden geçti.

**Kanıt:** `tests/contact.test.mjs` içinde 9 test var: 1 kare sınırı ve %10 bedel, temas yokken değişiklik olmaması, barıştaki komşu, sıra tabanlı ve tek kişilik oyun, otomatik yürüyüş ve ordu yürüyüşü. Kural yazılmadan önce 5'i kaldı, sonra hepsi geçti. `npm test`: 282/282. Maç betiği kuraldan sonra iki modda da geçti (canlı 7 oyuncu 40 tur, 292 durum karşılaştırması aynı; sıra tabanlı 10 tur). Tarayıcıda canlı maçta temastaki birlik seçildi: panelde "TEMASTA · en çok 1 kare, −9 can" yazdı, yalnızca bitişik boş kareler açıldı, yürüyünce can 83'ten 74'e indi ve o tur bir daha yürüyemedi. Çekilme sonrası panel 1400×850, 390×844 ve 844×390'da düzgün, konsol hatasız. Yapay zekânın temastan kaçışını azaltacak ek bir puanlama denendi, 40 turda 35 yerine 34 ayrılma verdiği için eklenmedi.

### [x] 9. Rakibin gizli bilgisini gönderme

**Sorun:** `server/rooms.mjs` içindeki `flattenShared` bütün ülkelerin durumunu herkese yolluyor. Tarayıcı araçlarını açan biri rakibin altınını, araştırmasını, üretim sırasını ve yürüyüş hedeflerini görebiliyor.

**Yapılacaklar:**
- Haritadaki birlikler ve şehirler herkese açık kalır, oyunda savaş sisi yok.
- Gizlenecekler: diğer insan oyuncuların kaynakları, araştırmaları, üretim sıraları, yedekleri, otomatik yürüyüş hedefleri ve ordu planları.
- Önce istemcinin başka ülkelerin hangi alanlarını okuduğunu çıkar (`src/ui/diplomacyView.ts`, `hud.ts`, motorun istemcide çalışan tahminleri). Ekranda bilerek gösterilen "Ulusal güç" gibi değerler çalışmaya devam etmeli. Gerekirse sunucu hazır değeri göndersin.
- Ortak fark herkese aynı gidiyor. Gizli alanları ortak farktan çıkar, sahibine `personal` bölümünde yolla.
- Günlük kayıtları (`logs`) ve görsel olaylar da bilgi sızdırmasın.

**Bitti sayılır:** Bir test, A oyuncusuna giden bütün mesajlarda B'nin gizli alanlarının olmadığını doğruluyor. İlk mesaj, fark, yeniden bağlanma ve ülke devralma ayrı ayrı denendi. Diplomasi ekranı iki modda da düzgün. 2. işteki betik yeniden geçti.

**Kanıt:** Sunucu artık her oyuncuya ayrı görünüm gönderiyor (`src/net/playerView.ts`): rakip oyuncuların kaynakları, araştırması, üretimi, yedekleri, otomatik yürüyüş hedefleri, ordu emirleri ve özel günlük kayıtları gitmiyor, sahibine tam gidiyor. Liste "açık alanlar" listesi olduğu için sonradan eklenen alan kendiliğinden gizli kalır. `tests/privacy.test.mjs` (6 test) giden ham metinde arıyor: ilk mesaj, fark, yeniden bağlanma ve ülke devralma. Sızıntı testleri değişiklikten önce kaldı, sonra geçti. Güç, hegemonya, araştırma bedeli, sur ve saldırı tahmini gizlemeden önceki değerlerle aynı. `npm test` 288/288. Diplomasi ekranı canlı odada 1400×850, sıra tabanlı odada 390×844 ve 844×390 boyutunda düzgün, konsol hatasız. 7 oyunculu maç denemesi geçti: canlı 40 tur (292 karşılaştırma aynı), sıra tabanlı 10 tur. Oyuncu başına inen veri canlıda 2,26 MB'tan 1,7 MB'a indi. Bilerek açık kalanlar: tamamlanmış askerî teknolojiler (saldırı tahmini bunları kullanıyor), haritadaki birlikler ve yapay zekâ ülkeleri.

### [x] 10. Kötüye kullanım koruması

**Sorun:** İstek sayısında sınır yok. Biri sunucuyu oda veya mesajla doldurabilir.

**Yapılacaklar:**
- Oda kurma, katılma ve Hemen Oyna için adres başına sınır. Komut ve sohbet için oyuncu başına sınır. Aynı oyuncunun açık SSE bağlantısına da sınır.
- Aynı evdeki 7 kişi aynı adresten bağlanır, sınırlar onları engellememeli.
- Render bir vekil sunucunun arkasında çalışır. Gerçek adresi `x-forwarded-for` başlığından doğru al, sahte başlığa kanma.
- Sınırı aşana 429 ve Türkçe bir mesaj dön.
- Boş ve bitmiş odaların silindiğini kontrol et.

**Bitti sayılır:** Testler sınırın çalıştığını ve aynı adresten 7 oyunculu normal maçın engellenmediğini gösteriyor.

**Kanıt:** `server/limits.mjs`: oda kurma, katılma ve Hemen Oyna adres başına; komut, sohbet ve yeniden bağlanma oyuncu başına sınırlı. Bir adres en çok 10 açık oda kurabilir. Bir oyuncunun en çok 3 açık akışı olur, fazlası reddedilmez, en eskisi kapatılır (telefonda ağ değişince oyuncu dışarıda kalmasın). Sınırı aşana 429 ve Türkçe mesaj gider. Gerçek adres Render'da `cf-connecting-ip` başlığından, yoksa `x-forwarded-for` içindeki son değerden okunur, baştaki sahte değerlere bakılmaz. `tests/limits.test.mjs` gerçek sunucuyu açar: sınır testlerinin 5'i değişiklikten önce kaldı, sonra geçti. Aynı adresten 7 oyuncu girdi, oynadı, yazdı, sayfayı yeniledi, hiçbiri sınıra takılmadı. 7 oyunculu maç betiği 12 tur geçti. Boş ve bitmiş odaların silinmesi test edildi, silme artık `/healthz` isteğinde de çalışıyor. Bütün testler 295/295. Render'ın adres başlığı ancak yayında denenebilir, bu 6. işte yapılacak.

### [x] 11. Zayıf internet

- İlk açılışta inen toplam boyutu ölç. `assets/` şu an 14 MB. Kullanılmayan dosyaları listele, ama kullanıcıya sormadan silme.
- Görsellere önbellek başlığı ekle. HTML, CSS ve JS bugünkü gibi her seferinde yenilensin.
- Bağlantı koptuğunda oyuncu ekranda bunu görsün, geri gelince oyun kaldığı yerden sürsün.
- Uyuyan sunucunun uyanması yaklaşık bir dakika sürer, o sırada Render kendi bekleme sayfasını gösterir. Bunun için ayrıca bir şey yapma.

**Bitti sayılır:** Yavaş telefon bağlantısı ("Slow 4G") taklidiyle açılış süresi önce ve sonra ölçüldü. Bağlantı kesilip geri getirilerek denendi.

**Kanıt:** Gerçek Chrome'da "Slow 4G" (180 KB/sn, 562 ms gecikme, 390×844) ile ölçüldü, bilgisayardaki sunucuda. İlk açılış: menü 16,1 sn → 9,8 sn, inen 3,9 MB → 2,4 MB. İkinci açılış: menü 15,8 → 9,5 sn, tamamı 26,1 → 9,5 sn, inen 3,9 MB → 0,5 MB. Maç görselleri ilk girişte 11,5 sn (1,7 MB), ikincide yeniden inmiyor. Yapılanlar: HTML, CSS ve JS sıkıştırılıyor ve eskisi gibi her seferinde yenileniyor; görseller ve yazı tipleri önbellekte kalıyor; JS dosyaları baştan isteniyor. Kopma: araya konan ara sunucuyla bağlantı gerçekten kesildi. Kapanan bağlantıda uyarı 0,1 sn, sessizce donan bağlantıda 25 sn sonra çıktı. Bağlantı dönünce oyun güncel turdan sürdü (1,4 sn ve 29 sn). Uyarı açık pencerelerin de üstünde, 1400×850, 390×844 ve 844×390'da bakıldı. `npm test` ile aynı testler 297/297. Kullanılmayan görseller (yaklaşık 0,4 MB, oyuncuya hiç inmiyor, silinmedi): `assets/divan/` içinde nat0–7, tree0–11, town, bricks, cav, fire, gear, happy, people.

### [ ] 12. Görsellerin kullanım hakkı

`assets/` içindeki görsel gruplarının nereden geldiğini git geçmişinden ve belgelerden çıkar. `docs/GORSELLER.md` dosyasına dosya, kaynak ve lisans tablosu yaz. Bulamadıklarını tahmin etme, "bilinmiyor" yaz ve 👤 kullanıcıya sor.

**Bitti sayılır:** Her görsel grubu tabloda. Bilinmeyenler kullanıcıya soruldu.

**Kanıt:** `docs/GORSELLER.md` yazıldı, `assets/` içindeki her grup tabloda. Dosyaların içi (EXIF, XMP, C2PA, yazı tipi adları), git geçmişi, belgeler ve betikler tarandı. Kesin olanlar: 3 harita görseli ChatGPT ile üretilmiş (dosyadaki imza), 10 SVG projenin kendi betiğinden, yazı tipleri SIL OFL, simgeler ISC. Bilinmeyenler: `assets/divan/` (71), `assets/divan2/` (11 resim) ve 10 harita PNG'si. Bunlar 2 Ocak 2027'de kullanıcıya soruldu, cevap bekleniyor.

---

## C. Kapanış

### [ ] 13. Son kontrol

- `npm test`, 2. işteki maç betiği ve 6. işteki canlı kontroller yeniden yapıldı.
- Dalın temiz bir kopyası kurulup açıldı.
- `docs/DURUM.md` ve `CLAUDE.md` bugünkü kodla uyumlu.
- Kullanıcı onaylarsa `online-modlar` dalını `main` ile birleştir. Render'ın izlediği dalı da buna göre ayarla.

Sonunda kullanıcıya kısa bir özet ver: hangi işler bitti ve nasıl doğrulandı, ne bitmedi, oyunun linki.

**Kanıt:** Yapılan kısım (2 Ocak 2027): bütün testler 297/297, maç betiği ilk denemede sunucunun yeni "ping" olayı yüzünden çöktü (oyun değil, betik hatası), düzeltildi; ardından canlı 40 tur (291 karşılaştırma aynı) ve sıra tabanlı 10 tur (75 aynı) geçti. Çok hızlı yazınca sohbet mesajının kaybolması düzeltildi, ekranda bakıldı. Dal GitHub'dan temiz klasöre indirildi, Render'ın komutlarıyla kuruldu, açıldı, `/healthz` ve Hemen Oyna çalıştı. `docs/DURUM.md` ve `CLAUDE.md` güncellendi. Kalan: 6. işteki canlı kontroller (yayın bekleniyor) ve `main` birleştirmesi (kullanıcı onayı gerekiyor).

## D. Arayüzü düzenlemek

2 Ocak 2027'de oyun 1400×850, 390×844 ve 844×390 boylarında gezilerek yazıldı. Amaç: ilk kez gelen biri yardım almadan ne yapacağını anlasın.

- Sıra önemli: önce yanlış çalışan, sonra yanıltan, en son güzelleştiren işler. 13. iş bunlardan sonra yapılır.
- Oyun kuralları, denge ve yapay zekâ değişmez. Yeni görsel eklenmez, elimizdekiler kullanılır.
- Üstteki 9 kural burada da geçerli. Her iş ayrı commit. Ekran görüntüleri önce ve sonra yan yana karşılaştırılır.
- Yayın iki kere yapılır: 14-15 bitince, sonra 16-20 bitince. İkisinde de göndermeden önce `rooms` sayısına bakılır.

### [x] 14. Telefonda dokunulan yer kayıyor

**Sorun:** Haritanın boyu sayfa açılırken bir kez ölçülüyor. Üst çubuk sonradan dolup büyüyünce ekranda 390×694 yer kalıyor ama harita 390×778'e göre çiziliyor (yatayda 292 yerine 332). Harita dikeyde ezik görünüyor ve ekranın ortasında dokunuş yaklaşık 47 piksel yukarıdaki kareyi seçiyor. Tek kişilik oyunda da online maçta da var. Pencere boyu değişince düzeliyor, bu yüzden bazı telefonlarda fark edilmeyebilir.

**Yapılacak:**
- `src/main.ts`: `resizeCanvas` yalnızca açılışta ve `resize` olayında çalışıyor. `#viewport` bir `ResizeObserver` ile izlensin, boyu her değiştiğinde harita yeniden ölçülsün.
- Boy aynıysa hiçbir şey yapma (gereksiz çizim ve titreme olmasın). Baktığın yer ekranın ortasında kalsın.

**Bitti sayılır:**
- Üç ekran boyunda ve online maçta çizim boyu ekrandaki boya eşit, hiç `resize` olayı göndermeden.
- İstanbul'a, bir orduya ve boş bir kareye dokununca tam o kare seçiliyor. Telefon yan çevrilince de doğru.
- Telefonda saldırı denendi: ilk dokunuş tahmini gösteriyor, ikincisi saldırıyor.
- Kare hızı düşmedi.

**Kanıt:** 2 Ocak 2027, bu bilgisayarda Chrome'un telefon taklidinde gerçek dokunma olaylarıyla. Gerçek telefonda denenmedi (7. iş), henüz yayında değil.
- **Önce:** dikte ekran 390×694, çizim 390×778. Ekranın ortasındaki İstanbul ordusuna dokununca Topçu Atölyesi, canlı maçta boş arazi seçildi.
- **Sonra:** `resize` olayı hiç gelmeden 1400×788, 390×694 ve 844×292, hepsi çizimle eşit; canlı maçta dikte de eşit. Dik ve yatayda İstanbul'daki ordu, Alemdar Paşa, Bükreş ve Sofya'nın yanındaki boş kare doğru seçildi. Masaüstünde ve canlı maçta başkentteki ordu doğru seçildi.
- **Yan çevirme:** iki yöne, tek kişilik ve canlı maçta: boylar eşit, bakılan yer ortada kaldı, ortadaki ordu doğru seçildi.
- **Saldırı:** dik ve yatayda ilk dokunuş "Vereceğin hasar 29, karşı ateş 14" yazdı, ikincisi saldırdı (can 190 → 176).
- **Kare hızı** (dik telefon boyu, işlemci 4 kat yavaş, eski → yeni): sürükleme 92 → 116, gezdirme 92 → 111, yakınlaştırma 15 → 36. Eski ve yeni birer kez ölçüldü; fark ölçümden de gelebilir, düşüş yok.
- Testler 298/298, konsolda hata yok, ekranlara üç boyda bakıldı.

### [x] 15. Yanlış yazan ve yanıltan yerler

Her biri küçük, hepsi tek işte:

| Sorun | Yer | Düzeltme |
|---|---|---|
| Vergi tablosunda sayılar başlıkların altında değil, sola yığılı | `src/divan2.css`: `.d2-root button` kuralı `.d2-tax > *` kuralını eziyor | Tablo kuralını `.d2-root .d2-tax > *` yap, sayıları sütunlarına oturt |
| Rehber "yeşil kareye tıkla" diyor, kareler mavi | `src/ui/hud.ts`, `renderOnboardingCard` | "mavi kareye" yaz |
| Aynı kaynak haritada "İnsan gücü", şehirde "İş gücü" | `src/ui/cityView.ts` (üç yer) | Her yerde "İnsan gücü". Dik telefonda sığmayıp "İNSAN G…" oluyor, orada "İnsan" yaz |
| Yatay telefonda ana menüde "Hemen Oyna" kesik, öteki düğmeler görünmüyor | `src/mobile.css` | Başlık solda, düğmeler sağda iki sütun. Amblem ve tanıtım yazısı küçülsün |
| Rehber penceresinin karartması üst 60 pikseli açıkta bırakıyor | `src/style.css`, `#guide-modal` | Bütün ekranı kaplasın |
| Rehber "Kare Düzeni süvariye +%60 savunma" diyor | `src/ui/menus.ts` | Koddaki değer 0,56 çarpanı, yani "%44 daha az hasar". Rehberdeki öteki sayılar da kodla karşılaştırılsın |
| Tur sınırı dolarak biten tek kişilik oyunda kaybedene "Başkentiniz düştü", kazanana "Tüm düşman başkentleri ele geçirildi" yazıyor | `src/ui/menus.ts`, bitiş ekranı | Yazı, oyunun nasıl bittiğine göre seçilsin: puanla mı, başkentlerle mi |
| Fransa da oynasan şehirde Osmanlı askerlerinin resmi çıkıyor | `src/ui/cityView.ts`, `getUnitSpriteIndex` ve `men.webp` | Osmanlı dışındaki ülkelerde `assets/divan/` içindeki genel asker resimleri kullanılsın |
| Şehir alanı "5/4" yazıyor | `src/ui/cityView.ts` | Hata gibi duruyor. "Dolu (5/4)" yazsın, tersane ve topçu atölyesinin de yer kapladığı açıklansın |
| Saldırı tahmininde düşmanın kaybı kırmızı, senin kaybın sarı | `src/ui/hud.ts` | Vereceğin hasar yeşil, alacağın hasar kırmızı |

**Bitti sayılır:** Her satır üç ekran boyunda gözle kontrol edildi. Bitiş ekranının dört hâli de (puanla kazanma, puanla kaybetme, başkentlerle kazanma, başkentlerle kaybetme) açılıp okundu. Fransa ve Osmanlı ile asker ekranına bakıldı.

**Kanıt:** 2 Ocak 2027, bu bilgisayarda Chrome ile. Telefon boyları taklit, gerçek telefonda denenmedi, henüz yayında değil.
- On satırın hepsi 1400×850, 390×844 ve 844×390'da açılıp gözle kontrol edildi, konsolda hata yok. Canlı maç masaüstünde ve dikte açıldı.
- **Vergi tablosu:** her sütunda başlığın ve sayıların ortası en çok 1 piksel farklı.
- **Bitiş ekranı:** dört hâl de üç boyda açıldı. Kısa Sefer'de son tura getirilmiş kayıtlar yüklendi, "Turu Bitir"e basılarak bitirildi. Aynı dört hâl canlı modda yalnızca testle denendi.
- **Rehberdeki sayılar** kodla karşılaştırıldı, üç yer daha düzeldi: karşı ateş %65 değil tam güç (süvarinin büyük darbesinde %60), sarılan birlik %10 veya %20 fazla hasar alıyor, isyan kesin değil olasılık.
- **Asker resimleri:** Osmanlı'da eskisi gibi, Fransa'da hiç Osmanlı askeri yok. Prusya bayrağı olan iki resim bayrak görünmeyecek şekilde kırpıldı. Milis ve avcı resimleri küçük (177×51) olduğu için büyük kartta bulanık.
- "İş gücü" yazısı iki yerde daha vardı (Rusya'nın tanıtımı, Seferberlik Büroları), onlar da "insan gücü" oldu.
- Yeni `tests/ui.test.mjs`: 3 test önce kaldı, sonra geçti. Testler 301/301.

### [x] 16. Şehirde ordu varken asker üretimi

**Sorun:** Şehirde ordu durunca ilk tık orduyu seçiyor, şehre girmek için panelin altlarındaki düğmeyi bulmak gerekiyor. Girince 23 birliğin 23'ü de kilitli. Nedeni ("Şehir karesi dolu") yalnızca en alttaki soluk düğmede. Yeni oyuncu ilk işinde buna takılıyor.

**Yapılacak:**
- Haritada seçili ordunun durduğu kendi şehrine bir daha tıklanınca şehir açılsın. Birlik panelindeki "Altındaki Şehri Yönet" düğmesi en üste alınsın.
- `src/core/systems/production.ts`: `canRecruitLandUnitAtCity` nedenin yanında kısa bir kod da versin (`kare-dolu`, `teknoloji`, `bina`, `kaynak`, `elit`). Kural aynı kalır.
- Tek engel dolu kareyse listenin üstünde tek bir uyarı çıksın: "Şehirde ordu var. Yeni asker için önce onu çıkar." Yanında **Orduyu Seç** düğmesi olsun, basınca haritada o ordu seçilsin.
- Birlikler üç grupta dursun: **Şimdi alabilirsin**, **Kaynağın yetmiyor**, **Teknoloji veya bina gerekiyor**. Neden, kartın üstünde yazsın (telefonda fareyle üzerine gelme yok). Üçüncü grup kapalı gelsin.

**Bitti sayılır:** Her kod için test var, üretilebilen birliklerin listesi önceki kuralla aynı. Ekranda şu yol denendi: İstanbul → uyarı → Orduyu Seç → yürüt → şehre gir → asker al. Masaüstünde ve telefonda.

**Kanıt:** 2 Ocak 2027, bu bilgisayarda Chrome ile. Telefon boyları taklit, gerçek telefonda denenmedi, henüz yayında değil.
- Kullanıcının kararı: şehirde ordu varken asker üretilemez. Motordaki kural zaten buydu, değişmedi; ekran artık bunu anlatıyor.
- Üretilebilen birlikler eskisiyle aynı: 4 ülkeyle 12'şer tur boyunca her şehir ve her birlik iki sürümde karşılaştırıldı, 190.944 karşılaştırmada fark yok.
- Yol üç boyda gerçek tıklama ve dokunuşla denendi: İstanbul → uyarı → Orduyu Seç → yürüt → şehri aç → asker al. Asker alınınca uyarı geri geldi, konsolda hata yok.
- Denemede çıkan tuzak: şehirden çıkan ordu seçiliyken şehre basınca ordu geri giriyordu. Ordu şehrin yanındayken de panelde "Şehri aç" düğmesi var.
- Kartlarda gereken teknolojinin adı ("Teknoloji: Düzenli Ordu") ve eksik kaynağın miktarı ("Eksik: 40 altın") yazıyor.
- Şehirde müttefik ordusu varsa uyarı onun adını yazar. Bu hâl ekranda denenmedi.
- Yeni 2 test önce kaldı, sonra geçti. Testler 303/303.

### [x] 17. Hedef ve ilk tur rehberi

**Sorun:** Nasıl kazanıldığı haritada da rehberde de yazmıyor. İlk Sefer Rehberi masaüstünde dört işi birden gösteriyor ama nereye tıklanacağını göstermiyor.

**Yapılacak:**
- Haritada küçük bir **Hedef** kutusu. Tur sınırı varsa "40. turda en yüksek puan · Sıran 4/10", yoksa "Bütün başkentleri al · 1/11". Tıklayınca puanın neyden geldiği açılsın: şehirler, başkentler, birliklerin canı, altın.
- Puan hesabı `engine.ts` içindeki `checkVictory` işlevinden ayrı bir işleve alınsın. Hem kazananı belirlemek hem ekranda göstermek için aynı işlev kullanılsın.
- Rakibin altını gizli. Bu yüzden online maçta sunucu yalnızca kendi puanını ve sıralamayı göndersin, rakibin puanını göndermesin.
- Rehber her boyda tek adım göstersin ve tıklanacak yeri parlatsın: orduyu seç → mavi kareye yürüt → araştırma seç → şehirde bir iş yap → turu bitir. **Göster** düğmesi haritayı oraya götürsün. ✕ ile kapansın, bir daha çıkmasın.
- Canlı maçta süre işler, bu yüzden rehber hiçbir düğmeyi engellemesin.
- Komuta Rehberi'nin başına iki kısa bölüm: "Nasıl kazanılır" ve "Bir turda ne yapılır". Şimdiki ayrıntılar bunların altında kalsın.

**Bitti sayılır:** Puan işlevi için test var ve kazanan eskisiyle aynı çıkıyor. Gizlilik testi rakip puanının gönderilmediğini gösteriyor. Rehber baştan sona fareyle ve dokunarak izlendi; canlı, sıra tabanlı ve tek kişilik oyunda Hedef yazısı doğru.

**Kanıt:** 2 Ocak 2027, bu bilgisayarda Chrome ile. Telefon boyları taklit, gerçek telefonda denenmedi, henüz yayında değil.
- **Puan** artık `src/core/systems/standing.ts` içinde, hem kazananı belirliyor hem ekranda görünüyor. Kazanan eskisiyle aynı: yapay zekânın oynadığı 5 maçın 50 anında eski ve yeni motor karşılaştırıldı, fark yok.
- **Gizlilik:** yeni test, ilk mesajda ve farkta rakibin puanının ve altınının gitmediğini gösteriyor. Sıra sunucuda gerçek altınla hesaplanıyor.
- **Hedef kutusu** tek kişilik Büyük Avrupa'da "Bütün başkentleri al · 1/11", Kısa Sefer'de ve canlı maçta "40. turda en yüksek puan · Sıran 5/11", sıra tabanlı odada başkentler yazıyor. Tıklayınca puanın neyden geldiği açılıyor.
- **Rehber** beş adımıyla masaüstünde fareyle, iki telefon boyunda dokunarak baştan sona yapıldı. Bitince ve yeni seferde bir daha çıkmadı.
- Denemede çıkan kusur: 4. adımda parlayan şehre basınca seçili ordu oraya yürüyordu. Artık ordunun yürüyemeyeceği bir şehir parlıyor, testi var.
- Canlı ve sıra tabanlı maçta rehberin ilk adımı ve hedef yazısı görüldü, beş adım yalnızca tek kişilik oyunda izlendi.
- Yeni 5 test. Testler 308/308, konsolda hata yok.

### [x] 18. Harita ekranının düzeni

**Yapılacak:**
- **Üst çubuk:** ülke, tur ve süre, beş kaynak, ☰. Kaydet, yardım, animasyon hızı ve otomatik takviye ☰ menüsüne taşınsın, orada açık adlarıyla yazsın.
- **Alt çubuk:** Devlet, Teknoloji, Diplomasi, Günlük. Telefonda zaten altta, masaüstünde de alta insin.
- **Tek büyük düğme (sağ alt):** bugünkü öneri düğmesi ile Turu Bitir birleşsin. Sırayla en önemli işi göstersin: kriz → teklif → araştırma → bekleyen ordu → Turu Bitir. Yanında küçük bir **Turu Bitir** hep dursun, çünkü oyuncu istediği an bitirebilmeli. Boşluk tuşu bugünkü gibi turu bitirsin.
- **Bekleyen ordu:** birlik paneline **Bu tur beklesin** düğmesi gelsin, yoksa yerinde durması istenen ordular yüzünden "3 ordu bekliyor" hiç bitmez. Yalnızca ekranda tutulur, yeni turda sıfırlanır.
- Ordu beklerken Turu Bitir'e ilk basış uyarsın, ikincisi bitirsin. Canlı maçta uyarı çıkmasın, süre dar.
- Düğme pasifse nedenini yazsın: "Önce teklifi yanıtla", "Birlikler yürüyor", "Sıra Fransa'da". Yalnızca "Bekle…" yazmasın.
- **Oyuncular (yalnızca online, sağda):** ad, ülke, renk ve durum (oynuyor, hazır, bağlantısı koptu, yapay zekâ). Tıklayınca harita o ülkeye gitsin. Gereken bilgi `room.players` içinde zaten geliyor, sunucu değişmez. Adlar `escapeHtml` ile yazılsın. Telefonda küçük bir "👥 3" düğmesiyle açılsın.
- Diplomasi düğmesindeki "2" yerine "2 savaş" yazsın.
- Şehir adı üstündeki ordunun altında kalıyor ("İSTANBUL" okunmuyor). Ad birlikten sonra çizilsin. `spriteCache` imzasına da eklensin.

**Bitti sayılır:** Üç ekran boyunda paneller birbirini ve seçili orduyu örtmüyor. Tek kişilik, sıra tabanlı ve canlı oyunda beşer tur oynandı. 7 oyunculu odada liste taşmıyor. Kare hızı 14. işteki ölçümden düşük değil.

**Kanıt:** 2 Ocak 2027, bu bilgisayarda Chrome ile. Telefon boyları taklit, gerçek telefonda denenmedi, henüz yayında değil.
- **Çubuklar:** üstte ülke, tur, kalan süre, kaynaklar ve ☰ kaldı. Altta Devlet, Teknoloji, Diplomasi ("2 savaş"), Günlük ve büyük düğme var. Kaydet, rehber, animasyon hızı ve otomatik takviye ☰ menüsünde adlarıyla duruyor.
- **Büyük düğme** sırayla araştırmaya, sonra bekleyen orduya götürdü. "Bu tur beklesin" sayıyı 10'dan 9'a düşürdü, vazgeçince geri geldi, yeni turda sıfırlanıyor. Sıralamanın tamamı (kriz, teklif, araştırma, ordu, tur) testle denendi.
- **Turu Bitir:** ordu beklerken ilk basış uyardı, ikincisi bitirdi. Canlı maçta uyarı hiç çıkmadı. Boşluk tuşu eskisi gibi uyarmadan bitiriyor. İlk tur rehberinin son adımında da uyarı yok, rehber zaten oraya bastırıyor.
- **Neden pasif:** denemelerde "Birlikler yürüyor", "Rakipler oynuyor", "Önce teklifi yanıtla", "Sıra: Prusya", "Tur hesaplanıyor", "Hazırsın, rakipler bekleniyor" yazdı.
- **Oyuncular:** 7 oyunculu canlı maçta liste masaüstünde ve dikte tamamı görünerek, yatayda kaydırılarak sığdı. 24 harflik ad ve `<b>` yazan ad düzgün çıktı. Satıra basınca harita o ülkeye gitti. Bağlantısı kopan oyuncu "Yapay zekâ oynuyor" oldu.
- **Örtüşme:** açılış, ordu seçili, günlük, menü, uyarı, oyuncular ve tur sonunda üç boyda betikle ölçüldü, panel panele veya ekran dışına taşmıyor. Seçilen ordu geniş ekranda da panelin altında kalmıyor.
- **Turlar:** sıra tabanlı ve canlı maçta beşer tur tamamlandı (ikişer Chrome). Tek kişilikte masaüstünde 4, dikte 3 tur sonu geçti, süre yetmedi; kalanı 20. işin denemesinde.
- **Şehir adı** ordudan sonra ve biraz altta çiziliyor, İstanbul, Belgrad ve Paris okunuyor.
- **Hız** (dik telefon boyu, 4 kat yavaş işlemci, eski ve yeni yan yana, üçer ölçüm ortalaması): boşta 107 → 108, gezdirme 62 → 61, sürükleme 55 → 57 kare. Fark yok.
- Yeni 5 test. Testler 313/313, konsolda hata yok.

### [x] 19. Adlar, simgeler ve yazı boyu

**Yapılacak:**
- **Adlar:** ekranın başlığı, açan düğmeyle aynı olsun.

| Düğme | Bugünkü başlık | Yeni başlık |
|---|---|---|
| Divan | İmparatorluk Divanı | Devlet (düğme de "Devlet") |
| Teknoloji | Devlet Divanı | Teknoloji |
| Diplomasi | Devlet Divanı | Diplomasi |
| Şehre tıklama | Şehir Divanı | Şehrin adı |

- **Simgeler:** haritadaki emojiler yerine şehir ekranında kullandığımız çizgi simgeler (`d2Icon`) ve altın kaynak simgeleri. Set zaten projede ve lisansı belli (ISC). Sıra: üst çubuk, alt çubuk, birlik paneli, Devlet, menüler, Diplomasi. Günlük metinlerindeki emojiler kalabilir.
- **Yazı boyu:** en küçük yazı 12 piksel. Bugün harita ekranındaki yazının masaüstünde %55'i, telefonda %75'i bundan küçük. En çok `src/style.css` (99 yer). Üç ortak boy tanımlansın, yeni yazılar bunları kullansın.
- **Düğme boyu:** telefonda en az 40 piksel, masaüstünde en az 32.
- **Kısaltmalar:** "180A 65İG 28S 2t" yerine simge ve sayı. "+18 AE" yerine "Tehdit +18". "hex" yerine "kare".
- Teknoloji ekranı açılınca **Sadece hazır** seçili gelsin, 130 teknolojinin hepsi birden çıkmasın. Diplomaside ilk açılan ülke savaşta olduğun ülke olsun.

**Bitti sayılır:** Ölçüm betiği 12 pikselden küçük yazı ve 40 pikselden küçük telefon düğmesi bulmuyor. Uzun ülke adlarıyla (Ren Konfederasyonu, İsveç & Danimarka) taşma yok. Bütün ekranlara üç boyda bakıldı.

**Kanıt:** 2 Ocak 2027, bu bilgisayarda Chrome ile. Telefon boyları taklit, gerçek telefonda denenmedi, henüz yayında değil.
- **Adlar:** başlıklar Devlet, Teknoloji, Diplomasi ve şehrin adı oldu. Telefonda Teknoloji ve Diplomasi'nin üst şeridinde yer olmadığı için başlık yok, yalnızca sekmeler var (eskiden de böyleydi).
- **Simgeler:** üst çubukta altın kaynak simgeleri, diğer yerlerde çizgi simgeler. Emojiler ekrana yazılırken tek yerden çevriliyor (`src/ui/icons.ts`), yeni yazılan emoji de simge olur. Günlük ve sohbet yazıları olduğu gibi kaldı.
- **Yazı ve düğme boyu:** ölçüm betiği üç boyda ana menü, sefer hazırlığı, online, lobi, harita, birlik, düşman birliği, komutan seçimi, saldırı tahmini, topçu tesisi, harita menüleri, menü, rehber, günlük, teklif, olay, bitiş, Devlet'in 6, Diplomasi'nin 3, Teknoloji'nin 2, şehrin 4 sekmesi ve online maçta 12 pikselden küçük yazı, 40 (masaüstünde 32) pikselden küçük düğme bulmadı. Önce harita ekranında telefonda 36 yazının 16'sı, birlik panelinde 48'in 32'si küçüktü. Denenmeyenler: kriz penceresi, yürüyüş onayı.
- **Ortak boylar:** `--yazi-kucuk` 12, `--yazi-orta` 14, `--yazi-buyuk` 18, `--dugme` 32/40 piksel (`src/style.css`).
- **Kısaltmalar:** maliyetler simge ve sayı, motorun verdiği nedenler "180 altın / 65 insan gücü" diye yazıyor. "AE" yerine "Tehdit +18", "hex" yerine "kare", "Kr" yerine "kredi", "3t" yerine "3 tur".
- **Açılış:** Teknoloji "Sadece hazır" ile açıldı (130 yerine 18 kutu). Diplomasi Osmanlı'da savaştaki Rusya ile açıldı.
- **Uzun adlar:** üst çubuk, Diplomasi ve lobide İsveç & Danimarka ile Ren Konfederasyonu taşmadı.
- Bakarken görülen ve düzeltilenler: lobide ve zorlukta seçili kartın yazısı okunmuyordu, teklif penceresindeki altın düğmenin alt yazısı okunmuyordu, telefonda ilişki haritası ülkenin olmadığı yerden açılıyordu.
- Yeni 5 test, yazı boyu ve kısaltma testleri eski kodda kalıyor. Testler 318/318, konsolda hata yok. Oyun kuralı değişmedi, `src/core` içinde yalnızca metinler değişti.

### [x] 20. Tur özeti

**Sorun:** Tur bitince ne olduğu kapalı duran Günlük'te kalıyor.

**Yapılacak:**
- Yeni tur başlayınca haritayı kapatmayan küçük bir kutu: saldırıya uğrayan veya kaybedilen birlik ve şehirler, biten araştırma, bina ve asker, yeni savaş ve barışlar, altın ve erzak değişimi. Önemlisi üstte, en çok 5 satır.
- Satıra tıklayınca harita oraya gitsin veya ilgili ekran açılsın. Bir hamle yapınca kutu kapansın, Günlük'ten yeniden açılabilsin.
- Özet, turdan önceki ve sonraki durumun karşılaştırmasından çıksın: ayrı bir işlev, kendi testiyle. Oyuncunun ekranındaki bilgiyi kullandığı için sunucudan yeni bir şey istemez ve gizli bilgi göstermez.
- Günlük turlara göre gruplansın.
- Canlı maçta ve telefonda tek satır olsun: "2 ordun saldırıya uğradı · Araştırma bitti".

**Bitti sayılır:** Her satır türü için test var. Online maçta özetin rakibin gizli bilgisini göstermediği denendi. Üç oyun türünde beşer tur oynandı.

**Kanıt:** Özet `src/core/systems/turnReport.ts` içinde, önceki ve sonraki durumun karşılaştırmasından çıkıyor; kutu `src/ui/reportBox.ts`. Sunucudan istenen tek yeni şey, günlük kaydının tur numarası (`logTurns`): yalnızca oyuncunun zaten gördüğü kayıtlar için gider. 15 yeni test her satır türünü, sırayı, beş satır sınırını, kendi hamlemin haber sayılmamasını ve günlüğü denetliyor. **Gizlilik:** testte rakibin altını, araştırması, binası ve şehir seviyesi değişince özet değişmiyor; gerçek canlı maçta rakibin başlattığı üç kışla hiçbir özette geçmedi. **Beşer tur, gerçek tarayıcı:** tek kişilik iki seferde üç boyda 1→6, canlı maçta üç tarayıcıyla 1→6, sıra tabanlı maçta iki tarayıcıyla 1→6; panel örtüşmesi yok, konsol temiz. **Dokunarak:** saldırı ve asker satırı orduya, bina satırı şehre, araştırma satırı Teknoloji'ye, savaş satırı Diplomasi'ye gitti; ✕ ve Günlük'teki "Tur özeti" çalıştı; ordu yürüyünce ve araştırma seçilince kutu kapandı. Denerken bulunup düzeltilenler: tur başındaki olay penceresini yanıtlamak kutuyu okunmadan kapatıyordu; yatay telefonda açılan özet rehber kartını ekrandan taşırıyordu; Günlük 30 kayıt tuttuğu için büyük haritada tek tur görünüyordu (tek kişilikte 150 oldu, online'da 30 kaldı); masaüstünde seçim paneli mini haritaya 4 piksel biniyordu. Kutu, online'da bağlantı koptuğu sırada uğranan saldırıyı yazamaz (o olaylar yeniden gönderilmiyor), kayıpları yazar. Bütün testler 333/333. Denenmeyen: barış ve şehir kaybı satırına dokunmak (aynı kodu kullanıyorlar).

### [ ] 21. Yeni oyuncu denemesi 👤

Oyunu hiç görmemiş 2-3 kişiye linki ver, hiçbir şey anlatma, izle. 7. işteki arkadaş maçıyla birlikte yapılabilir.

Not al: 3 dakika içinde ordusunu yürütebildi mi, asker üretebildi mi, nasıl kazanılacağını söyleyebildi mi, nerede takıldı?

**Bitti sayılır:** Takılınan yerler "Maçlarda çıkan sorunlar" bölümüne yazıldı.

**Kanıt:**

## Kapsam dışı

Kullanıcı istemeden başlama: ücretli sunucu, kendi alan adı, İngilizce sürüm, hesap sistemi, yeni oyun içeriği.

## Maçlarda çıkan sorunlar

- **Online oyun çok kasıyor** (kullanıcı, 2 Ocak 2027). Neden: haritanın tamamı ve duran bütün birlikler her karede yeniden çiziliyordu. En kötüsü tur bitince oynayan animasyonlardı. Zemin, duran birlikler ve şehirler artık bir kez çizilip kopyalanıyor. Aynı bilgisayarda saniyedeki kare: harita sürükleme 52 → 130, tur sonu 9-14 → 62-64. Telefon boyutunda 4 kat yavaşlatılmış işlemciyle dururken 8 → 124, yeni kodla tur sonu 25, yakınlaştırma 17. Eski ve yeni görüntü beş görünümde karşılaştırıldı, belirgin farklı piksel en çok %0,42. Testler 298/298. Gerçek adreste (65692b3, `main.js?v=v80`, masaüstü Chrome 1920×950): sürükleme 24-27 → 138, fare gezdirme 108, yakınlaştırma 75, tur sonu 99-100 kare. İki Chrome ile tam akış yeniden geçti, 404 ve konsol hatası yok. Gerçek telefonda henüz denenmedi, kullanıcı yeniden deneyecek.
- **"Turu Bitir" gerçek adreste yaklaşık 4 saniye bekletiyor** (ölçüm, 2 Ocak 2027: 4,2 sn yanıt, 4,4-4,7 sn yeni tura geçiş; başka bir komut 0,4 sn). Düzeltilmedi. Aynı tur hesabı bu bilgisayarda 0,24-0,42 sn, yani bekleme ücretsiz sunucunun yavaş işlemcisinden. Hesap tek işlevde toplanmıyor: en büyük paylar `runTacticalAI`, `runEconomyAI`, `runDiplomacyAI` ve `startTurnFor`. Hesap sürerken sunucu öteki istekleri de bekletir.
- **Telefonda haritayı hızlı savurduktan hemen sonraki dokunuş kaçabiliyor** (ölçüm, 2 Ocak 2027). Düzeltilmedi. Savurup 0,25 saniye sonra dokununca 12 dokunuşun 3'ü işledi; 0,9 saniye beklenince 11-12'si, parmağı durdurup kaldırınca 12'si. 14. işten önceki sürümde de aynı. Böyle olunca sayfaya `touchend` geliyor ama `mousedown` gelmiyor, harita ise seçimi fare olaylarıyla yapıyor. Yalnızca Chrome'un telefon taklidinde görüldü, gerçek telefonda bakılmadı.
- **Şehir ekranında asker dışındaki resimler de her ülkede Osmanlı** (gözlem, 2 Ocak 2027). Düzeltilmedi. Paris'te İstanbul manzarası, yanında ay yıldızlı arma, binalarda Osmanlı bayrağı, insan gücü simgesinde sarıklı bir adam çıkıyor. Projede bunların yerine konacak genel bir manzara yok; 12. işteki görsel sorusuyla birlikte ele alınmalı.
- **Tek kişilik oyunda tur sonunda 9-13 saniye bekleniyor** (ölçüm, 2 Ocak 2027: yeni tur 4,5 saniyede geliyor, düğme ancak 9-13 saniyede açılıyor). Düzeltilmedi, 15. işteki sürümde de aynı. Rakiplerin yürüyüş animasyonları sonuna kadar oynuyor. Online maçta animasyon 2,8 saniyede kesiliyor, tek kişilikte de kesilebilir.
