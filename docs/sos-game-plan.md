# SOS Oyunu — Ürün ve Uygulama Planı

> Bu belge ilk yerel oyun sürümünün kapsamını ve kurallarını tanımlar. Çevrim içi oda/lobi, davetler, oyuncu bulma, AI’a geçiş ve tam ekran oyun görünümü için güncel kapsam [online-multiplayer-plan.md](online-multiplayer-plan.md) içindedir.

## 1. Amaç

Kareli okul defteri görünümünde, aynı cihaz başında sırayla oynanabilen bir SOS oyunu geliştirmek. Oyun alanı farklı boyutlarda kurulabilmeli; küçük bir tahta, 20×20 tahta ve ekrana/sayfaya uyum sağlayan “defter boyutu” seçeneği sunulmalı. İlk sürüm çevrimdışı, kurulum gerektirmeyen bir web uygulaması olarak tasarlanır.

## 2. Kural özeti ve ürün kararları

Başvurulan [SOS oyun kuralları](https://kuralatlas.com.tr/oyunlar/sos/) temel alınır:

- Tahta en az 3×3 kareden oluşur.
- Sırası gelen oyuncu boş bir hücreye S veya O yazar; harfi oyuncu seçer.
- Yatay, dikey veya çapraz komşu hücrelerde S-O-S oluşursa bu dizi için puan alınır ve aynı oyuncu yeniden oynar.
- Bir hamle birden fazla SOS oluşturursa hepsi ayrı puan sayılır.
- Tahta dolduğunda en çok SOS yapan kazanır; skor eşitse oyun berabere biter.
- Oyun 2–4 oyuncuyu destekler. Oyuncu sayısı oyun başlamadan belirlenir.
- SOS, bir hamlede son harfin konmasıyla oluşan yeni dizidir. Bir SOS dizisi, tahtanın dört ekseninde (yatay, dikey, iki çapraz) taranır; aynı dizinin ters yönden ikinci kez sayılması engellenir.

## 3. Hedefler ve kapsam

### İlk sürümde (MVP)

- Yerel, aynı cihazda sırayla 2–4 oyuncu.
- İsteğe bağlı AI rakip: seçilen oyuncu yuvalarından biri bilgisayar tarafından yönetilir.
- AI zorluğu: Kolay (rastgele hamle), Orta (bazen fırsatı kaçırabilen), Zor (puan fırsatlarını ve rakip tehditlerini analiz eden).
- Tahta boyutu seçimi: 6×6, 10×10, 20×20 ve özel satır/sütun.
- Başlamadan önce klasik kareli, kırmızı marjlı, mint veya krem kâğıt görünümünü seçebilme.
- “Defter boyutu”: kullanılabilir ekran alanına göre hücre ölçüsünü ayarlayan, kareli defter kâğıdı görünümünde tahta. Tahta boyutu varsayılan olarak kullanıcı tarafından değiştirilebilir; ilk açılışta ekranın rahatça gösterebildiği yaklaşık 20×20 alan önerilir.
- Kareye S veya O koyma; mevcut oyuncu, skorlar ve sıranın devam edip etmediğinin görünmesi.
- Yeni oyun, hamleyi geri al (son hamle), oyun sonunda kazanan/beraberlik bildirimi.
- Dar ekranlarda yatay kaydırılabilir tahta ve dokunmatik kullanım.
- Oyun durumu tarayıcı yenilendiğinde kaybolmasın; devam eden oyun yerel depolamada korunabilsin.
- Klavye ile hücre seçimi ve harf yerleştirme; görünür odak ve erişilebilir etiketler.

### İlk sürüm dışında

- İnternet üzerinden çok oyunculu oyun, hesaplar ve oda eşleştirme (bu ilk yerel sürüm planının dışında; sonraki aşama planı için yukarıdaki çevrim içi planına bakın).
- Birden fazla AI rakip, kişilik seçenekleri ve ayrı ayrı ayarlanabilir AI davranışları.
- Turnuva/lig, geçmiş oyun istatistikleri ve paylaşılabilir skor panosu.
- Kuralların değiştirilebilir olduğu özel oyun varyantları.

## 4. Kullanıcı akışı

1. Açılış ekranında toplam oyuncu sayısını (2–4), isimleri ve tahta boyutunu seç; isteğe bağlı olarak son oyuncu yuvasını AI rakip yap.
2. İstenirse özel satır ve sütun değerleri gir; 3–20 aralığı önerilen sınırdır. İleride daha büyük tahtalar için sınır artırılabilir.
3. Oyunu başlat; aktif oyuncu, skor tablosu ve tahta aynı ekranda görünür.
4. Aktif harfi (S veya O) seç; ardından boş hücreye dokunarak hamle yap. Klavyede odaktaki boş hücreye S/O tuşuyla doğrudan harf yazılabilir.
5. Hamle sonrası yeni SOS dizileri vurgulanır ve puan ilgili oyuncuya eklenir. SOS oluştuysa sıra aynı oyuncuda kalır; değilse sıradaki oyuncuya geçer.
6. Tahta dolduğunda final skorları ve kazanan gösterilir; oyuncu yeni oyun başlatabilir.

## 5. Ekran ve görsel tasarım

### Oyun kurulumu

- Sade başlık ve kısa kural özeti.
- Oyuncu sayısı seçici; seçilen oyuncu adları düzenlenebilir.
- Hazır tahta ölçüsü kartları ve özel ölçü alanları.
- Başlat düğmesi; form doğrulama mesajları.

### Oyun ekranı

- Üst bölüm: oyun adı, oyun süresi (isteğe bağlı), yeni oyun/menü işlemi.
- Oyuncu paneli: ad, skor, aktif oyuncu vurgusu ve sıra bilgisi.
- Tahta: ince, düşük kontrastlı kareli kâğıt zemini; S/O harfleri kalemle yazılmış hissi verir. Tahta hücreleri geniş ve dokunmaya elverişli olmalı.
- Harf girişi: S/O düğmeleri aktif harfi seçer ve boş hücreye tek dokunuşla yerleştirir; fareyle hücre içinde sürükleyerek S veya O çizmek de mümkündür. Tanınan el çizimi hücrede ve hamle kaydında korunur.
- Son hamle ve yeni oluşan SOS çizgileri kısa süreli görsel vurguyla belirtilir.
- 20×20 ve özel geniş tahtalarda tahta kendi alanında kaydırılır; oyuncu/skor bölümü erişilebilir kalır.

### Görsel yön

Ekli kareli defter görsellerini ilham olarak kullan: oyun panelinin tamamı kareli kâğıt gibi görünmeli; asıl oynanabilir ızgara ise ince siyah tükenmez kalem çerçevesiyle ayrılmalı. Açık kâğıt rengi ve isteğe bağlı kırmızı marj çizgisi kullanılmalı; kenarda yapay halka/delik süsleri bulunmamalı. Oyuncu farklı kareli kâğıt tonları arasından seçim yapabilmeli. Metin ve etkileşim kontrastı korunmalı. Oyuncuları ayırmak için erişilebilir, tutarlı vurgu renkleri veya desenli işaretler kullanılmalı; yalnızca renge dayalı ayrım yapılmamalı.

## 6. Teknik yaklaşım

Workspace şu anda boş olduğundan önerilen başlangıç yapısı:

- **İstemci:** TypeScript + Vite ile statik web uygulaması.
- **Sunucu:** MVP için gerekmez; oyun kuralları ve durum tarayıcıda yürütülür.
- **Kalıcı durum:** `localStorage` ile mevcut oyunu saklama; geçersiz/eski veri durumunda güvenli biçimde yeni oyuna dönme.
- **Test:** Oyun motoru için birim testleri; arayüz ve temel akış için tarayıcı uçtan uca testi.
- **Dağıtım:** Statik dosya olarak herhangi bir statik web barındırma ortamına yayımlanabilir; dağıtım bu planın MVP kapsamı değildir.

Önerilen modül ayrımı:

- Oyun modeli: tahta, oyuncular, aktif oyuncu, skor, oyun durumu ve hamle kaydı.
- Kural motoru: hamle doğrulama, yalnızca yeni oluşan SOS dizilerini bulma, puan ve sıra güncellemesi.
- Arayüz: kurulum, tahta, oyuncu/skor paneli ve oyun sonu görünümü.
- Depolama: oyun durumunu yükleme/kaydetme ve sürümleme.
- AI: zorluğa göre rastgele, dengeli veya taktiksel hamle seçimi; hamle öncesi kısa ve kullanıcıya açık aşama durumu.

## 7. Oyun motoru davranışı

Bir hücreye harf yerleştirme işlemi şu sıralamayla yürütülür:

1. Oyun sürüyor mu, hücre boş mu ve hamle geçerli mi kontrol et.
2. Harfi hücreye yaz ve hamleyi kayda geçir.
3. Son hücreyi merkez alarak yatay, dikey ve iki çapraz yöndeki 3 hücreli pencereleri kontrol et. Pencere `S-O-S` ise yeni puan olarak kaydet.
4. Bulunan SOS sayısı kadar aktif oyuncunun skorunu artır.
5. En az bir SOS bulunduysa aktif oyuncu aynı kalır; aksi halde sıradaki oyuncuya geç.
6. Boş hücre kalmadıysa oyunu bitir ve skorları karşılaştır.
7. Güncel durumu kalıcı depolamaya yaz.

Hamle geri alma, son hamle kaydını kaldırmalı ve tahta/skor/sıra/oyun bitiş durumunu hamle öncesi haline döndürmelidir. Bu nedenle oyun motorunda hamle geçmişi tutulur.

## 8. Veri modeli taslağı

- `GameState`: durum sürümü, satır/sütun sayısı, hücreler, oyuncular, aktif oyuncu indeksi, durum (`setup`/`playing`/`finished`), hamle geçmişi.
- `Player`: kimlik, ad, skor, görsel işaret ve isteğe bağlı AI kontrol bilgisi.
- `Move`: hücre koordinatı, harf, oyuncu kimliği, bu hamlede oluşan SOS dizilerinin koordinatları.
- Tahta hücreleri: boş veya `{ letter, playerId }`.

## 9. Doğrulama ve kabul ölçütleri

- 3×3, 6×6 ve 20×20 tahta oluşturulabiliyor; özel ölçü alanları sınır dışı değerleri reddediyor.
- Kâğıt stili seçimi tahtaya uygulanıyor ve kayıtlı oyunda korunuyor.
- Aynı hücreye ikinci kez harf konulamıyor; dolu hücre hamlesi skor veya sıra durumunu değiştirmiyor.
- Yatay, dikey, iki çapraz yönde SOS doğru tespit ediliyor.
- Tek hamlede iki veya daha fazla yeni SOS yapılırsa tümü sayılıyor.
- SOS yapılınca aynı oyuncu tekrar oynuyor; yapılmayınca doğru sıradaki oyuncuya geçiliyor.
- AI mümkün olduğunda puan getiren SOS hamlesini seçiyor; insan sırası gelince kullanıcı hamlesine izin veriliyor.
- Kolay, orta ve zor AI farklı karar davranışlarına sahip; düşünme durumları kısa aşamalarla kullanıcıya gösteriliyor.
- Dolu tahta sonunda en yüksek skor kazanıyor; eşit skor beraberlik gösteriyor.
- Geri alma son hamleyi ve ona bağlı tüm skor/sıra değişikliklerini eksiksiz geri alıyor.
- Sayfa yenilendiğinde devam eden oyun kurtarılıyor.
- Tahta telefon, tablet ve masaüstünde kullanılabiliyor; klavye odağı görünür ve temel ekran okuyucu etiketleri mevcut.

## 10. Uygulama aşamaları

1. **Temel proje:** Vite/TypeScript iskeleti, temel sayfa ve test altyapısı.
2. **Saf oyun motoru ve AI:** Durum modeli, hamle uygulama, SOS tarama, temel rakip stratejisi ve birim testleri.
3. **Kurulum ve oyun arayüzü:** Oyuncu ayarları, tahta boyutu seçimi, kareli defter görünümü ve etkileşim.
4. **Kalıcı durum ve geri alma:** Yerel kayıt, kayıt doğrulama, hamle geçmişi ve geri alma.
5. **Erişilebilirlik ve uyumluluk:** Klavye kullanımı, mobil yerleşim, büyük tahtalarda kaydırma ve son rötuşlar.
6. **Kabul testi:** Temel senaryoları uçtan uca doğrulama ve çalıştırma yönergeleri.

## 11. Açık kararlar / önerilen varsayılanlar

- **Defter boyutu:** Sabit fiziksel ölçü yerine ekrana uyumlu tahta görünümü ve 20×20 başlangıç önerisi. Kullanıcı daha sonra satır/sütun sayısını değiştirebilir.
- **Maksimum özel boyut:** İlk sürümde 20×20 önerilir; performans ve kullanılabilirlik testlerinden sonra artırılabilir.
- **Oyuncu sayısı:** Kaynak kural özetindeki 2–4 oyuncu aralığı desteklenir.
- **Harfi seçme etkileşimi:** Aktif S/O seçimi korunur; boş hücreye dokunmak tek hareketle harfi yazar.
- **Kurala sadakat:** Yalnızca hamleyle yeni oluşan her SOS bir puandır ve her puan aynı oyuncuya ek hamle hakkı verir.
