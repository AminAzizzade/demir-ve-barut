# Görseller ve yazı tipleri: kaynak ve lisans

Son güncelleme: 2 Ocak 2027

Bu tablo yalnızca kanıtı olanı yazar. Kanıt: dosyanın içindeki bilgi, git geçmişi veya depodaki betik. Kanıtı olmayan yere "bilinmiyor" yazıldı.

| Dosyalar | Ne | Kaynak | Lisans | Dayanak |
|---|---|---|---|---|
| `assets/map_sprites/osmanli7.png`, `west7.png`, `north7.png` | Haritadaki birlik ve şehir çizimleri | ChatGPT (OpenAI) ile üretilmiş | OpenAI kullanım koşulları (ayrıca incelenmedi) | Dosyanın içindeki C2PA imzası: "ChatGPT", "gpt-image", "trainedAlgorithmicMedia". Commit `7507557` |
| `assets/map_sprites/*.svg` (10 dosya) | Birlik ve şehir çizimlerinin yedeği | Bu proje, `scripts/generate_map_sprites.mjs` betiği | Projenin kendisi | Betik depoda. Commit `8c0afc7` |
| `assets/map_sprites/city_*.png`, `unit_*.png` (10 dosya) | Birlik ve şehir görselleri | **Bilinmiyor** | **Bilinmiyor** | `scripts/key_sprites.ps1` başka bir resmin arka planını silip küçültüyor, asıl resimler depoda yok. Commit `8c0afc7` |
| `assets/divan/*.webp` (71 dosya) | Ana menü, bayraklar, bina ve asker resimleri, simgeler | **Bilinmiyor** | **Bilinmiyor** | Dosyalarda kaynak bilgisi yok, belgelerde geçmiyor. Commit `e79a242` |
| `assets/divan2/*.webp` (11 dosya) | Şehir, teknoloji ve diplomasi ekranlarının resimleri | **Bilinmiyor** | **Bilinmiyor** | Dosyalarda kaynak bilgisi yok, belgelerde geçmiyor. Commit `5ad2222` ve `18d4c40` |
| `assets/divan2/f1.woff`, `f2.woff`, `f3.woff` | Source Sans 3 yazı tipi | Adobe | SIL Open Font License 1.1 | Yazı tipinin içindeki ad ve telif kaydı, `assets/divan2/sourcesans3-license.txt` |
| `assets/divan2/f5.woff` | Source Serif 4 yazı tipi | Adobe | SIL Open Font License 1.1 | Yazı tipinin içindeki ad ve telif kaydı, `assets/divan2/sourceserif4-license.txt` |
| Kodun içindeki çizgi simgeler | Lucide simgeleri | Lucide | ISC (bir bölümü MIT, Feather) | `assets/divan2/lucide-license.txt`. Commit `5ad2222` |
| Cinzel, Inter | Yazı tipleri, dosyaları depoda değil | Google Fonts üzerinden yüklenir | Ayrıca incelenmedi | `index.html` |

`assets/units/` içinde görsel yok, yalnızca `README.txt` var.

## Cevap bekleyenler

1. `assets/divan/` ve `assets/divan2/` resimleri nereden geldi? (Örneğin kendin mi ürettin, hangi araçla, yoksa bir siteden mi alındı?)
2. `assets/map_sprites/` içindeki 10 PNG'nin asıl resimleri nereden geldi?

Cevap gelince "bilinmiyor" yazan satırlar güncellenir.
