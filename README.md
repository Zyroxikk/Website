# AmyClient Hub 2.0 — Vercel + Neon
Polski panel WWW, API, AmyStore i wirtualne AmyCoins. Instrukcja aktualizacji produkcji jest w DEPLOY.md.

## Wdrożenie
1. Utwórz darmowy projekt Neon (https://console.neon.tech). W SQL Editor uruchom zawartość `schema.sql`, następnie `migration-v2.sql`. Skopiuj connection string do prywatnej zmiennej DATABASE_URL, nie do repozytorium.
2. Rozpakuj ZIP do nowego pustego katalogu. Na GitHubie wybierz Add file → Upload files i przeciągnij bezpośrednio foldery api, public, src oraz pliki package.json, schema.sql, vercel.json i README.md. Nie przeciągaj samego ZIP ani wnętrza folderów osobno. Jeżeli masz już package.json, zastąp go tym z paczki. W Dolphinie Ctrl+H pokazuje pliki ukryte (.gitignore i .env.example). Nie przesyłaj .env ani kluczy. W repozytorium nie powinno być wrangler.toml.
3. W https://vercel.com/new zaimportuj repozytorium, wybierz Other jako Framework Preset, pozostaw standardową konfigurację; vercel.json ustawia katalog public i nie wymaga budowania frontendu. Katalog public zawiera stronę, api zawiera funkcję Node.
4. W ustawieniach Environment Variables dodaj DATABASE_URL (z Neon) oraz OWNER_UUID (UUID konta Minecraft Java właściciela).
5. Deploy. Sprawdź adres /api/health, następnie /api/cosmetics. Otwórz stronę główną.
6. Połącz klienta zgodnie z kontraktem poniżej. Testuj weryfikację, zaproszenia i kosmetyki przed publikacją.

Vercel Hobby jest przeznaczony dla projektów osobistych, niekomercyjnych. Limity darmowe Vercel i Neon obowiązują, brak gwarancji dostępności; baza może usypiać przy bezczynności. Jeżeli nie spełniasz wymagań wiekowych, poproś opiekuna o pomoc.

## Integracja z istniejącym AmyClient (dla Codex)
Nie znam kodu launchera ani moda, więc to nowy kontrakt API, a nie gotowy zamiennik starego API. Otwórz folder źródłowy AmyClient w Codex, dodaj do niego ten projekt (np. jako osobny folder `hub`) i poproś o wykonanie poniższej integracji. Zachowaj obecne funkcje launchera. Ustaw `HUB_BASE_URL` na realny adres wdrożenia, nie 127.0.0.1. Używaj wyłącznie HTTPS w produkcji. Nie loguj tokenów ani kodów.

### Weryfikacja profilu Java
1. Klient, korzystając z aktywnej sesji Microsoft/Minecraft Java, wysyła `POST /api/auth/challenge` z JSON `{"name":"NICK"}`. Otrzymuje `serverId` (ważny 120 s).
2. Klient wysyła bezpośrednio do oficjalnego `https://sessionserver.mojang.com/session/minecraft/join` POST JSON: `{"accessToken":"MINECRAFT_ACCESS_TOKEN_Z_AKTYWNEJ_SESJI","selectedProfile":"UUID_BEZ_MYŚLNIKÓW","serverId":"SERVER_ID_Z_KROKU_1"}`. Oczekiwany status 204. Nie wysyła tokenu Minecraft do Hubu. Nie prosi gracza o ręczne kopiowanie tokenu.
3. Klient wysyła `POST /api/auth/verify` z `{"serverId":"SERVER_ID_Z_KROKU_1"}`. Hub sprawdza sesję na oficjalnym hasJoined i zwraca `token` (sesja Hub ważna 24h) oraz `profile`.
4. Przechowuj token Hubu w bezpiecznym magazynie systemowym. Do prywatnych endpointów dołącz `Authorization: Bearer TOKEN_HUBU`. Przy 401 ponów proces weryfikacji. Ely.by i profile offline nie mają dostępu do operacji wymagających weryfikacji Microsoft; publiczny katalog i wygląd można odczytywać.
5. W kliencie dodaj przycisk „Połącz z Hubem”: `POST /api/auth/pair` z autoryzacją. Pokaż użytkownikowi jednorazowy kod (ważny 5 minut). Użytkownik otwiera stronę Hub i wpisuje kod. Nigdy nie publikuj kodu ani nie umieszczaj go w URL.

Dokumentacja protokołu sesji: https://minecraft.wiki/w/Java_Edition_protocol/Encryption

### Endpointy
Wszystkie odpowiedzi JSON oprócz tekstur PNG. Błędy: `{ "error": "opis" }`.
- GET /api/health — stan API, publiczne
- GET /api/cosmetics — `{cosmetics:[{id,name,type,textureUrl}]}`, publiczne
- GET /api/textures/:id — PNG, publiczne
- GET /api/players/:uuid/cosmetics — lista wyposażonych kosmetyków, publiczne
- GET /api/me — `{id,name,owner}`, sesja wymagana
- POST /api/auth/pair — kod WWW, sesja wymagana
- POST /api/auth/redeem — `{code}`, jednorazowy; zwraca token Hubu
- POST /api/auth/logout — unieważnij własną sesję
- POST /api/cosmetics — `{name,type,texture}` (base64 PNG bez prefiksu data:), właściciel
- DELETE /api/cosmetics/:id — właściciel
- POST /api/equip — `{id}`, sesja wymagana
- DELETE /api/equip/:type — sesja wymagana
- GET /api/friends — `{friends:[{id,name,status,direction}]}`, sesja wymagana
- POST /api/friends/request — `{name}`, sesja wymagana
- POST /api/friends/accept — `{id}`, sesja wymagana
- DELETE /api/friends/:id — usuń/odrzuć/anuluj, sesja wymagana

### Implementacja w grze
Dodaj panel znajomych z odświeżaniem po operacji i na otwarcie ekranu. Zaproszenia są dwustronne; znajomy pojawia się dopiero po akceptacji. Lista nie jest publiczna. Nie dodawaj prywatnych wiadomości, lokalizacji, publicznego statusu aktywności ani automatycznego przyjmowania zaproszeń. Dodaj lokalne blokowanie zaproszeń przed publicznym wydaniem. W rendererze pobieraj publiczne wyposażenie po UUID, przeliczaj względne URL tekstur względem HUB_BASE_URL, pobieraj PNG asynchronicznie, stosuj cache, limit współbieżności i backoff. Prawidłowo zwalniaj tekstury GPU. Ikony/odznaki renderuj przy nicku, peleryny na modelu postaci. Skrzydła wymagają własnego modelu/renderera w modzie — panel przechowuje wyłącznie teksturę. Nie wykonuj 1 zapytania na gracza co klatkę. Odświeżaj stan maksymalnie co 30–60 s tylko przy potrzebie. Nie zmieniaj zasobów vanilla ani kosmetyków obcych klientów. Testuj na obsługiwanych wersjach Minecraft.

## Stan i ograniczenia
- Kod JS przeszedł kontrolę składni Node. Migracja PostgreSQL i wdrożenie Vercel wymagają testu na prawdziwej bazie Neon; nie testowano prawdziwej sesji Minecraft. Wymagane testy integracyjne przed publikacją.
- Brak dostępu do istniejącego kodu AmyClient: trzeba dostosować launcher i mod do nowego kontraktu.
- Kosmetyki są bezpłatne lub odblokowywane za AmyCoins. W grze pozostaje jeden wyposażony kosmetyk na typ. Nie ma prawdziwych płatności ani renderera 3D.
- Katalog ograniczony do 200 wpisów, lista znajomych do 200 relacji, tekstury do 250 KB. Weryfikacja PNG sprawdza nagłówek i wymiary, nie dekoduje całego obrazu; przed publicznym wydaniem dodaj pełną walidację plików.
- Przed otwarciem publicznym dodaj limity per IP/użytkownik (zwłaszcza auth/challenge), testy blokowania zaproszeń, usuwanie konta i danych, moderację oraz informację o prywatności. Obecnie przechowywane są tylko UUID, nick, relacje i wyposażenie oraz krótkotrwałe skróty sesji/kodów. Nie udostępniaj publicznie danych znajomych.

## Aktualizacja istniejącej strony amyclient.vercel.app
1. W Neon SQL Editor, na tej samej bazie co DATABASE_URL, wykonaj **migration-v2.sql**. Nie kasuj istniejących tabel ani bazy. Migracja zachowuje stare kosmetyki jako darmowe i zapisuje już założone kosmetyki do garderoby. Można wykonać ponownie.
2. W repozytorium podłączonym do Vercel zastąp pliki z folderów api, public, src oraz package.json, vercel.json, README.md, schema.sql; dodaj migration-v2.sql. Nie zmieniaj DATABASE_URL ani OWNER_UUID.
3. Vercel powinien automatycznie wdrożyć nowy commit. Sprawdź /api/health (version:2) oraz /api/cosmetics.
4. Zaloguj się kodem z AmyClient. W panelu właściciela przyznaj monety własnemu kontu testowemu, dodaj darmowy i płatny PNG. Sprawdź zakup, ponowny zakup, brak środków, założenie, kod prezentowy (także ponowne wykorzystanie), blokowanie znajomych.

### Nowe endpointy (autoryzacja Bearer jak dotychczas)
- GET /api/wallet — {balance,history}; GET /api/inventory — {cosmetics:[...]}.
- POST /api/shop/buy — {id,price}; cena musi odpowiadać cenie w katalogu. Operacja atomowa, ponowny zakup nie obciąża drugi raz.
- POST /api/gifts/redeem — {code}; kod jednorazowy.
- POST /api/admin/coins — {name,coins}; właściciel.
- POST /api/admin/gifts — {coins,cosmeticId,days}; właściciel. Zwraca kod tylko przy utworzeniu.
- PATCH /api/cosmetics/:id — {price}; właściciel. POST /api/cosmetics obsługuje opcjonalne price (domyślnie 0). GET /api/cosmetics zwraca price.
- GET /api/admin/stats — właściciel. GET /api/blocks, POST /api/blocks {id}, DELETE /api/blocks/:id.
- POST /api/equip nadal działa dla darmowych kosmetyków i zakupionych przedmiotów; płatny kosmetyk bez uprawnienia zwraca 403.

### Płatności i ograniczenia
AmyCoins są wyłącznie wirtualnymi punktami. Źródła to codzienne nagrody, przyznanie przez właściciela i jednorazowe kody. Brak sprzedaży za pieniądze, wypłat, płatności kartą i losowych skrzynek. Vercel Hobby jest niekomercyjny; sprzedaż wymaga osobnego zgodnego hostingu, odpowiednich kont i udziału dorosłego opiekuna oraz prowizji. Nie dodano integracji Stripe ani PayPal.
Nie testowano prawdziwego wdrożenia ani migracji na Neon, renderera w grze, realnego logowania lub obciążenia. Kontrola składni i testy routingu z atrapą bazy nie zastępują testów integracyjnych. Przed udostępnieniem publicznym potrzebne są limity zapytań, walidacja całego PNG, moderacja, polityka prywatności, usuwanie kont i testy bezpieczeństwa.
