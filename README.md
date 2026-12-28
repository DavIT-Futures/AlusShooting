# Alus Shooting

Strzelanka z widokiem z góry: latarka, czerwony laser, dzień i noc, pięć map i trzy tryby (Deathmatch, Drużynowy, Przetrwanie). Przeciwnikami sterują boty, a na kilku telefonach można grać razem.

- **Strona projektu:** https://davit-futures.github.io/AlusShooting/
- **Aplikacja na Androida:** [najnowszy plik APK](https://github.com/DavIT-Futures/AlusShooting/releases/latest/download/AlusShooting.apk)

## Uruchomienie na komputerze

Potrzebny jest Node.js 24.

```sh
npm install
npm run dev
```

`npm test` sprawdza mapy i zasady gry. `npm run site` składa całą stronę projektu w folderze `pages`. `npm run android` przygotowuje projekt w folderze `android`, który potem buduje Gradle (Java 21 i Android SDK).

## Gdzie co jest

- `src/game/maps.ts`: mapy narysowane znakami. Nowa mapa to kolejny wpis na liście.
- `src/game/world.ts`: zasady gry: ruch, strzały, granaty, tryby, fale i apteczki.
- `src/game/guns.ts`: bronie, dodatki i ceny. Nowa broń to wpis w `GUNS` i rysunek w `src/view/gunArt.ts`. Apteczka, hełm i kamizelka są w `src/game/gear.ts`, a stroje, czapki i skórki w `src/game/skins.ts`.
- `src/game/bot.ts`: zachowanie botów i poziomy trudności.
- `src/game/geometry.ts`: promienie, kształt światła i szukanie drogi.
- `src/view/`: rysowanie. `projection.ts` przelicza miejsca na mapie na ekran w obu widokach, `blocks.ts` rysuje ściany w widoku z ukosa, a `textures.ts` cegły, tynk, meble i ślady po kulach. `ruins.ts` kruszy ostrzelane ściany cegła po cegle.
- `src/input.ts`: gałki dotykowe, klawiatura i mysz.
- `src/net/room.ts`: łączenie telefonów kodem gry ([PeerJS](https://peerjs.com), WebRTC). Po zmianie wiadomości zwiększ `PROTOCOL`.
- `src/net/link.ts` i `src/net/relay.ts`: dwie drogi między telefonami naraz. Gdy bezpośrednia ucichnie, dane idą zaszyfrowane przez publiczne serwery MQTT (EMQX i HiveMQ).
- `src/net/mirror.ts`: stan gry wysyłany z pierwszego telefonu i jego kopia na pozostałych.
- `src/menu.ts` i `src/hud.ts`: ekrany menu i napisy w czasie gry.
- `src/language.ts`: języki. Każdy napis podaj w obu: `t({ pl: 'Graj', en: 'Play' })`.
- `site/`: strona projektu.
- `android/`: aplikacja na Androida (Capacitor).

## Nowa wersja

1. Zmień numer w `package.json` poleceniem `npm version 1.0.1 --no-git-tag-version`.
2. Dopisz zmiany w sekcji „Co nowego" w `site/index.html`.
3. Wyślij zmiany na `main`. GitHub sam opublikuje stronę z grą, zbuduje APK i utworzy wydanie.

## Aktualizacje na Androidzie

Aplikacja przy starcie sprawdza `aktualizacja/latest.json` na stronie projektu i sama pobiera nową wersję gry. Nie trzeba wtedy instalować APK.

Wyjątkiem są zmiany w części androidowej, na przykład nowa wtyczka Capacitora. Trzeba wtedy zwiększyć `nativeVersion` w `package.json`, a aplikacja pokaże przycisk do pobrania nowego APK.

APK podpisuje klucz z sekretu `ANDROID_KEYSTORE` w ustawieniach repo. Klucza nie wolno dodawać do repo.

Autorzy: Alus i wujek Dawid, współautor: [DavIT Futures](https://davit.com.pl). Pomysły wspólne. © 2026 DavIT Futures.

Projekt używa TypeScript, Vite i [Capacitor](https://capacitorjs.com).
