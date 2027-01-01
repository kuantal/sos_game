# Oyuncu Kalem Rengi Özelliği Planı

## Amaç

Her katılımcının oyun başlamadan önce kalem rengini seçebilmesini sağlamak. Tahtadaki el yazısı ve dokunarak yerleştirilen harfler hamleyi yapan oyuncunun rengiyle; bir SOS tamamlandığında oluşan çizgi ise SOS'u tamamlayıp puanı alan oyuncunun rengiyle gösterilecek.

## Kapsam

- Yerel oyun kurulumunda seçili oyuncu sayısındaki her oyuncu için renk seçimi.
- Çevrim içi bekleme odasında her katılımcının kendi rengini oyun başlamadan seçebilmesi.
- Hızlı eşleşmede oyuncunun lobi ekranından seçtiği rengin maç başlangıcına taşınması.
- AI oyuncular için mevcut sabit palet sırasından varsayılan renk.
- Oyun verisi, çevrim içi oda ve geçmiş hamlelerin renk bilgisini taşıması.
- Mevcut kayıt/oda verilerinde renk yoksa varsayılan renkle geriye dönük uyumluluk.

## Tasarım

- Dört erişilebilir, adlandırılmış kalem rengi ortak bir palet olarak tanımlanır; seçiciler renkleri etiketli, klavye ile erişilebilir düğmeler olarak gösterir.
- Yerel kurulumda oyuncu adıyla birlikte o oyuncunun renk seçicisi bulunur. Seçim, oyuncu sayısı veya AI ayarı değişince korunur.
- Çevrim içi lobi seçim değeri istemci tarafında hatırlanır ve hızlı eşleşme/davet oluşturma isteğiyle gönderilir. Bekleme odasında her katılımcı kendi rengi üzerinde değişiklik yapabilir; sunucu doğrulanmış paleti oda durumunda yayınlar.
- Sunucu başlangıç oyununu oda üyelerinin seçili renkleriyle kurar. Eşleşme kuyruğu da her oyuncunun rengini saklar; böylece otomatik başlayan maçta renk seçimi kaybolmaz.
- `Player.inkColor`, oyuncu kimliğinden render edilecek rengin doğrudan bulunmasını sağlar. Taşların `playerId` bilgisi harf rengini; tamamlanan çizgilerdeki hamlenin `playerId` bilgisi SOS çizgisinin rengini belirler.
- Eski yerel kayıtlar veya bekleme odaları renk alanı olmadan yüklenirse oyuncu sırasına göre palet varsayılanı kullanılır.

## Uygulama adımları

1. Palet türlerini/sabitlerini ve güvenli renk doğrulamasını oyun modeline ekle; oyun kurulumuna isteğe bağlı oyuncu rengi listesi al.
2. Kurulum ekranındaki her oyuncu için erişilebilir renk seçici ekle ve AI dahil seçili renkleri oyun oluşturulurken modele aktar.
3. Çevrim içi oda üyesi renk alanını, renk güncelleme olayı/şemasını ve hızlı eşleşme isteğindeki oyuncu rengini ekle; sunucuda renkleri doğrula ve başlangıç oyununa kopyala.
4. Bekleme odasında her katılımcının kendi rengini seçmesini, hızlı eşleşme öncesi lobi rengini seçmesini ve tercihlerin tekrar render/bağlantı dönüşünde korunmasını sağla.
5. Hücre harflerini, SVG el yazısını, geçici kalem önizlemesini, oyuncu göstergelerini ve SOS tamamlama çizgilerini oyuncu rengiyle çiz.
6. Oyun modeli, renk doğrulaması, sunucu oda olayları ve renkli render için test ekle; build/test/diagnostics ve LAN sunumunu doğrula.

## Kabul ölçütleri

- Yerel oyunda 2–4 oyuncunun her biri başlatmadan önce paletten rengini seçebilir; seçim yeni oyun modeline kaydedilir.
- Çevrim içi oyuncular bekleme odasında kendilerine ait rengi ayarlayabilir; hızlı eşleşmede de önceden seçtikleri renk maça geçer.
- Her oyuncunun kalem çizgisi ve yerleştirdiği harf aynı oyuncu rengiyle görünür.
- SOS tamamlama çizgisi, SOS'u kapatan/puan alan hamlenin sahibinin rengiyle görünür; S/O harfine bağlı sabit renk kullanılmaz.
- Eski kayıtlar varsayılan renklerle açılır ve geçersiz renk değerleri sunucu tarafından kabul edilmez.
- `npm test` ve `npm run build` başarılı olur.
