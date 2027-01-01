# SOS — Kareli Defter Oyunu

Tarayıcıda çalışan, aynı cihazda 2–4 kişiyle veya isteğe bağlı AI rakibe karşı oynanabilen SOS oyunu. Oyun durumu bu cihazdaki tarayıcıda saklanır.

Canlı oyun: [kuantal.github.io/sos_game](https://kuantal.github.io/sos_game/)

## Geliştirme

- Node.js 20.19+ veya 22.12+
- `npm install`
- `npm run dev` — Vite istemcisini ve yerel Socket.IO API sunucusunu birlikte başlatır. PostgreSQL yoksa geliştirme verileri yalnızca bellekte tutulur.

## Çevrim içi oyun

- Yerel geliştirmede API `http://localhost:3001`, Vite istemcisi `http://localhost:5173` adresinde çalışır; Vite `/api` ve `/socket.io` isteklerini API’ye iletir.
- Üretim API’si için PostgreSQL `DATABASE_URL`, `NODE_ENV=production` ve istemci kökenlerini içeren `ALLOWED_ORIGINS` ayarlanmalıdır. API ilk açılışta `server/migrations/001_initial.sql` migration’ını uygular.
- `SESSION_COOKIE_SAMESITE=none` yalnızca istemci ve API farklı site kökenlerinde barındırılıyorsa kullanılmalıdır; bu durumda HTTPS ve güvenli çerez zorunludur. Tarayıcıların üçüncü taraf çerez engelleri nedeniyle üretimde aynı site alt alanı veya aynı kökene reverse proxy tercih edilir. Ters proxy arkasında `TRUST_PROXY=1` yalnızca proxy güvenilir olduğunda ayarlanır.
- Üretim istemcisini derlemeden önce `VITE_ONLINE_SERVER_URL` değerini HTTPS API adresine ayarla. `npm run build` statik istemciyi `dist/`, Node API’sini `dist-server/` altına hazırlar; `npm run start:api` API’yi başlatır.
- GitHub Pages yalnızca statik istemciyi barındırır; tek başına WebSocket API’si veya PostgreSQL sağlamaz. Canlı Pages dağıtımında çevrim içi oyun için API’yi ayrıca barındırın ve depo ayarlarında Actions değişkeni olarak `VITE_ONLINE_SERVER_URL` tanımlayın; Pages workflow’u adresi istemci derlemesine aktarır. API yapılandırılmamışsa çevrim içi mod açıklayıcı bir mesaj gösterir; yerel oyun ve yerel AI çalışmaya devam eder.

## Kontroller

- S veya O düğmesiyle aktif harfi seç; boş kareye tek tıkla/dokunarak yaz. Fareyle boş karenin içinde basılı tutup sürükleyerek S veya O da çizebilirsin.
- Kurulum ekranında “AI rakip ekle” seçeneğini açıp Kolay/Orta/Zor seviyesini belirleyerek bilgisayara karşı oyna. AI hamle öncesi kısa durum aşamaları gösterir; zorluğa göre rastgele veya taktiksel oynar.
- Oyun başlamadan önce Klasik, Kırmızı marjlı, Mint veya Krem kareli defter kâğıdını seçebilirsin.
- Ok tuşlarıyla tahta hücreleri arasında dolaş; Enter/boşluk aktif harfi yazar, S/O tuşlarıyla doğrudan harf yazabilirsin.
- Son hamleyi geri almak için “Geri al” düğmesini kullan.
- Oyun menüsünden oyuna dönebilir, son hamleyi geri alabilir veya yeni oyun için onaylı geçiş yapabilirsin; oyun bitince aynı ayarlarla tekrar oynayabilirsin.
- Çevrim içi modda bekleyen oyunculara davet gönder, tek kullanımlık bağlantı paylaş, hızlı eşleşme ara veya yerel AI’a karşı oyna. Çevrim içi hamle geri alma sunucu otoritesi nedeniyle kapalıdır.
- Aktif çevrim içi oyunda başlık/lobi gizlenir; tam ekran düğmesi tarayıcı desteği yoksa aynı sade viewport düzenini kullanır.

## Test ve üretim derlemesi

- `npm test`
- `npm run build`

`main` dalına her push, testleri çalıştırır ve GitHub Pages dağıtımını günceller.

Ürün kapsamı ve oyun kuralları için [docs/sos-game-plan.md](docs/sos-game-plan.md) dosyasına bakın.
