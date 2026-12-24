# AGENTS.md

Publiczna strona `integly.pl`: strona statyczna po polsku. Polecenia, zmienne i zmiana dokumentów: [README](README.md). Wejście całego systemu: [`../platform-docs/AGENTS.md`](../platform-docs/AGENTS.md).

## Układ

| Miejsce | Zawartość |
|---|---|
| `index.html`, `404.html`, `polityka-prywatnosci/`, `zasady-zgloszen/` | szkielety podstron |
| `src/partials/` | części strony; znaczniki `{{>część}}`, `{{#warunek}}` i `{{wartość}}` opisuje `build/partials.ts` |
| `src/documents/` | teksty dokumentów, jedyne źródło |
| `src/styles/` | arkusze; o ich kolejności decyduje `src/styles/pages/` |
| `src/scripts/` | `home.ts` uruchamia sceny (`hero/`), sekcje i formularze (`forms/`) |
| `src/assets/video/` | film paczek w dwóch rozmiarach, AV1 i H.264. Klatki i kodowanie: `narzedzia/paczki/` przy makiecie; `parcels.mp4` ma `-crf 25 -preset veryslow -refs 5`. Każdy plik ma mieć mniej niż 2 MiB: większy zawiesza stronę w WebKicie na Linuksie |
| `build/` | wtyczka Vite: składanie, dokumenty, kontrole, dane dla wyszukiwarek; tytuły i opisy podstron w `pages.ts` |
| `public/` | znak Integly (z `platform-docs/ui-makiety/brand/`, nie edytować ręcznie) i `share.png`, obraz do udostępniania 1200 × 630 |

## Zasady

- **Wygląd i teksty zaakceptował właściciel** na makiecie: `platform-docs/ui-makiety/strona-integly-pl/`; świadome różnice opisują SIP-R48…SIP-R50 w decyzjach projektu. Zmiana wyglądu albo tekstu wymaga jego zgody. Trzy sceny otwarcia przełączają się same, po kolei, a nagłówek stoi.
- **Jeden język:** polski. Nazwy w kodzie są angielskie, komentarze i adresy podstron polskie.
- **Dane w widżetach są wymyślone** i każdy widżet ma podpis „Dane przykładowe”. Liczby scen i opłacalności wynikają z jednej listy zamówień w `src/scripts/demo-data.ts`; te, które stoją wprost w HTML, porównuje z nią test. Stan lampy i ceny kubka to osobne przykłady.
- **Kanał pojawia się na stronie dopiero, gdy działa** albo jest naprawdę w testach; „w testach” znika, gdy działa dla każdego. Nazwy kanałów stoją zwykłym tekstem, bez logo.
- **Teksty** są rzeczowe, bez obietnic, cen, opinii klientów i słów „partner”, „innowacyjny”, „kompleksowy”.
- **Dane firmy i adres e-mail stoją tylko w ostatnim punkcie dokumentów.** Nie ma ich na stronie głównej, w `<head>`, danych dla wyszukiwarek, komentarzach ani w `package.json`.
- **Bez plików cookie, pamięci przeglądarki i obcych skryptów, krojów i obrazów.** Tak mówi polityka prywatności.
- **Jedyne zapytanie do core** to `POST /website/v1/messages`. Innych tras ani adresów panelu strona nie zna.
- **Zmiana listy pól formularza** wymaga zmiany punktu 1 polityki prywatności (czyli nowej wersji obu dokumentów) i listy pól w core.
- **Ścisła polityka CSP:** żadnych stylów i skryptów w treści HTML. Wyjątkiem jest blok danych `application/ld+json`.
- **Treść ma być widoczna bez JavaScriptu.** Skrypty dodają ruch i formularze.
- **Wiadomości od gości czyta tylko właściciel.** Agent nie otwiera ich na stagingu ani na produkcji.

## Porty

Serwer deweloperski `5167`, testy `4167` (rejestr `/home/lukasz/DevApps/_agents/PORTY.md`), oba tylko na `127.0.0.1`. W sieci lokalnej `http://dev.website.integly.lan` przez nginx; usługa `integly-website`. Testy w przeglądarce nie dochodzą do prawdziwego core: odpowiedzi podstawia się w teście.
