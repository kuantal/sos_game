# SOS — Mobil Oyun Arayüzü Yenileme Planı

> Bu belge mevcut mobil düzeni ve yerel oyun akışını temel alır. Çevrim içi oyunda tam ekran ve sade oyun yüzeyi gereksinimleri için [online-multiplayer-plan.md](online-multiplayer-plan.md) geçerlidir; oyun sırasında lobi, uygulama başlığı ve ayrı yan panel gösterilmemelidir.

## Amaç

Mevcut kareli defter görselini koruyarak web arayüzünü telefonda oynanan bir mobil oyun hissine yaklaştırmak. Görünüm dar portre ekranlarda tek elle kullanılabilir, ekranlar arasında net gezinilebilir ve oyun tahtasına odaklı olmalı; masaüstü ve tablet düzeni de korunmalı. Bu yenileme oyun kurallarını veya kayıt biçimini değiştirmez.

## Mevcut durum

- `renderSetup()` oyuncu sayısı, AI, adlar, tahta boyutu ve kâğıt temasını tek uzun formda sunuyor; örnek oynanmış tahta yan panelde.
- `renderGame()` masaüstünde skor paneli ve tahta olarak iki sütunlu. Dar ekranda skor paneli tahtanın üstüne taşınıyor; başlıkta geri al/yeni oyun var ve harf seçimi tahtanın altında.
- Yeni oyun onayı tarayıcının yerel `confirm()` penceresini kullanıyor. Duraklatma/oyun menüsü, özel sonuç ekranı ve uygulama alt gezinmesi yok.
- Vite/TypeScript istemci tarafında çalışıyor; oyun durumu `localStorage` ile korunuyor.

## Tasarım ilkeleri

1. **Önce mobil:** 320–430 px portre görünümünde tek sütun; ana oyun eylemleri başparmak erişiminde ve alt güvenli alanı gözeterek yerleşmeli.
2. **Tahta merkezde:** Oyun sırasında en büyük ve en belirgin öğe kareli defter tahtası olmalı. Gereksiz dikey boşluk ve büyük başlıklar azaltılmalı.
3. **Katmanlı ekranlar:** Kurulum, aktif oyun, duraklatma menüsü ve oyun sonu ayrı görsel durumlar olarak algılanmalı.
4. **Tutarlı defter dili:** Ahşap sıra arka planı, kareli sayfa, mürekkep renkleri ve mevcut kâğıt temaları korunmalı; kontrol/menü kartları oyun tahtasıyla yarışmamalı.
5. **Erişilebilirlik:** Gerçek düğmeler, belirgin odak, ekran okuyucu etiketleri, klavyeyle Escape/Enter, `prefers-reduced-motion` ve en az 44 px dokunma hedefi.

## Ekranlar ve bileşenler

### 1. Oyun kurulumu / ana ekran

- Üstte sade uygulama kimliği ve kısa açıklama.
- Oyuncu modu ve oyuncu sayısı erişilebilir, kompakt seçim kartları.
- İsim/AI ayarları ilgili seçime bağlı şekilde gösterilmeye devam eder.
- Tahta boyutu ve kâğıt teması görsel seçenek kartları olarak kalır; mobilde taşma yapmadan iki sütuna iner.
- Büyük ve kolay erişilen birincil “Oyunu başlat” eylemi ekranın altına yakın durur.
- Oynanmış örnek tahta küçük ekranda ayarlarla çakışmadan alta taşınır; geniş ekranda yan panelde kalır.

### 2. Aktif oyun ekranı

- Kompakt üst HUD: oyun menüsü düğmesi, tur/aktif oyuncu göstergesi ve hamle/tahta bilgisi.
- Skorlar mobilde yatay, yatay kaydırılabilir oyuncu şeridi; masaüstünde mevcut yan panel olarak kalır.
- Tahta ekran genişliğine göre ortalanır ve sığdırılır; büyük tahtalar sayfayı yatay taşırmaz.
- Alt sabit oyun çubuğu: S/O seçimi, aktif harf göstergesi ve geri al. Düğmeler safe-area alt boşluğuyla birlikte en az 44 px olur.
- Harfi sürükleyerek çizme desteği korunur; alt çubuk başparmak bölgesinde durur.

### 3. Duraklatma / oyun menüsü

- Üst HUD’daki menü düğmesi mobilde alt sayfa (bottom sheet), geniş ekranda ortalanmış diyalog açar.
- Eylemler: “Oyuna dön”, “Son hamleyi geri al”, “Yeni oyun”.
- Yeni oyun seçilince uygulama içi onay görünümü gösterilir; mevcut oyun yanlışlıkla silinmez.
- Overlay dışına dokunma ve Escape kapatır; odak menü içinde kalır ve kapanınca açan düğmeye döner.

### 4. Oyun sonucu

- Oyun tamamlanınca kompakt sonuç kartı/overlay: kazanan veya beraberlik, oyuncu skorları.
- “Tekrar oyna” ve “Kuruluma dön” eylemleri belirgin olur.
- Mevcut `game.phase`, `getWinner()` ve skor modeli kullanılmaya devam eder.

## Görsel ve teknik yaklaşım

- Önce mevcut DOM yapısı; gereksiz yeniden render/oyun motoru değişikliği yapılmaz.
- Oyun içi menü ve sonuç için erişilebilir HTML overlay; `hidden`, `role="dialog"`, `aria-modal`, Escape ve odak yönetimi.
- CSS değişkenleriyle kontrol boyutu, alt çubuk yüksekliği, mobil güvenli alan ve z-index katmanları.
- `@media (max-width: 850px)` tablet/tek sütun; `@media (max-width: 560px)` telefon/alt sabit çubuk.
- Masaüstünde mevcut iki sütunlu skor+tahta korunur; mobil düzen açık breakpoint’lerle uygulanır.
- Kullanıcı seçimi ve oyun davranışları önceki sürümle geriye uyumlu kalır.

## Uygulama adımları

1. Kurulum ekranını mobil kart hiyerarşisine göre iyileştir; mevcut ayarları ve örnek tahtayı koru.
2. Oyun HUD’ını ve mobil oyuncu skor şeridini düzenle; alt sabit eylem çubuğunu ekle.
3. Duraklatma menüsü, uygulama içi yeni oyun onayı ve oyun sonucu panelini ekle.
4. Klavye, ekran okuyucu, safe-area ve küçük viewport davranışlarını kontrol et.
5. `npm test` ve `npm run build` çalıştır; 320/375/430 px ve masaüstü genişliğinde taşma/örtüşme denetimi yap.

## Kabul ölçütleri

- 320 px genişlikte yatay sayfa kayması ve kontroller arasında örtüşme yok.
- Mobilde S/O ve geri al kontrolleri oyun sırasında kolay erişilir ve sabit kalır.
- Skor/aktif oyuncu bilgisi tahtayı gereksiz yere aşağı itmeden okunur.
- Yeni oyun menü/onay akışı tarayıcıya özgü `confirm()` penceresi kullanmaz.
- Oyun sonucu ve duraklatma menüsü klavye ve ekran okuyucuyla kullanılabilir.
- Masaüstünde kurulum önizlemesi ve skor/tahta düzeni korunur; oyun kuralları değişmez.
