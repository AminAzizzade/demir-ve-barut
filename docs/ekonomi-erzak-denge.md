# Demir ve Barut — Ekonomi, Ordu Bakımı ve Erzak Denge Kalibrasyonu

Bu belge, 1806 Büyük Avrupa başlangıç ölçümlerinde tespit edilen iki denge kaymasını (**aşırı bol başlangıç erzağı** ve **yüksek sabit devlet altını**) düzeltmek için haftaya uygulanacak kesin katsayıları tanımlar.

---

## 1. Erzak (Tarım) Sıkılaştırması

### Mevcut Sorun (Ölçülen 1806 Verisi)
* Şu an her şehir çiftliksiz bile otomatik `2 + (seviye × 0,5) + ova(1)` = **~4 erzak** üretiyor.
* Bu yüzden 15 şehirli Osmanlı daha 1. turda tek çiftlik kurmadan **70 erzak** üretiyor (`+58 net`) ve 25–30 birliği hiç tarım yatırımı yapmadan besleyebiliyor.
* Sonuç: Çiftlik, Sulama, Tarım Merkezi ve Erzak Ticareti ilk 40–50 turda gereksiz kalıyor.

### Hedef Katsayılar (`src/data/balanceV5.ts` → `FOOD_V5`)
| Parametre | Eski Değer | Yeni Hedef | Etkisi |
|---|---:|---:|---|
| `stateBaseProduction` | 4 | **3** | Küçük devlet tabanı korunur |
| `perCityProduction` | 2,0 | **1,0** | Şehir başı bedava erzak yarıya iner |
| `perCityLevelProduction` | 0,5 | **0,25** | Büyük şehirler yine öne çıkar ama çiftlik şart olur |
| Ova şehri bonusu (`plains`) | +1,0 | **+0,5** | Verimli ovalar hâlâ değerli |
| Çiftlik / Gelişmiş Çiftlik | +3 / +5 | **+3 / +5** *(aynen kalır)* | Tarım yatırımı artık **ana erzak kaynağı** hâline gelir |

### Beklenen 1806 Dengesi
* Büyük devletler 1806’da **~22–35 erzak/tur** ile başlar.
* Mevcut başlangıç ordusu (4–5 birlik → 10–13 erzak) rahatça beslenir ve ambar dolar.
* Ancak **14–20+ birliklik büyük savaş seferberliği** kurmak isteyen oyuncu mutlaka **Çiftlik, Sulama, Tarım Merkezi, Ambar veya Erzak Ticareti** kullanmak zorunda kalır.

---

## 2. Devlet Taban Altını & Şehir Geliri Dengesi

### Mevcut Sorun (Ölçülen 1806 Verisi)
* Sabit `stateBaseGold: 90` tüm ülkelere eşit verildiği için 5 şehirli İtalya (`+176 net`) ve İspanya (`+171 net`), 9 şehirli Avusturya’dan (`+141 net`) daha yüksek net altınla başlıyor.

### Hedef Katsayılar (`src/data/balanceV4.ts` → `ECONOMY_V4`)
| Parametre | Eski Değer | Yeni Hedef | Etkisi |
|---|---:|---:|---|
| `stateBaseGold` | 90 | **60** | Küçük devletler oynanabilir kalır ama büyük güçleri geçmez |
| `cityBaseGold` | 7 | **9** | Büyük imparatorlukların şehir ekonomisi belirginleşir |
| `goldPerCityLevel` | 4 | **4** *(aynen kalır)* | Şehir seviyesi ve Pazar/Banka yatırımı ödüllendirilir |

---

## 3. Ordu Fiyat, Altın Bakım ve Erzak Referans Tablosu (Korunacak Denge)

Mevcut ordu maliyet ve bakım eğrisi dengeli çıktığı için korunur:

| Sınıf (Sv.I → Sv.IV) | Altın Fiyatı | Sanayi | Altın Bakım/Tur | Erzak/Tur | Basım Erzağı (`2×`) |
|---|---:|---:|---:|---:|---:|
| **Milis** | 60 → 135 | 0 → 14 | 4 → 9 | 1 → 2 | 2 → 4 |
| **Piyade** | 120 → 320 | 10 → 48 | 10 → 23 | 2 → 3 | 4 → 6 |
| **Avcı** | 140 → 340 | 12 → 48 | 11 → 24 | 2 | 4 |
| **Hafif Süvari** | 150 → 350 | 12 → 42 | 12 → 25 | 3 | 6 |
| **Ağır Süvari** | 210 → 460 | 24 → 66 | 17 → 34 | 4 | 8 |
| **Topçu** | 180 → 520 | 28 → 105 | 14 → 35 | 3 → 4 | 6 → 8 |
| **Hafif Gemi** | 350 → 1.050 | 45 → 155 | 24 → 65 | 2 | 4 |
| **Ağır Gemi** | 600 → 1.750 | 85 → 245 | 40 → 100 | 4 → 5 | 8 → 10 |
| **Vatan Savunması Milisi** | 0 | 0 | 0 | 0 | 0 |

* **Yedek Ordu:** Altın bakımı **%25**, erzak tüketimi **%20** (XP korunur, savaşta 2 turda geri çağrılır).
