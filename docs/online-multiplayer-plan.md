# SOS — Çevrim içi Çok Oyunculu ve Tam Ekran Planı

## 1. Amaç

Mevcut SOS oyununu aynı cihazda oynanan deneyimden, çevrim içi 2–4 oyunculu oyuna genişletmek. Oyuncular çevrim içi bekleyen oyuncuları görebilmeli, davet isteği gönderebilmeli ve daveti kabul ederek odaya katılabilmeli. Eşleşecek oyuncu bulunamazsa oyuncu beklemek zorunda kalmadan yapay zekâya karşı oyuna geçebilmeli.

Aktif oyun görünümü isteğe bağlı gerçek tam ekranı desteklemeli. Oyun sırasında uygulama başlığı, tanıtım metinleri, lobi veya yan paneller görünmemeli; yalnızca oyun yüzeyi (tahta, gerekli skor/sıra bilgisi ve oyun kontrolleri) kalmalı. Telefonda tek ekran içinde, kaydırmasız ve dokunmaya uygun kullanım hedeflenmeli.

Bu belge özellik kapsamı ve kabul ölçütlerini tanımlar. Uygulama iskeleti eklendi; üretim sunucusu/DB dağıtımı ve iki gerçek tarayıcıyla uçtan uca doğrulama bu kod değişikliğinin dışındadır.

## Uygulama durumu

- Express + Socket.IO API, PostgreSQL migration’ı ve yerel bellek tabanlı geliştirme deposu eklendi. Üretimde `DATABASE_URL` zorunludur; GitHub Pages API barındırmaz.
- Konuk oturumu `HttpOnly` çerezle doğrulanır. Socket bağlantısında oturum ve tam `Origin` kontrolü; API/Socket hız sınırları, sıkı Zod payload şemaları, güvenlik başlıkları ve sunucu tarafı oda üyeliği/hamle doğrulaması vardır.
- Lobi; oynama görünürlüğü, aynı ayarlarla hızlı eşleşme, oyuncuya davet, süreli tek kullanımlık davet bağlantısı, hazır odası ve oda ayarlarını destekler. Hızlı eşleşme iki oyuncuyu eşler; davet odaları 2–4 oyuncuya kadar çıkar.
- Her kabul edilmiş çevrim içi hamle sunucuda uygulanır; `moveId` kayıtları snapshot’ta tutulur ve tekrar gönderim yeni hamle oluşturmaz. Çevrim içi undo kapalıdır.
- Oyuncu bulunamadığında lobi üzerinden mevcut yerel AI motoruna geçilebilir. AI hamleleri bu modda yerel istemcide kalır; insan eşleşme kuyruğuna AI eklenmez.
- Bekleme odası/aktif oyun görünümü, reconnect snapshot’ı, kısa kopma toleransı ve isteğe bağlı gerçek tam ekran + viewport görünümü eklendi.
- Doğrulama kapsamı: oyun servisi güvenlik testleri dahil `npm test` ve `npm run build`. Gerçek PostgreSQL, TLS, tarayıcılar arası socket bağlantısı ve mobil cihaz testi dağıtım öncesi ayrıca yapılmalıdır.

## 2. Mevcut proje ve etki

- İstemci Vite + TypeScript ile çalışıyor; oyun kuralları `src/game.ts`, AI `src/ai.ts`, DOM arayüzü `src/main.ts` içinde.
- Oyun durumu şu anda `localStorage`’da saklanıyor ve hamleler istemcide uygulanıyor. Bu yaklaşım tek cihazlı oyuna uygundur; çevrim içi oyunda tek başına güvenilir kaynak olamaz.
- Projede şu anda sunucu, kullanıcı kimliği, oda/lobi, ağ iletişimi veya çevrim içi kayıt katmanı yok.
- Yalnızca GitHub Pages gibi statik barındırma canlı oyuncu listesi ve gerçek zamanlı oda sunamaz. İstemciye ek olarak HTTPS destekli, sürekli çalışan bir sunucu gerekir.
- Mevcut 2–4 oyuncu kuralları, oyun tahtası, kâğıt temaları ve AI hamle seçimi yeniden kullanılabilir; sunucuya taşınması veya sunucudan çağrılması gerekir.

## 3. Önerilen ilk sürüm kapsamı

### Dahil

- 2–4 kişilik çevrim içi oda ve oyuncu hazır durumu.
- Takma adlı hızlı/konuk profil; başlangıçta parola veya sosyal giriş zorunlu değil. İstemci kimliği tek başına kimlik doğrulama sayılmaz; oturum belirteci `HttpOnly`, `Secure`, uygun `SameSite` ayarlı çerezde tutulur, URL’ye veya loglara konmaz.
- Kullanıcı çevrim içi ve “oynamaya açık” durumunu seçince, lobi yalnızca bu oyuncuları bekleyen oyuncular listesinde gösterir.
- Listeden oyuncuya davet isteği gönderme; alıcının kabul/ret seçimi, gönderenin daveti iptal etmesi ve süresi dolan/yanıtsız davetin kapanması.
- Odaya katılım için kopyalanabilir/paylaşılabilir davet bağlantısı; bağlantı oda ve tek kullanımlık ya da süreli davet belirteci taşır.
- Hızlı eşleşme kuyruğu; oyuncu sayısı ve bekleme süresi bilgisi.
- Bekleme sırasında “AI ile oyna” seçeneği; oyuncu isterse eşleşmeden ayrılıp mevcut AI rakiplerinden birine karşı hemen başlar. Oyuncu yokken otomatik olarak insan eşleşmesini iptal etme yok.
- Oyuncu adları, sıra ve skorları gösteren kompakt oyun HUD’ı.
- Tam ekranı aç/kapat düğmesi; tarayıcı API’si desteklenmez veya reddedilirse tam ekran benzeri uygulama düzenine geri dönüş.
- Bağlantı kesilmesi, yeniden bağlanma ve sunucudan güncel oyun durumunu geri yükleme.
- Oda sahibi tahta boyutu/tema seçer; oyun başladıktan sonra ayarlar kilitlenir.

### İlk sürüm dışında

- Kalıcı arkadaş listesi, kullanıcı arama ve hesap kurtarma.
- Dereceli eşleştirme, sıralama, lig, turnuva ve oyun geçmişi arşivi.
- Sohbet, sesli/görüntülü iletişim, izleyici modu ve oyun içi sosyal akış.
- Birden çok sunucu örneğinde dağıtık presence/oda ölçekleme; ilk sürüm tek sunucu örneğiyle sınırlı.
- Çevrim içi oyunda tek taraflı hamle geri alma. İleride iki tarafın da onayladığı geri alma isteği ayrı özellik olarak ele alınabilir.

## 4. Kullanıcı akışları

### 4.1 Oyuncu bulma ve davet

1. Kullanıcı adını belirler ve “Çevrim içi oyna” ekranına geçer.
2. Lobi, oynama izni açık ve başka bir odada olmayan çevrim içi oyuncuları listeler. Kullanıcı görünürlüğünü istediği zaman kapatabilir.
3. Kullanıcı bir oyuncuya davet isteği gönderir veya hızlı eşleşme kuyruğuna girer.
4. Alıcıya uygulama içi davet kartı gösterilir; kabul ederse davet edenin odasına katılır, reddederse oda açığa çıkmaz ve gönderen bilgilendirilir.
5. Davet eden oda ayarlarını seçer ve oyuncular hazır olduğunda oyunu başlatır. Oda sahibi olmayan oyuncular hazır/bekliyor durumunu değiştirebilir.
6. Davet bağlantısı, uygulama dışında paylaşım veya oyuncu listesinde görünmeyen kişileri çağırma için kullanılabilir. Geçersiz, iptal edilmiş veya süresi geçmiş bağlantılar odaya sokmaz.

### 4.2 Oyuncu bulunamazsa AI

- Hızlı eşleşme ekranında bekleme süresi görünür ve “AI ile oyna” eylemi her zaman erişilebilir olur.
- Ürün kararı olarak, insan oyuncu aramasını örneğin 20 saniye sonra öne çıkan bir öneriyle sun; bu bir zorunlu zaman aşımı değildir. Oyuncu insan eşleşmesini sürdürmeyi, aramayı iptal etmeyi veya AI oyununa geçmeyi seçer.
- AI oyununa geçişte arama kuyruğu ve bekleyen davetler temiz biçimde kapatılır; çevrim dışı/yerel AI oyunundaki üç zorluk seviyesi korunur.

### 4.3 Çevrim içi oyun ve çıkış

- Oda başladığında istemci yalnızca oyun görünümüne geçer; lobi ve kurulum arayüzü ekranda kalmaz.
- Oyun bitince sonuç, skor ve “tekrar oyna / lobiye dön” eylemleri oyun yüzeyinde sunulur.
- Oyuncu menüden çıkarsa oda sahibine/diğer oyunculara ayrılma durumu bildirilir. Oda sahibinin ayrılma kuralı: MVP’de oda kapanır ve kalan oyunculara sonuçlandırma bildirimi gösterilir; devam eden odanın sahipliğini devretme daha sonraki sürüme bırakılır.

## 5. Aktif oyun görünümü: tam ekran ve sade HUD

### Ekranda kalacaklar

- Tahta: mümkün olduğunda görünür alanın büyük bölümünü kullanır; sayfa kendisi dikey/yatay kaymaz.
- İnce HUD: oyuncu adları ve skor, aktif sıra, bağlantı durumu. HUD tahta ile rekabet etmeyecek kadar kompakt; dar ekranda tek satır/yatay şerit.
- Oyun kontrolleri: S/O seçimi ve menü/çıkış. Çevrim içi oyunda “Geri al” doğrudan hamle yapmaz; MVP’de gizlenir. Bir sonraki sürümde uzlaşmalı geri alma isteği olabilir.
- Tam ekranı aç/kapat kontrolü; tam ekrana geçildiğinde aynı kontrol veya menü üzerinden çıkış.
- Sonuç görünümü yalnızca oyun bittiğinde.

### Oyun sırasında gizlenecekler

- Uygulama logosu ve genel üst menü, pazarlama/açıklama metinleri, kurulum kartları, önizleme tahtası, ayrı yan skor paneli ve lobi listesi.
- Tahtayla doğrudan ilgili olmayan istatistikler, oyun geçmişi veya bildirim merkezi.
- Bağlantı durumu normalde sabit bir panel olmaz; sorun olduğunda HUD içinde küçük durum göstergesi, işlem gerektiğinde geçici ve kapatılabilir bildirim kullanılır.

### Tam ekran ve mobil davranış

- Tam ekran, kullanıcının açık tıklamasıyla `requestFullscreen()` üzerinden istenir; sayfa yüklenirken kendiliğinden açılmaz. `fullscreenchange` ile arayüz durumu eşitlenir.
- API/izin desteği olmayan tarayıcılarda oyun kabuğu `100dvh`/viewport ve safe-area değerleriyle tam ekran benzeri görünür; işlev tam ekran varmış gibi devam eder.
- Mobil portrede tahta, üst HUD ve alt kontrol çubuğu aynı görünür alana sığdırılır. Oyun sayfasında gereksiz dış kaydırma olmaz; büyük tahtalar için yalnızca tahta içi kaydırma/pan uygulanır.
- Tahta hücreleri ekran alanı ve tahta ölçüsüne göre ölçeklenir. Küçük ekranlarda kullanılabilirlik testi sonucu varsayılan çevrim içi boyut 10×10 önerilir; 20×20 seçeneği korunur.
- Alt kontroller safe-area boşluğunu dikkate alır ve en az 44×44 CSS piksel dokunma hedefi sunar. Yatay kullanımda da kontroller tahtanın üstüne binmez.
- Cihaz yönü değiştiğinde tahta yeniden ölçülür; sanal klavye açıkken ad girişi lobi ekranındadır, oyun görünümünü etkilemez.
- Klavye odağı görünür kalır; Escape’in tarayıcı tam ekranından çıkması ve oyun menüsü davranışı çakışmadan ele alınır. `prefers-reduced-motion` desteklenir.

## 6. Teknik mimari önerisi

### İstemci

- Vite + TypeScript korunur.
- Oyun modu açıkça ayrılır: yerel oyun mevcut `GameState` ile, çevrim içi oyun sunucu snapshot’ı ve realtime bağlantısıyla çalışır. İki modu aynı yerel kayıt anahtarına yazma.
- Arayüz durumu: `setup`, `lobby`, `invite-pending`, `room`, `playing`, `reconnecting`, `finished`.
- Çevrim içi istemci sunucuya yalnızca oyuncu niyeti/hamle isteği gönderir; skoru, sırayı veya hamle geçerliliğini kendisi kesinleştirmez.

### Sunucu

- Öneri: Node.js + TypeScript üzerinde HTTPS API ve Socket.IO gerçek zamanlı bağlantı. Bu, mevcut TypeScript bilgisiyle uyumludur; bağlantı kopması/yeniden bağlanma ve oda kanalları yönetimini kolaylaştırır.
- Sunucu oyun kurallarının otoritesidir: her hamleyi doğrular, mevcut `playMove`/SOS tarama kurallarını ortak bir modüle taşır veya aynı kuralları doğrulanmış sunucu paketi olarak kullanır; sonra yeni `GameState` snapshot’ını tüm odaya yayınlar.
- İlk dağıtım tek sunucu örneğiyle başlayabilir; konuk profilleri, davetler ve oda/oyun snapshot’ları için PostgreSQL baştan kullanılır. Presence ilk sürümde sunucunun belleğinde tutulabilir. Yatay ölçekleme gerekirse Redis tabanlı Socket.IO adapter/presence ve oda yönlendirme eklenir.
- Ön uç statik olarak ayrı yayımlanabilir; API ve socket uçları HTTPS/WSS olmalı, CORS yalnızca izin verilen web kökenlerine açılmalı.

Yerel geliştirme `npm run dev` ile Vite ve API’yi birlikte çalıştırır. Üretim için `npm run build` hem `dist/` statik dosyalarını hem `dist-server/` Node çıktısını hazırlar; API ayrıca PostgreSQL ile HTTPS arkasında barındırılmalıdır. Farklı site kökenlerinde `VITE_ONLINE_SERVER_URL`, tam `ALLOWED_ORIGINS`, `SESSION_COOKIE_SAMESITE=none` ve TLS gerekir. Yalnızca GitHub Pages’te yayımlanan istemci çevrim içi servisi çalıştırmaya yetmez.

### Kalıcı veri ve presence

- MVP veri varlıkları (PostgreSQL): `GuestProfile` (takma ad, sunucu kimliği, görünürlük tercihi), `Room` (ayarlar, oyuncu yuvaları, durum), `Invite` (gönderen, alıcı, oda, durum, sona erme zamanı), `GameSnapshot`/`Move` (sunucu sıralı oyun durumu ve hamleler). Şema değişiklikleri migration’larla yönetilir.
- Oyun durumu her kabul edilmiş hamleden sonra saklanmalı; yeniden bağlanan oyuncu aynı odanın güncel snapshot’ını almalı.
- Bekleyen oyuncu listesi ve bağlantı heartbeat’leri geçici presence verisidir. İstemci sekmesi kapanınca çevrim dışı sayılmalı; stale kayıtlar zaman aşımıyla temizlenmeli.
- Konuk profilinin oturumu bu cihaz/tarayıcıya bağlıdır. Kalıcı arkadaşlık veya cihazlar arası kurtarma istenirse sonraki aşamada hesap/kimlik sağlayıcısı eklenir.

## 7. Temel realtime olay sözleşmesi

Olay adları taslak niteliğindedir; implementasyon öncesi tipli şema olarak sabitlenmelidir.

| İstemci → sunucu | Sunucu → istemci | Amaç |
| --- | --- | --- |
| `profile:update`, `presence:set` | `presence:list`, `presence:changed` | Takma ad ve listede görünür olma |
| `matchmaking:join`, `matchmaking:leave` | `matchmaking:status`, `matchmaking:matched` | Hızlı eşleşme kuyruğu |
| `invite:send`, `invite:accept`, `invite:decline`, `invite:cancel` | `invite:received`, `invite:updated`, `room:joined` | İstek yaşam döngüsü |
| `room:create`, `room:join`, `room:ready`, `room:start`, `room:leave` | `room:state`, `room:error`, `room:closed` | Oda ve hazır durumu |
| `game:move` | `game:state`, `game:move-rejected`, `game:finished` | Sunucu doğrulamalı hamle ve sonuç |
| `session:resume` | `session:restored`, `session:expired` | Yeniden bağlantı ve durum kurtarma |

Her oyun hamlesi `roomId`, benzersiz `moveId`, satır/sütun ve S/O harfini taşır. Sunucu hamleyi bir kez işler, artan `revision`/hamle numarası verir; yinelenen `moveId` aynı hamleyi ikinci kez uygulamaz. Eski revision gören istemci yeni snapshot ister.

## 8. Güvenlik, kötüye kullanım ve gizlilik

Çevrim içi sürüm için tehdit modeli en az aşağıdaki saldırı sınıflarını kapsamalı. Sunucu güvenilir otoritedir; istemci arayüzü veya tarayıcıda saklanan değerler güven sınırı değildir.

| Tehdit/saldırı sınıfı | Planlanan savunma |
| --- | --- |
| Sahte hamle, sıra/puan/oyuncu kimliği değiştirme, istek tekrarı | Oturum ve oda üyeliğini sunucuda doğrula; sıra, koordinat, harf, boş hücre ve oyun aşamasını sunucuda yeniden denetle. İstemciden gelen skor/state kabul etme. `moveId` ve `revision` ile yinelenen/eski istekleri etkisizleştir; AI hamlelerini de sunucuda uygula. |
| Odaya yetkisiz katılma veya oda kimliklerini tahmin etme | Rastgele, yüksek entropili oda/davet kimlikleri kullan; oda kimliğini tek başına yetki kabul etme. Her olayda oda üyeliği ve rolü doğrula; davetleri süreli ve tek kullanımlık yap, belirteçleri sunucuda hash’li sakla ve iptal edilebilir kıl. |
| Konuk oturumu çalma/ele geçirme | Oturum belirtecini `HttpOnly; Secure` çerezde tut, URL/localStorage/loglardan uzak tut; TLS zorunlu, süre ve yenileme politikası belirli olsun, çıkışta geçersizleştir. WebSocket handshake’de oturumu doğrula; `Origin` kontrolü uygula. Kalıcı hesap gelirse ayrı tehdit incelemesi yap. |
| XSS ve zararlı kullanıcı adı/metin | Takma ad ve diğer kullanıcı metnini uzunluk/karakter bakımından doğrula ve DOM’a metin olarak/kaçışlı biçimde yerleştir; çalıştırılabilir HTML kabul etme. CSP ve uygun güvenlik başlıkları ekle; istemci bağımlılıklarını güncel tut. |
| CSRF, sahte kökenden API/WebSocket isteği | Yalnızca izinli origin’lere CORS; WebSocket `Origin` doğrulaması. Çerezle kimlik doğrulanan durum değiştiren HTTP isteklerinde `SameSite` ve CSRF koruması uygula; hassas eylemlerde origin/CSRF belirteci doğrula. CORS’u kimlik doğrulama yerine kullanma. |
| Davet spam’i, oyuncu adı taklidi, listeden rahatsız etme | Kullanıcı/oturum ve IP başına davet/oda oluşturma hız sınırı, alıcı başına bekleme süresi, sessize alma/engelleme veya raporlama kancası. Yalnızca açıkça görünür olmayı seçen uygun durumdaki oyuncuları listele; daveti kabul etmeden odaya katma. |
| DoS, olay/payload seli ve kaynak tüketimi | Socket ve IP başına bağlantı/olay hız sınırı; payload boyutu, alan sayısı ve metin uzunluğu sınırı; oda başına oyuncu/olay sınırı, idle timeout ve backpressure. Sağlayıcı seviyesinde DDoS koruması ve alarm ekle; sınırlar yapılandırılabilir olsun. |
| SQL injection veya bozuk/çok büyük veri | PostgreSQL sorgularında parametreli sorgu/ORM güvenli bağlama kullan; tüm socket/API mesajlarını şema doğrulamasından geçir, sayısal aralık ve dizi/payload limitlerini uygula. DB hesabına en az gerekli yetkileri ver. |
| Gizli bilgi sızıntısı ve tedarik zinciri riski | Secret’ları kaynak koda koyma; ortam/secret store kullan, erişimi sınırla ve rotasyon planla. Bağımlılık taraması ve güncelleme süreci ekle; üretim loglarında oturum/davet belirteci, tam IP veya gereksiz kişisel veri yazma. |

Ek kontroller:

- Bütün API ve WebSocket trafiği HTTPS/WSS üzerinden çalışmalı; hata yanıtları iç stack trace veya veritabanı ayrıntısı sızdırmamalı.
- Oda/davet/oyun verisine erişim her istekte sunucu tarafında yetkilendirilmeli; “gizli URL” tek başına erişim kontrolü değildir.
- Kullanıcı listesinde takma ad ve gerekli oyun durumu dışında bilgi gösterilmemeli. Presence geçici tutulmalı; oyun/davet saklama süresi ve silme politikası belirlenmeli.
- Güvenlik olayları (çok sayıda başarısız davet/oda erişimi, hız sınırı aşımı, anormal bağlantı sayısı) belirteç veya hassas veri kaydetmeden izlenmeli ve alarm üretmeli.
- Bu kontroller temel bir ürün güvenliği tabanıdır; üretim yayını öncesinde seçilen barındırma ortamı ve kimlik modeline göre ayrıca güvenlik incelemesi yapılmalı.

## 9. Hata ve kesinti senaryoları

- **Oyuncu bağlantısı gitti:** Oda en az 60 saniye bekleme durumuna geçer; bağlantı gelince oturum doğrulanıp son snapshot gönderilir. Süre dolarsa oda sahibi devam/oyunu bitir kararını alır veya MVP kuralına göre oyun sonuçlandırılır.
- **Oda sahibi çıktı:** MVP’de oda kapanır; kalan oyunculara açıklayıcı sonuç ekranı gösterilir. İstemcide sessizce yerel oyuna dönüş yapılmaz.
- **Sunucu hamleyi reddetti:** Tahta son sunucu snapshot’ına döner ve kısa hata mesajı gösterilir.
- **Ağ yok:** Yeniden bağlanma durumu HUD’da görünür; bağlantı kurulana kadar hamle kontrolleri devre dışı kalır. Çevrim dışı hamle kuyruğu oluşturulmaz.
- **Davet oda doluyken kabul edildi:** İstemciye oda dolu/sona erdi yanıtı verilir; oyuncu lobiye geri döner.
- **Sekme yenilendi:** Geçerli oturumla oda yeniden bulunur; yoksa davet/lobi ekranına kontrollü dönüş yapılır.

## 10. Uygulama aşamaları

1. **Ürün ve sınırlar:** Konuk kimliği, bekleyen oyuncu görünürlüğü, davet süresi, eşleşme davranışı, bağlantı kesintisi ve oda sahibi ayrılma kurallarını kesinleştir.
2. **Oyun motoru sınırı:** Kuralları istemci ve sunucuda yeniden kullanılabilir/aynı testlerden geçen modüle ayır; online modda undo davranışını kaldır veya kilitle.
3. **Sunucu iskeleti:** API, Socket.IO bağlantısı, PostgreSQL şeması/migration’ları, oturum doğrulama, oda yönetimi, presence listesi, rate limit ve yapılandırma/secret yönetimi.
4. **Lobi ve davet:** Takma ad profili, görünür oyuncu listesi, davet gönder/kabul/ret/iptal, davet bağlantısı, hazır odası ve eşleşme kuyruğu.
5. **Sunucu otoriteli oyun:** Oda başlatma, hamle doğrulama, revision’lı snapshot, skor/sıra ve oyun sonu, AI oyuncu hamlesini sunucu üzerinden uygulama.
6. **Kopma/kurtarma:** Heartbeat, yeniden bağlanma, oyun snapshot’ı, oda kapanması ve hata durumları.
7. **Sade/tam ekran oyun arayüzü:** Lobi dışı oyun modunda uygulama kabuğunu gizle; kompakt HUD ve alt kontroller; gerçek tam ekran ve viewport fallback; mobil safe-area, dikey/yatay uyum.
8. **Güvenlik ve kabul testi:** Hamle tahrifatı, davet süresi/tekrar kullanımı, iki istemcide eş zamanlı hamle, ağ kopması, mobil ekran ölçüleri, klavye/ekran okuyucu ve üretim derlemesi.
9. **Dağıtım:** Ön yüz ve kalıcı sunucu için HTTPS/WSS adresleri, CORS, health check, log/izleme ve veri yedekleme. GitHub Pages tek başına backend gereksinimini karşılamaz.

## 11. Kabul ölçütleri

### Çok oyunculu ve lobi

- İki ayrı tarayıcı/cihaz farklı konuk oturumlarıyla aynı odaya katılabilir ve oyun başlayabilir.
- Çevrim içi ve görünür olmayı seçmiş bekleyen oyuncular listelenir; görünürlüğü kapatan veya oyuna giren kullanıcı listeden kalkar.
- Davet gönderme, alma, kabul, ret, iptal, süre aşımı, oda dolu ve tekrar tıklama durumları tutarlı sonuç verir.
- Hızlı eşleşme bulunamasa dahi AI’a geçiş seçeneği erişilebilirdir; AI oyunu başlatıldığında bekleyen eşleşme/davetler yanlışlıkla oyunda kalmaz.
- Sunucu geçersiz, sırası olmayan veya dolu hücre hamlesini reddeder; iki istemcinin gördüğü skor, sıra, harfler ve sonuç aynı kalır.
- Sayfa yenileme veya kısa ağ kesintisi sonrası oyuncu aynı oyun durumuna döner; yinelenen hamle iki kez sayılmaz.

### Güvenlik

- İstemcide puan/sıra/oyuncu kimliği değiştirmek veya başka odanın kimliğiyle istek göndermek yetkisiz hamleyi kabul ettirmez.
- Geçersiz, süresi dolmuş, iptal edilmiş veya tekrar kullanılmış davet; oturum olmadan ya da yanlış `Origin` ile oda erişimi sağlamaz.
- Zararlı/uzun kullanıcı adı çalıştırılabilir içerik üretmez; hatalı ve limit üstü socket mesajları reddedilir.
- Her realtime olayında oda üyeliği/rol doğrulanır; başka odaya ait snapshot veya kişisel bilgi sızmaz.
- Davet ve bağlantı hız sınırları uygulanır; oturum/davet token’ları URL, uygulama logları ve hata mesajlarında bulunmaz.
- CSRF/Origin, hız sınırı, tekrar oynatma, eş zamanlı hamle ve bağlantı kesintisi senaryoları otomatik test edilir; yayın öncesi bağımlılık/gizli bilgi taraması yapılır.

### Tam ekran ve mobil

- Tam ekran düğmesi kullanıcı etkileşimiyle çalışır; desteklenmeyen/reddedilen durumda oyun yine viewport’u dolduran düzende oynanır.
- Aktif oyun sırasında genel başlık, kurulum/lobi içeriği, tanıtım metni ve ayrı yan panel görünmez.
- Tahta, gerekli skor/sıra göstergesi ve kontroller aynı oyun yüzeyinde kalır; normal oyun durumunda sayfada yatay/dikey taşma olmaz.
- 320, 375, 430 px portre ve yaygın yatay telefon/tablet ölçülerinde kontroller çakışmaz; safe-area boşlukları gözetilir.
- 6×6, 10×10 ve 20×20 tahtalarda hücreler kullanılabilir kalır; büyük tahtanın taşması sayfa yerine tahta alanında yönetilir.
- Klavye ile hamle, görünür odak ve ekran okuyucu temel sıra/bağlantı bildirimleri kullanılabilir.

## 12. Önerilen ürün varsayılanları ve açık kararlar

| Konu | Öneri |
| --- | --- |
| İlk çevrim içi oyuncu kimliği | Hesapsız konuk profil + doğrulanmış sunucu oturumu; kalıcı arkadaş sistemi sonraki aşama |
| Bekleyen liste kapsamı | Yalnızca çevrim içi, görünürlüğü açık ve başka odada olmayan oyuncular |
| İlk oda boyutu | Oyun kurallarındaki gibi 2–4; oda sahibi eksik koltukları AI ile doldurmayı seçebilir |
| AI’a geçiş | Her zaman kullanıcı seçimi; 20 saniye sonra yalnızca öneriyi belirginleştir |
| Çevrim içi geri alma | İlk sürümde yok; ileride karşılıklı onay |
| Tam ekran | İsteğe bağlı gerçek tam ekran + otomatik tam viewport fallback |
| İlk sunucu ölçeği | Tek Node.js/TypeScript sunucu örneği; oda/presence ölçekleme sonraki aşama |
| Oda sahibi çıkışı | İlk sürümde oyun/oda kapanır; sahiplik devri sonraki aşama |
| Hesap/arkadaşlık | Kullanıcı ihtiyacı doğrulanınca ekle; MVP’de davet listesi ve paylaşım bağlantısı yeterli |

## 13. İlişkili planlar

- İlk ürün kapsamı ve yerel oyun kuralları: [sos-game-plan.md](sos-game-plan.md)
- Mobil arayüzün mevcut düzenleme planı: [mobile-game-ui-plan.md](mobile-game-ui-plan.md). Bu çevrim içi plan, aktif oyun sırasında gösterilecek öğeler ve tam ekran beklentileri bakımından mobil plandaki daha geniş oyun kabuğu yaklaşımının önüne geçer.

## 14. Yayın notu

Uygulama kaynak kodunda çevrim içi özellikler ve yerel doğrulama bulunur. Herkese açık çevrim içi oyun için API, PostgreSQL ve HTTPS ayrıca dağıtılmalı; istemci doğru API adresiyle derlenmelidir.
