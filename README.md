# AmyClient Hub — Vercel + Neon
Polski panel WWW i API. Projekt startowy, nieopublikowany.

## Wdrożenie
1. Utwórz darmowy projekt Neon (https://console.neon.tech). W SQL Editor uruchom zawartość `schema.sql`. Skopiuj connection string do prywatnej zmiennej DATABASE_URL, nie do repozytorium.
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
- Kosmetyki są bezpłatne dla wszystkich zweryfikowanych użytkowników, po jednym na typ. Nie ma zakupu, płatności, prywatnych przydziałów ani renderera 3D.
- Katalog ograniczony do 200 wpisów, lista znajomych do 200 relacji, tekstury do 250 KB. Weryfikacja PNG sprawdza nagłówek i wymiary, nie dekoduje całego obrazu; przed publicznym wydaniem dodaj pełną walidację plików.
- Przed otwarciem publicznym dodaj limity per IP/użytkownik (zwłaszcza auth/challenge), blokowanie zaproszeń, usuwanie konta i danych, moderację oraz informację o prywatności. Obecnie przechowywane są tylko UUID, nick, relacje i wyposażenie oraz krótkotrwałe skróty sesji/kodów. Nie udostępniaj publicznie danych znajomych.
