# SOS — Kareli Defter Oyunu

Tarayıcıda çalışan, aynı cihazda 2–4 kişiyle veya isteğe bağlı AI rakibe karşı oynanabilen SOS oyunu. Oyun durumu bu cihazdaki tarayıcıda saklanır.

Canlı oyun: https://kuantal.github.io/sos_game/

## Geliştirme

- Node.js 20.19+ veya 22.12+
- `npm install`
- `npm run dev`

## Kontroller

- S veya O düğmesiyle aktif harfi seç; boş kareye tek tıkla/dokunarak yaz. Fareyle boş karenin içinde basılı tutup sürükleyerek S veya O da çizebilirsin.
- Kurulum ekranında “AI rakip ekle” seçeneğini açıp Kolay/Orta/Zor seviyesini belirleyerek bilgisayara karşı oyna. AI hamle öncesi kısa durum aşamaları gösterir; zorluğa göre rastgele veya taktiksel oynar.
- Oyun başlamadan önce Klasik, Kırmızı marjlı, Mint veya Krem kareli defter kâğıdını seçebilirsin.
- Ok tuşlarıyla tahta hücreleri arasında dolaş; Enter/boşluk aktif harfi yazar, S/O tuşlarıyla doğrudan harf yazabilirsin.
- Son hamleyi geri almak için “Geri al” düğmesini kullan.
- Oyun menüsünden oyuna dönebilir, son hamleyi geri alabilir veya yeni oyun için onaylı geçiş yapabilirsin; oyun bitince aynı ayarlarla tekrar oynayabilirsin.

## Test ve üretim derlemesi

- `npm test`
- `npm run build`

`main` dalına her push, testleri çalıştırır ve GitHub Pages dağıtımını günceller.

Ürün kapsamı ve oyun kuralları için [docs/sos-game-plan.md](docs/sos-game-plan.md) dosyasına bakın.
