# Demir ve Barut • Askerî teknoloji ağacı ve birlik açılışları

## Uygulama talimatı

Demir ve Barut projesinde aşağıdaki tasarımı uygula, test et ve ilgili belgeleri güncelle. Bu belge tek başına kullanılabilir.

**Hedef** — Piyade (`infantry`), Avcı (`skirmisher`), Süvari (`cavalry`), Topçu (`artillery`), Donanma (`naval`), Lojistik (`logistics`) ve Komuta (`command`) dallarında her çağda tam 4 evrensel araştırma sun. Her birinde 16, yedisinde 112 araştırma olacak. Eski 36 askerî kayda 76 tane ekle. Diğer 18 evrensel ve 60 ulusal kaydı aynen koru. Sonuç 130 evrensel ve 60 ulusal olmak üzere **190 teknolojidir**. Büyük devlet başına 138, bölgesel devlet başına 133 araştırma erişilebilirdir.

**Sınırlar** — Ulusal araştırmaları çoğaltma. Yeni birlik, çağ, ülke katsayısı, başlangıç ayrıcalığı veya zorunlu araştırma zinciri ekleme. 51 birliğin temel değerlerini ve 9 modernizasyon hattını (25 geçiş) koru. 76 yeni kaydın hiçbiri birliği ikinci kez açmaz (`unlocksUnitIds` yok).

**Maliyet Şablonu (76 yeni teknoloji için):**
- Çağ I: 125 Bilim, 65 Altın, 4 tur
- Çağ II: 200 Bilim, 135 Altın, 6 tur
- Çağ III: 300 Bilim, 235 Altın, 9 tur
- Çağ IV: 420 Bilim, 440 Altın, 12 tur

---

## 1. Düzeltilecek Özel Durumlar
1. **Zırhlı Donanma / Bessemer Hatası (`production.ts`):** `nav_ironclad_fleet` kontrolünde `ind_bessemer_steel` / `bessemer_steel` takma ad olarak kabul edilmemeli; Zırhlı Kruvazör ve Zırhlı Savaş Gemisi yalnızca `nav_ironclad_fleet` + Sv.4 Tersane ile açılır.
2. **`log_rail_mob` Ön Koşulu:** Orijinal taslakta iki kez yazılan `Modern Lojistik Ağı` tek `['log_modern_logistics']` olarak girilecek.
3. **Vatan Savunması Milisi (`homeland_militia`):** Yeni araştırmalarda üretim dışı seferberlik milisi hariç tutulur.
4. **Hareket Bonusu Tavanı:** Yeni teknolojilerden gelen hareket bonusları tur başına toplam `+1` ile sınırlıdır ve kalıcı birikmez.

---

## 2. 76 Yeni Askerî Araştırma Özeti (7 Dal × 4 Çağ × 4 = 112 Askerî)

### Piyade (`infantry` — +9 yeni = 16)
- `inf_line_drill` (I, —): Yanında dost düzenli piyade varsa düzenli piyadeye +2 savunma.
- `inf_volley` (I, `inf_line_drill`): Hareket etmeden saldıran düzenli piyadeye +2 saldırı.
- `inf_percussion` (II, —): Düzenli piyadenin karşı ateşine +2 saldırı.
- `inf_battalion` (II, `inf_percussion`): Yeni üretilen düzenli piyadeye +5 XP.
- `inf_minie` (III, —): Yivli/Muhafız Piyadesine piyadeye karşı +2 saldırı.
- `inf_open_order` (III, `inf_minie`): Düzenli piyadeye topçu ateşine karşı +3 savunma.
- `inf_breech_loading` (IV, `inf_advanced_weapons`): Yivli/Muhafız Piyadesinin karşı ateşine +3 saldırı.
- `inf_metal_cartridges` (IV, —): Yivli/Muhafız Piyadesi modernizasyonunda sanayi maliyetinden 3 düş.
- `inf_field_tactics` (IV, `inf_metal_cartridges`): Yanında dost avcı varsa düzenli piyadeye +3 savunma.

### Avcı (`skirmisher` — +16 yeni = 16, yeni dal!)
- `sk_light_training` (I, —): Yeni üretilen avcıya +5 XP.
- `sk_terrain` (I, `sk_light_training`): Avcıya ormanda +2 savunma.
- `sk_aim` (I, —): Hareket etmeden saldıran avcıya +2 saldırı.
- `sk_scouts` (I, `sk_aim`): Yanında dost hafif süvari varsa avcıya +2 savunma.
- `sk_marksman_school` (II, `sk_light_training`, `inf_regular_army`): Yeni üretilen Eğitimli Nişancıya +8 XP.
- `sk_select_fire` (II, `sk_marksman_school`): Avcıya düşman topçusuna karşı +2 saldırı.
- `sk_cover` (II, —): Avcıya tepede +2 savunma.
- `sk_company` (II, `sk_cover`): Yanında dost birlik bulunmayan avcıya +2 savunma.
- `sk_precision` (III, `sk_marksman_school`, `inf_rifled_muskets`): Keskin Nişancı & Seçkin Avcıya piyadeye karşı +2 saldırı.
- `sk_sights` (III, `sk_precision`): Avcının karşı ateşine +2 saldırı.
- `sk_mountain` (III, —): Tepeden saldıran avcıya +2 saldırı.
- `sk_moving_fire` (III, `sk_mountain`): O tur hareket ettikten sonra saldıran avcıya +2 saldırı.
- `sk_modern_rifles` (IV, `sk_precision`, `inf_advanced_weapons`): Keskin Nişancı & Seçkin Avcıya +2 saldırı.
- `sk_recon` (IV, `sk_modern_rifles`): Kendi toprağı dışında tura başlayan avcıya +1 hareket.
- `sk_raids` (IV, —): Avcıya ikmal birliklerine karşı +4 saldırı.
- `sk_elite_school` (IV, `sk_raids`): Yeni üretilen Seçkin Avcıya +12 XP.

### Süvari (`cavalry` — +10 yeni = 16)
- `cav_blades` (I, —): Süvariye düşman süvarisine karşı +2 saldırı.
- `cav_charge` (I, `cav_blades`): Ova hücresindeki hedefe saldıran ağır süvariye +2 saldırı.
- `cav_breeding` (II, —): Yeni süvari üretiminin altın maliyetinden 10 düş.
- `cav_flanking` (II, `cav_breeding`): Hedefe başka bir dost birlik daha bitişikse süvariye +2 saldırı.
- `cav_breastplates` (III, `cav_modern_doctrine`): Ağır süvariye düzenli piyadeye karşı +2 savunma.
- `cav_carbines` (III, —): Hafif süvariye avcılara karşı +2 saldırı.
- `cav_deep_recon` (III, `cav_carbines`): Hafif süvariye düşman ikmal birliklerine karşı +3 saldırı.
- `cav_modern_carbines` (IV, `cav_imperial_cavalry`): Hafif süvariye piyadeye karşı +2 saldırı.
- `cav_detached` (IV, —): Yanında dost birlik bulunmayan hafif süvariye tur başında +4 moral.
- `cav_elite_training` (IV, `cav_detached`): Yeni üretilen IV. kademe süvarilere +12 XP.

### Topçu (`artillery` — +9 yeni = 16)
- `art_math` (I, —): Tam menzilden saldıran topçuya +2 saldırı.
- `art_battery` (I, `art_math`): Başka bir dost topçuya bitişik topçuya +2 saldırı.
- `art_horse_transport` (II, —): Hafif süvariye bitişik başlayan Hafif Sahra Topu / Sahra Topçusuna +1 hareket.
- `art_shells` (II, `art_horse_transport`): Topçu piyadeye can hasarı verdiğinde hedef 2 ek moral kaybeder.
- `art_sights` (III, —): Hareket etmeden saldıran topçuya +2 saldırı.
- `art_counter_battery` (III, `art_sights`): Topçuya düşman topçusuna karşı +3 saldırı.
- `art_breech` (IV, `art_steel_guns`): Ağır Çelik Topçuya +3 saldırı.
- `art_ballistics` (IV, —): 3 hücre uzaklıktaki hedefe karşı topçuya +2 saldırı.
- `art_bombardment` (IV, `art_ballistics`): Ağır Bombardıman kullanan topçuya kale hedeflerinde +4 saldırı.

### Donanma (`naval` — +9 yeni = 16)
- `nav_sails` (I, —): I ve II. kademe gemilere tur başında +1 hareket.
- `nav_line_battle` (I, `nav_sails`): Başka bir dost ağır gemiye bitişik ağır gemiye +2 savunma.
- `nav_frigate_design` (II, `nav_grand_warships`): Yeni üretilen Fırkateyne +10 XP.
- `nav_shells` (II, `nav_frigate_design`): Gemilere I ve II. kademe düşman gemilerine karşı +3 saldırı.
- `nav_screw` (III, `nav_steam_engine`): III. kademe gemilere tur başında +1 hareket.
- `nav_steam_line` (III, `nav_screw`): Buharlı Hat Gemisine hafif gemilere karşı +3 saldırı.
- `nav_steel_guns` (IV, `nav_ironclad_fleet`): IV. kademe gemilere +3 saldırı.
- `nav_turrets` (IV, —): IV. kademe gemilerin karşı ateşine +3 saldırı.
- `nav_heavy_build` (IV, `nav_turrets`): Yeni IV. kademe ağır gemilerin sanayi maliyetinden 10 düş.

### Lojistik (`logistics` — +12 yeni = 16)
- `log_stores` (I, `log_supply_convoys`): Devlete toplam +10 erzak depolama kapasitesi.
- `log_pack_animals` (I, —): İkmal Arabasına kendi toprağında tur başında +1 hareket.
- `log_rations` (I, `log_pack_animals`): Ülkenin pozitif toplam askerî erzak tüketiminden turda 1 düş.
- `log_roads` (II, `log_field_depots`): Dost şehirde tura başlayan düzenli piyadeye +1 hareket.
- `log_hospitals` (II, —): İkmal birliğine bitişik düzenli piyade tur başında 2 can yeniler.
- `log_organization` (II, `log_hospitals`): İkmalsizliğin yol açtığı pozitif can kaybından birlik başına 1 düş.
- `log_telegraph` (III, `log_railroads`): Generale bitişik kara birlikleri tur başında 3 moral yeniler.
- `log_shipping` (III, —): Dost limanına bitişik ikmal birliğine tur başında +1 hareket.
- `log_central_depots` (III, `log_shipping`): Devlete toplam +20 erzak depolama kapasitesi.
- `log_rail_mob` (IV, `log_modern_logistics`): Demiryolu İstasyonu bulunan dost şehirde tura başlayan topçuya +1 hareket.
- `log_medical` (IV, —): İkmal alanında ve düşmanla temassız kara birlikleri tur başında 2 can yeniler.
- `log_remote` (IV, `log_medical`): Kendi toprağı dışında ikmalsizliğin yol açtığı pozitif moral kaybından 2 düş.

### Komuta ve Doktrin (`command` — +11 yeni = 16)
- `cmd_maps` (I, `cmd_corps_system`): Generale bitişik avcılara tur başında +1 hareket.
- `cmd_officer_drill` (I, —): Yeni üretilen düzenli piyadeye +4 XP.
- `cmd_combined` (I, `cmd_officer_drill`): Aynı anda dost topçu ve süvariye bitişik düzenli piyadeye +2 saldırı.
- `cmd_reserve` (II, —): Yeni üretilen milislere +6 XP.
- `cmd_staff_training` (II, `cmd_reserve`): Generalin komuta alanında tura başlayan kara birlikleri 3 moral yeniler.
- `cmd_intelligence` (III, `cmd_general_staff`): Hedefe dost avcı bitişikse topçuya +2 saldırı.
- `cmd_mobilization` (III, —): Eğitimli Milis & Ulusal Muhafız üretiminde iş gücü maliyetinden 5 düş.
- `cmd_front` (III, `cmd_mobilization`): Dost ikmal birliğine bitişik kara muhariplerine +2 savunma.
- `cmd_delegation` (IV, `cmd_modern_command`): Generalin komuta alanı dışındaki düzenli piyadeye +2 savunma.
- `cmd_operations` (IV, —): Generalin komuta alanındaki topçuya +2 saldırı.
- `cmd_general_mobilization` (IV, `cmd_operations`): Yeni üretilen Ulusal Muhafıza +10 XP (Vatan Savunması Milisi hariç).
