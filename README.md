# Strona integly.pl

Publiczna strona Integly: strona główna z trzema scenami otwarcia, polityka prywatności, zasady zgłoszeń do testów i strona 404. Zwykły HTML i CSS, skrypty w TypeScript, budowanie w Vite. Wynikiem są pliki statyczne. Z systemem Integly łączy stronę jedno zapytanie: formularze wysyłają wiadomość na `/website/v1/messages`.

## Polecenia

```bash
npm install
npm run dev            # http://127.0.0.1:5167, w sieci lokalnej http://dev.website.integly.lan
npm run build          # sprawdza typy i buduje do dist/; wymaga VITE_FORMS
npm run preview        # podgląd zbudowanej strony, ze ścisłą polityką CSP; potrzebuje tego samego VITE_FORMS co budowanie
npm run test           # testy jednostkowe; część z nich naprawdę uruchamia budowanie
npm run test:e2e       # testy na zbudowanej stronie, Chromium
npm run test:e2e:all   # to samo w Chromium, Firefoksie i WebKicie (silnik Safari)
```

`SITE_DIST` zmienia katalog wyniku, `PLAYWRIGHT_PORT` port testów (domyślnie 4167), `CORE_ORIGIN` adres core (domyślnie `http://127.0.0.1:8100`). Przeglądarki do testów instaluje `npx playwright install chromium firefox webkit`.

## Zmienne budowania

| Zmienna | Wartości | Bez niej |
|---|---|---|
| `VITE_FORMS` | `all`, `contact`, `none` | budowanie się przerywa; `npm run dev` pokazuje `all` |
| `VITE_APP_ENV` | `development`, `staging`, `production` | `development` |
| `VITE_DOCUMENTS_DATE` | dzień, od którego obowiązują dokumenty, `RRRR-MM-DD` | w dokumentach stoi „dnia wydania strony”; budowanie produkcyjne się przerywa |

Można je wpisać do pliku `.env` (wzór: `.env.example`). Sekretów tu nie ma.

Poza produkcją tytuł zaczyna się od `[DEV]` albo `[STAGING]`, każda podstrona ma `noindex`, a mapy strony nie ma.

## Trzy stany formularzy

| `VITE_FORMS` | Co jest na stronie | Kiedy |
|---|---|---|
| `all` | zgłoszenie do testów i kontakt | trwają zapisy |
| `contact` | sam kontakt; znikają przycisk „Zgłoś firmę do testów”, sekcja zapisów i słowa „Trwają zapisy” | po zakończeniu wyboru firm; najpierw trzeba przejrzeć oba dokumenty, bo opisują formularz zgłoszenia, i wydać ich nową wersję z tekstem od właściciela |
| `none` | bez formularzy i przycisków do nich, bez zasad zgłoszeń (ich adres daje 404), z krótką polityką z `polityka-prywatnosci-bez-formularzy.md`; odnośnik w stopce brzmi „Dane firmy i kontakt” | dopóki core na serwerze nie ma skrzynki na wiadomości; tak strona wychodzi pierwszy raz |

## Dokumenty

Teksty stoją w `src/documents/` i to jest ich jedyne źródło. Strona z formularzami ma politykę i zasady, obie z tym samym numerem wersji. Strona bez formularzy ma pod adresem polityki inny, krótki tekst z własnym numerem: wersja 1 to krótka polityka, wersja 2 to komplet dla strony z formularzami. Budowanie samo robi z nich spis treści, kotwice, twarde spacje i datę. Numer wersji czyta z linii „Obowiązuje od [data wydania]. Wersja 1.” i dopisuje go do formularzy; core zapisuje go przy każdej wiadomości.

Poprawka tekstu to zmiana pliku Markdown. **Od pierwszego wydania każda zmiana treści jest nową wersją:**

1. Zachować obowiązujące dokumenty (przy pierwszym włączeniu formularzy: krótką politykę, wersję 1), z ich datą i numerem, na osobnych podstronach o stałym adresie, np. `/polityka-prywatnosci/1/`. Podstrona to szkielet HTML i wpis w `build/pages.ts`. Do szkieletu wkleja się gotowe `<main>` z podstrony, która jest teraz wydana (z serwera albo z `dist/` tamtego wydania); plik Markdown się do tego nie nadaje, bo budowanie wpisałoby w nim nową datę.
2. Zmienić teksty i wpisać w **obu** dokumentach ten sam nowy numer, także gdy zmienił się tylko jeden. Różne numery przerywają budowanie.
3. Dodać w dokumentach odnośniki do poprzedniej wersji.
4. Zbudować stronę z nową datą w `VITE_DOCUMENTS_DATE`.

Dane firmy stoją w ostatnim punkcie każdego dokumentu i muszą być takie same co do znaku. Kotwice `#dane-administratora` i `#dane-uslugodawcy` się nie zmieniają, bo prowadzą do nich odnośniki.

## Kiedy budowanie się przerywa

Gdy brakuje zmiennej albo ma złą wartość, dokumenty mają różne numery lub dane firmy, w dokumencie stoi zapis, którego budowanie nie zna, albo pole do uzupełnienia w nawiasach, w HTML został znacznik (`{{…}}`, `[SIP-…]`, `[data wydania]`) albo styl lub skrypt, którego zabrania polityka CSP. Komunikat mówi, co poprawić.

## Wydanie

Wydaje sesja Ansible, z karty wydania w projekcie: `platform-docs/projects/2026-12-24-p1-strona-integly-pl-i-zapisy-do-testow/23-analysis-wydanie.md`. Na serwer trafia zbudowany katalog, nigdy serwer deweloperski:

```bash
VITE_APP_ENV=production VITE_FORMS=<none albo all> VITE_DOCUMENTS_DATE=RRRR-MM-DD npm run build
```

Ten sam commit i te same zmienne dają ten sam wynik. Sumę całego katalogu liczy `(cd dist && find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum)`.

Czego strona potrzebuje od serwera:

- pod nieznanym adresem `404.html` z kodem 404;
- odpowiedzi na zapytania o fragment pliku (206); bez nich film otwarcia rusza od złej chwili;
- plików bez nagłówka `Vary: Origin`, bo Safari pobiera z nim krój dwa razy;
- HTML z `Cache-Control: no-transform`, bo inaczej Cloudflare podmienia adres e-mail i dopisuje skrypt, który zatrzyma polityka CSP;
- HTML bez `Cache-Control: no-store`, bo przycisk „wstecz” kasowałby wpisane dane; pliki z `assets/` mają sumę w nazwie i mogą leżeć w pamięci podręcznej rok.

## Licencje

Krój Onest: licencja OFL, `src/assets/fonts/OFL-Onest.txt`. Obrazy i filmy paczek są własne.
