# Changelog

Wszystkie istotne zmiany w projekcie są dokumentowane w tym pliku.

Format oparty na [Keep a Changelog](https://keepachangelog.com/pl/1.0.0/).

## 2026-12-24 — przygotowanie strony z formularzami

- Polityka prywatności w wersji 1, opublikowana 2026-12-24, zostaje pod `/polityka-prywatnosci/1/`: bez indeksowania i poza mapą strony, z odnośnikami do obecnej wersji i od niej.

## 2026-12-24 — wydanie bez formularzy

- `VITE_FORMS=none` buduje się także na produkcję: bez formularzy, przycisków do nich i zasad zgłoszeń, z krótką polityką prywatności (`polityka-prywatnosci-bez-formularzy.md`, wersja 1). Odnośnik w stopce brzmi wtedy „Dane firmy i kontakt”.
- Polityka i zasady dla strony z formularzami mają numer 2; budowanie pilnuje, żeby numery obu zestawów się różniły, a dane firmy były wszędzie takie same.

## 2026-12-24 — nowa strona integly.pl

- Strona napisana od nowa według zaakceptowanej makiety: po polsku, z trzema scenami otwarcia, tabelą kanałów, trzema funkcjami, zgłoszeniem do testów zamkniętych i formularzem kontaktowym. Zastępuje angielskie Home, Features i Pricing, które nie wyszły na `integly.pl`.
- Vue zniknęło z repozytorium. Strona to zwykły HTML i CSS ze skryptami w TypeScript, czytelna także bez JavaScriptu.
- Polityka prywatności i zasady zgłoszeń z plików Markdown w `src/documents/`; data z `VITE_DOCUMENTS_DATE`, numer wersji z tekstu.
- Trzy stany formularzy (`VITE_FORMS`): `all`, `contact`, `none`. `VITE_PANEL_URL` nie jest już używane.
- Budowanie przerywa się przy brakujących ustawieniach, zostawionych znacznikach i niezgodnych dokumentach.
- Tytuły, opisy, adresy kanoniczne, obraz do udostępniania, `robots.txt` i `sitemap.xml`. Poza produkcją oznaczenie w tytule i zakaz indeksowania.

## 2026-12-08 — znak Integly jako favikona

- Favikona i ikona iOS ze znakiem Integly (biały kafel; favikona — czarny monogram „iy”, ikona iOS — napis „integly”; `platform-docs/ui-makiety/brand/out/operator-ui/`): `public/favicon.svg`, `favicon-32.png`, `favicon-16.png`, `apple-touch-icon.png` (180 px) w nagłówku `/`, `/features/` i `/pricing/` zamiast pustej `data:,`. Strona to tylko produkcja, więc bez znacznika środowiska; bez manifestu PWA. Test e2e sprawdza linki i odpowiedź 200 każdego pliku.

## 2026-11-15 — nazwa DEV bez „www”

- DEV w LAN: `dev.website.integly.lan` zamiast `dev.www.integly.lan` (właściciel: bez „www”; etykieta komponentu = folder `website`; na produkcji strona to `integly.pl`).

## [Unreleased]

### Dodane

- Strona publiczna wydzielona z `operator-ui` jako aplikacja statyczna: Home, Features, Pricing, nowe teksty po angielsku, bez nazw providerów i fikcyjnych referencji.
- Features: sześć obszarów z elementami wizualnymi na danych przykładowych. Pricing: bez cen, tabela stanu funkcji.
- Odnośniki do panelu z `VITE_PANEL_URL`, kroje w repozytorium, testy Vitest i Playwright.
- DEV w LAN (2026-11-15, standard nazw, projekt porządku DEV i domen LAN): serwer dev przyjmuje nazwę `dev.www.integly.lan` (`server.allowedHosts`); w `.env.example` panel operatora pod `http://dev.panel.integly.lan`.
