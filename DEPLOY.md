# Wdrożenie AmyClient Hub 2.0 – AmyStore

Ten katalog jest projektem Vercel. Launcher i Amy Core kontaktują się z `https://amyclient.vercel.app`.

1. W Neon wybierz bazę i gałąź, z której korzysta produkcyjny projekt. Wykonaj kolejno `schema.sql` i `migration-v2.sql`. Migracja zachowuje istniejące dane oraz dodaje centralny portfel, garderobę, obecność i zaproszenia.
2. Na Vercel ustaw produkcyjne `DATABASE_URL` i `OWNER_UUID`. Aby uruchomić wyszukiwanie oraz pobieranie w zakładce CurseForge, dodaj przyznany przez CurseForge klucz jako `CURSEFORGE_API_KEY`. Ustawienia te należą do operatora strony. Gracze używają gotowego launchera.
3. Prześlij zawartość katalogu do repozytorium połączonego z projektem Vercel. Katalog projektu powinien zawierać bezpośrednio `vercel.json`, `package.json`, `api/`, `src/` i `public/`. W sekcji Deployments wdrożenie tej wersji powinno mieć status Production i Current przy domenie `amyclient.vercel.app`.
4. Sprawdź `/api/health` oraz `/api/cosmetics`. Pierwszy endpoint wykonuje zapytanie PostgreSQL i sprawdza obecność migracji. HTTP 200 i `databaseReady: true` potwierdzają gotowość. HTTP 503 zawiera `databaseState`, które odróżnia brak konfiguracji, błędne dane połączenia, uprawnienia i brak migracji. `pairingReady: true` potwierdza dostępność tabel parowania nawet przed migracją AmyStore. Odpowiedź z `version: 1` oznacza, że domena nadal wskazuje stare wdrożenie.
5. Przetestuj kod parowania z launcherem. Następnie sprawdź zakup, garderobę i relację znajomych na dwóch kontach.

`DATABASE_URL` i klucz CurseForge przechowuj wyłącznie w prywatnej konfiguracji Vercel. Token Minecraft jest przekazywany do serwera sesji Mojang, a Hub używa osobnego tokenu.

Saldo AmyStore jest wspólne dla witryny i launchera. Stare salda zapisane lokalnie są niezależne od salda w Hubie. Dzienne 300 AmyCoins nalicza baza, według UTC.

## Testy bazy

`npm ci`, a następnie `npm test`. Test PostgreSQL używa izolowanej bazy PGlite i nie wymaga danych produkcyjnych.
