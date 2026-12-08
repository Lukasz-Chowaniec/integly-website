# Changelog

Wszystkie istotne zmiany w projekcie są dokumentowane w tym pliku.

Format oparty na [Keep a Changelog](https://keepachangelog.com/pl/1.0.0/).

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
