# ♞ Şahmat Online

Onlayn şahmat: dostla link ilə, təsadüfi rəqiblə (sürətli oyun), kompüterə qarşı.
Hər oyun bitəndən sonra chess.com "Game Review" üslubunda analiz olunur (Stockfish, brauzerdə).

## Xüsusiyyətlər
- Bütün qaydalar serverdə yoxlanır (chess.js): mat, pat, rokirovka, en passant, piyada keçidi, 3 təkrar, 50 gediş, kifayətsiz material
- Saat (artımlı da: 3|2, 15|10…), vaxt bitəndə məğlubiyyət, təslim, bərabərlik təklifi, ləğv, revanş (rənglər dəyişir)
- Yenidən qoşulma (səhifə yenilənsə yerinizi saxlayır), tamaşaçı rejimi
- Analiz: qiymətləndirmə şkalası, qrafik, hərəkət kateqoriyaları (Parlaq, Əla, Ən yaxşı, Çox yaxşı, Yaxşı, Debüt,
  Qeyri-dəqiq, Səhv, Qaçırılmış, Kobud səhv), dəqiqlik %, ən yaxşı gediş oxu, debüt adı, "əsas gediş"ə keçid, PGN idxal/ixrac

## Yerli işə salmaq
```bash
npm install
npm run dev        # http://localhost:8787
npm test           # (dev server açıq olmalıdır — server testləri üçün)
```

## Cloudflare-ə yükləmək
```bash
npx wrangler login
npx wrangler deploy
```
Pulsuz plan kifayətdir (Durable Objects SQLite ilə). Heç bir əlavə quraşdırma lazım deyil.

## Quruluş
- `src/worker.js` — Worker + `ChessRoom` (hər oyun bir Durable Object) + `Matchmaker`
- `public/` — statik sayt (lövhə, oyun, analiz); `public/lib/analysis.js` — təsnifat və dəqiqlik
- `test/` — server və analiz testləri; `test/e2e.py`, `test/e2e2.py` — Playwright ilə real brauzer testləri

## Lisenziyalar
Stockfish (GPLv3) və chess.js (BSD-2) istifadə olunur; fiqurlar Colin M.L. Burnett "cburnett" setidir (Lichess).
Stockfish GPL olduğu üçün saytı ictimai yayımlasanız mənbə kodunu da əlçatan saxlayın.
