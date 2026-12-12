# Rai Music

Windows için masaüstü müzik uygulaması. Şarkıları YouTube'dan arar ve gömülü oynatıcıyla çalar; kitaplık, ses işleme ve tasarım paketleri uygulamanın kendisindedir.

Electron ile yazıldı. Çerçeve ya da derleme adımı yok: arayüz düz HTML, CSS ve JavaScript modülleri.

![Rai Music ana ekranı: çalma listesi, şimdi çalıyor paneli ve sıra](docs/screenshots/ana-ekran.jpg)

## Ekran görüntüleri

| Ses ayarları | Tasarım paketleri |
| --- | --- |
| ![10 bantlı ekolayzır, canlı spektrum, ortam profilleri ve efektler](docs/screenshots/ses-ayarlari.jpg) | ![Ayarlar sayfasında tasarım paketi kartları](docs/screenshots/tasarim-paketleri.jpg) |

| Siyah Altın | Neon Mor |
| --- | --- |
| ![Siyah Altın tasarım paketi](docs/screenshots/tasarim-altin.jpg) | ![Neon Mor tasarım paketi](docs/screenshots/tasarim-mor.jpg) |

| Kar | Ara sayfası (Okyanus) |
| --- | --- |
| ![Kar tasarım paketi](docs/screenshots/tasarim-kar.jpg) | ![Okyanus tasarım paketiyle tür kartları](docs/screenshots/ara.jpg) |

Görüntülerdeki çalma listesi telifsiz müzik yayımlayan bir kanaldandır.

## Özellikler

- **Arama ve keşif:** şarkı, sanatçı ve çalma listesi araması; sanatçı sayfaları; bölgeye göre popüler müzikler.
- **Kitaplık:** beğeniler, çalma listeleri (sürükle-bırak sıralama), takip edilen sanatçılar, tek dosyaya yedekleme.
- **Çalma:** sıra, karışık, tekrar, şarkı radyosu, otomatik çalma, uyku zamanlayıcısı, A-B tekrar.
- **Ses:** 10 bantlı ekolayzır, ortam profilleri, crossfeed, stereo genişliği, ses düzeyi dengeleme, efektler (Slowed + Reverb, Sped up, 8D, Karaoke).
- **Masaüstü:** sistem tepsisi, arka planda çalma, görev çubuğu düğmeleri, mini oynatıcı, tam ekran, medya tuşları.
- **Tasarım:** 11 tasarım paketi; her birinin kendi yazı tipi, arka planı ve köşe biçimi var.
- **İstatistikler:** dinleme süresi, günlük grafik, en çok dinlenen şarkı ve sanatçılar. Veriler yalnızca bilgisayarda tutulur.

## Çalıştırma

Node.js 20 ya da üstü gerekir.

```
npm install
npm start
```

Kurulum dosyası üretmek için:

```
npm run installer
```

Çıktı `release/` klasörüne yazılır.

## API anahtarı

Arama, sanatçı sayfaları ve popüler listeler için kendi YouTube Data API v3 anahtarın gerekir. Anahtar ücretsizdir; uygulamada **Ayarlar → Arama** bölümüne girilir ve işletim sisteminin şifreli deposunda saklanır. Depoda anahtar yoktur.

Anahtar olmadan da bir video ya da çalma listesi bağlantısı yapıştırarak dinlenebilir.

## Klasör yapısı

| Yol | İçerik |
| --- | --- |
| `main.js` | Electron ana süreci: pencere, tepsi, görev çubuğu, ağ katmanı |
| `preload.js` | Arayüz köprüsü; oynatıcı çerçevesindeki ses motoru |
| `server.js` | Arayüzü yalnızca bu bilgisayara sunan küçük sunucu |
| `app/` | Arayüz: `index.html`, `styles.css`, `js/` |
| `app/js/themes.js` | Tasarım paketleri |
| `tools/` | Test betikleri, ikon ve yazı tipi üreticileri |

## Uyarı

Bu proje YouTube ya da Google ile bağlantılı değildir.

Uygulama varsayılan olarak oynatıcıyı kapak görseliyle örter ve reklam isteklerini engeller. Bu ikisi YouTube'un kullanım şartlarına aykırıdır. Kullanım, bu şartların ve bulunduğun ülkenin kurallarının sorumluluğunu sana bırakır; API anahtarının kapatılması gibi sonuçlar doğabilir. Uygulama hiçbir içeriği indirmez ya da saklamaz.

## Lisans

Kaynak kod [MIT lisansı](LICENSE) ile sunulur.

Gömülü yazı tipleri (Manrope, Plus Jakarta Sans, Space Grotesk, Outfit, Playfair Display, JetBrains Mono, Lora) SIL Open Font License 1.1 ile lisanslıdır; lisans metinleri `app/fonts/licenses/` klasöründedir.
