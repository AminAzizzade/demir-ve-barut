# Demir ve Barut

1806 Avrupa'sında geçen, altıgen haritalı sıra tabanlı strateji oyunu. TypeScript ile yazıldı, tarayıcıda çalışır. Hedef: 6-7 kişinin linke tıklayıp birlikte oynadığı, .io tarzı bir web oyunu.

**İşe başlamadan önce oku, bir iş bitince güncelle:**
- [docs/DURUM.md](docs/DURUM.md): nerede olduğumuz ve kullanıcının kararları
- [docs/YAPILACAKLAR.md](docs/YAPILACAKLAR.md): sıralı iş listesi, her işin nasıl doğrulanacağı

## Kullanıcıyla çalışma

- Türkçe yaz. Kısa ve sade anlat.
- Oyundaki bütün metinler ve kod yorumları Türkçe.

## Komutlar

```
npm install
npm run dev      # derler ve http://localhost:5173 adresinde açar
npm run build    # yalnızca tsc
npm test         # derler ve bütün testleri çalıştırır (yaklaşık 1-2 dakika)
node scripts/mac-denemesi.mjs              # 7 sahte oyuncuyla 40 turluk canlı maç (yaklaşık 2 dakika)
node scripts/mac-denemesi.mjs --mode turn  # aynısı sıra tabanlı modda, 10 tur
```

Node 20 veya üstü gerekir. Tek bağımlılık `typescript`. Arayüz kütüphanesi yok.

## Yapı

| Yer | Görevi |
|---|---|
| `src/core/engine.ts` | Oyun motoru, bütün kurallar. Hem tarayıcıda hem sunucuda çalışır |
| `src/core/systems/` | Diplomasi, yapay zekâ, muharebe, ekonomi gibi alt sistemler |
| `src/core/systems/players.ts` | Birden çok insan oyuncu: `switchPlayer`, gelen kutuları, teklif sırası |
| `src/data/` | Ülkeler, birlikler, teknolojiler, senaryolar |
| `src/renderer/` | Canvas haritası ve kamera |
| `src/renderer/spriteCache.ts` | Duran birlik ve şehirlerin hazır resimleri. Görünüşü etkileyen yeni bir şey eklersen `sig` metnine de ekle, zemin için `groundSignature` |
| `src/ui/` | HTML paneller: `hud`, `bottomBar`, `guide`, `reportBox`, `players`, `cityView`, `techView`, `diplomacyView`, `council`, `menus` |
| `src/ui/icons.ts` | Kaynak ve çizgi simgeler. Ekrandaki emojiler `paintIcons` ile simgeye döner, yenisini `ICON_OF` listesine yaz |
| `src/core/systems/turnReport.ts` | Tur özeti: iki durumun karşılaştırması |
| `src/main.ts` | Girdi, çizim döngüsü, arayüz ile motorun bağlantısı |
| `src/mobile.css` | Telefon düzeninin tamamı. CSS dosyaları içinde en son yüklenir |
| `src/net/` | Online istemci, izinli komut listesi, durum farkı |
| `server.mjs`, `server/rooms.mjs` | HTTP sunucusu, odalar, SSE yayını |
| `src/net/playerView.ts` | Bir oyuncunun hangi bilgileri görebileceği |
| `server/limits.mjs` | İstek sınırları ve gerçek adresin bulunması |

## Online nasıl çalışır

- Kararı sunucu verir. İstemci komutu `POST /api/rooms/:kod/action` ile yollar. Sunucu aynı motoru `dist/` içinden çalıştırır ve yeni durumu SSE ile herkese gönderir.
- İlk mesaj tam durumdur, sonrakiler yalnızca farktır (`src/net/statePatch.ts`).
- Rakip oyuncuların gizli alanları gönderilmez. Yeni bir ülke alanı kendiliğinden gizlidir, herkes görsün istersen `PUBLIC_NATION_FIELDS` listesine yaz. Şehir, birlik, tesis ve ordudaki yeni gizli alanı `playerView.ts` içindeki ilgili `mask...` işlevine ekle.
- Günlüğe kaynak, üretim veya emir yazarken `addPrivateLog` kullan. `addLog` herkese görünür.
- Yeni bir oyuncu komutu eklerken adını `src/net/onlineActions.ts` listesine yaz. Argümanları farklıysa `server/rooms.mjs` içindeki `ARG_CHECKS` ve `MAX_ARGS` alanlarına da bak.
- `turn` modu: oyuncular sırayla oynar. Süre sınırsız, 90, 180 veya 300 saniye olabilir, varsayılan 180.
- `live` modu: herkes aynı anda oynar. Tur 60 saniye, maç 40 tur. Turu `engine.resolveLiveRound()` kapatır.
- Hemen Oyna (`POST /api/quick`): açık bir canlı maça sokar, yoksa yeni maç kurar. En çok 7 oyuncu.
- Bağlantısı kopan oyuncunun ülkesini yapay zekâ yönetir, oyuncu dönünce geri alır.
- Render'da (`RENDER=true`) oyuncunun adresi vekil başlıklarından okunur, bilgisayarda doğrudan bağlantıdan.

## Dikkat

- Oyuncu adı ve sohbet gibi kullanıcı metinlerini `innerHTML` içine koymadan önce `escapeHtml` (`src/ui/html.ts`) ile temizle.
- Sunucu yalnızca izinli dosyaları dışarı açar (`isPublicFile`). Yeni bir klasör eklersen orayı da güncelle.
- Yazı ve düğme boyu için `src/style.css` başındaki `--yazi-kucuk`, `--yazi-orta`, `--yazi-buyuk`, `--dugme` değerlerini kullan. En küçük yazı 12 piksel.
- CSS veya `main.ts` değişince `index.html` içindeki `?v=` sayısını artır.
- `assets/` içindeki bir görsel değişince kodda o görselin adresindeki `?v=` sayısını artır veya dosyaya yeni ad ver, yoksa oyuncular bir süre eskisini görür.
- Arayüz değişikliğini masaüstünde ve telefonda (390×844 dik, 844×390 yatay) gözle kontrol et.
- Dokunmatik ekranda fareyle üzerine gelme yok. Saldırıda ilk dokunuş tahmini gösterir, ikincisi saldırır.
- `/data/` çalışan maçların kaydıdır. `/dist/`, `/output/` ve `/data/` git'e girmez.
