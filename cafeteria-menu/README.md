# Yemekhane Yönetimi (Menü + Mutfak + Sipariş)

Tek kişilik kullanım için, telefona kurulabilen (PWA), çevrimdışı çalışan **tek uygulama**.
Daha önce ayrı olan üç uygulamayı birleştirir: menü planlayıcı, Mutfaktakip (günlük çıkış raporu) ve sipariş uygulaması.
Veriler yalnızca cihazın tarayıcısında (`localStorage`) saklanır; sunucu yoktur.

## Sekmeler
- **Plan:** aylık otomatik menü, hafta görünümü (kaydır), gün kilitleme, haftayı yenile, tek yemek için öneri (🔄), kalori, PDF/Excel dışa aktarma (↓), "Tekrar özeti"
- **Havuz:** yemek havuzu. **Ana yemekler beş gruba ayrılır:** bakliyat, et, etli sebze, tavuk, etsiz sebze / diğer. Kalori, reçete bağlantısı ve **"yanında olmasın"** (eşlikçi yasağı, ör. mantı ↔ makarna) da buradan.
- **Reçete föyü (PDF):** Mutfak → Reçeteler ekranındaki PDF düğmesi. Çorbalar, ana yemekler (gruplara ayrılmış), yan yemekler, tamamlayıcılar ve ara öğünler için çift sütunlu, "1 prs" miktarlı föy üretir. Reçetesi olmayan havuz yemekleri boş çizgili şablon olarak eklenir (kapatılabilir); bölümler seçilebilir, sağ üste "EK-1" gibi etiket yazılabilir. Miktarlar seçtiğiniz birimde (**kg** ya da **gram**) yazılır (g, ml, kg ve L birbirine çevrilir, 1 ml = 1 gr kabul edilir; adet/paket gibi birimler malzeme adının yanında yazılır) ve 1 prs sütununun yanına istenen porsiyon sayıları (varsayılan 190 ve 83 prs) çarpılmış olarak eklenir.
- **Mutfak:** *Günlük* · *Rapor* (otomatik malzeme hesabı, PDF) · *Reçeteler*
- **Sipariş:** ürün gir ya da menüden sipariş hesapla, kopyala/paylaş; listedeki bir kaleme dokunarak **ürün adı, miktar ve birimi** düzenleyebilirsiniz (aynı ad + birim varsa kalemler birleşir)
- **Ayarlar:** **Kişi sayıları** (öğle, akşam, ara öğün; hafta sonu), **Yasaklar** (her gün için ayrı, Cumartesi ve Pazar dahil; ayrıca öğüne göre: yalnızca öğle ya da yalnızca akşam), eski uygulamalardan veri alma, yedek/geri yükle, uygulamayı kur

## Menü nasıl üretilir? (grup tabanlı, başka kural yok)
1. Ana yemekler **gruplardan** seçilir. Her hafta (Pzt–Paz) gruplar günlere **eşit dağıtılır**; her hafta farklı günlere düşer
   (örn. tavuk hep salı olmaz). Öğle ve akşam aynı gün farklı gruptan olur.
2. Gruptan seçerken **en uzun süredir seçilmemiş** yemek alınır. Geçmiş aylar dahil: gruptaki diğer yemekler seçilmeden
   aynı yemek tekrar etmez. Çorba, yan yemek, tamamlayıcı ve ara öğün de kendi kategorisinde aynı şekilde döner.
3. Tek kural **yasaklardır**: günlere göre, her gün ayrı (ör. Pazartesi tavuk yok, Cumartesi bakliyat yok, Pazar serbest). Yasaklar öğüne de bağlanabilir (ör. bu yemek akşam yemeğine gelmesin, öğle yemeğine gelebilsin). Bir grubu yasaklayıp bazı yemekleri
   **istisna** olarak serbest bırakabilirsiniz (ör. tavuk yasak, hazır paketli tavuk serbest).
3b. **Eşlikçi yasağı:** bir ana yemeğin yanına gelmemesi gereken çorba / yan yemek / tamamlayıcılar seçilir; aynı öğünde birlikte çıkmazlar (elle seçerken uyarı verir).
4. **Grup payı (Ayarlar → Menü çeşitliliği):** *Eşit* (her gruba aynı pay), *Dengeli* (varsayılan: yemeği çok olan gruba biraz daha fazla pay) ya da *Çeşitli*
   (pay, havuzdaki yemek sayısıyla orantılı). Küçük bir grup (ör. 4 yemekli etli sebze) eşit payla ayda 5 kez aynı yemeğe düşer; dengeli modda en çok 3, çeşitli modda 2 kez.
5. **Denge (tercih, yasak değil):** uygun aday yoksa gevşer, menü asla boş kalmaz.
   - **Bakliyat** haftada en fazla 2 kez (öğle + akşam toplamı) ve art arda öğünlerde gelmez; fazlası diğer gruplara dağıtılır.
     Bakliyat gününde bakliyatlı çorba / pilav seçilmez.
   - **Benzer yemekler** (ad kökü ortaksa: *Mantarlı Tavuk Sote* / *Mantarlı Et Sote*, *Kuru Fasulye* / *Taze Fasulye*…) komşu öğün ve günlerde
     (önce ±2 gün, olmazsa ±1) yan yana gelmez. Tavuk/dana gibi et türü ve ızgara/fırın gibi pişirme sözcükleri benzerlik sayılmaz (onlar grup bilgisidir).
   - Aynı öğünde adı benzeyen yemek olmaz (ör. mercimek köftesi + mercimek çorbası, "Mevsim Salata" + "Salata"); aynı gün iki öğünde aynı tür garnitür seçilmez (iki pirinç pilavı, iki makarna).
   - Plan sekmesindeki **Menü dengesi** kartı, elle değiştirdiğiniz menülerdeki ihlalleri de gösterir.
Etiketler ve diğer kurallar kaldırıldı. Grubu seçilmemiş ana yemek menüye otomatik alınmaz.

## Kişi sayıları
Varsayılan: hafta içi öğle 100, akşam 100, **ara öğün 80**; **Cumartesi/Pazar tüm öğünler 50**. Ayarlar (ve Sipariş → "Menüden sipariş hesapla") ekranından değiştirilir.
Mutfak günlüğü, günlük rapor ve sipariş hesabı bunları tarihe göre otomatik uygular (hafta sonu günü açıldığında 50, ara öğün 80).

## Nasıl birleşiyor?
Havuzdaki bir yemeğe reçete bağlanınca: o günün **Mutfak raporu** menüden otomatik hesaplanır (kişi sayısı × 1 kişilik miktar),
ve aynı reçeteler **Sipariş** için haftalık toplam malzemeyi verir. Reçetesiz yemekler hesaba katılmaz ve sarı uyarıyla gösterilir.

## Eski uygulamalardan geçiş
Ayarlar → "Eski Uygulamalardan Veri Al":
- Mutfaktakip: reçeteler ve günlük kayıtlar (aynı alan adındaysa "bu tarayıcıdan", değilse yedek dosyasıyla)
- Sipariş: ürün adları (aynı alan adındaysa otomatik, değilse yapıştırarak)
Adı birebir tutan yemekler reçeteyle otomatik eşleşir; kalanlar önerilerle bağlanır.

## Geliştirme
```bash
npm install
npm run dev
npm test        # motor, mutfak/sipariş hesapları, store testleri
npm run build   # statik çıktı: out/
```
`next.config.mjs` içindeki `basePath` (`/Yemek-men-s-`) GitHub Pages yoluna göredir; PWA ve yazı tipi yolları bunu kullanır.
