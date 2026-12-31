# Radhey Launcher

![Radhey Launcher](docs/banner.png)

Minecraft: Java Edition ka launcher, `radhey` theme ke look mein. Pehla version, **Windows 64-bit** ke liye.

Yeh official Minecraft product nahi hai, aur Mojang ya Microsoft se approved ya juda hua nahi hai.

![Play screen](docs/home.png)

## Isme kya hai

- **Seedha khulta hai, bina login ke.** Login sirf Panel aur Billing ka hai (neeche baayein **Sign in**). Microsoft wala page sirf tab aata hai jab koi **Play** dabata hai: Minecraft khud poochta hai ki game kisne kharida hai.
- **Single player aur Multiplayer**, dono Play page par: apni worlds, ek click mein seedha us world ke andar (Minecraft 1.20 aur naye; purane version mein game khulta hai aur world wahan chuni jati hai). Multiplayer mein apne aur doston ke servers, players ki ginti ke saath, aur **Join** seedha andar.
- **Apna poora launcher:** Play game ko yahin download karke yahin se chalata hai. Koi doosra launcher nahi chahiye.
- **Kamzor internet par bhi download:** download ke beech net toote to launcher 2 minute tak intezaar karta hai, screen par batata hai, aur kati hui file wahin se jodta hai (Range). Har file ka checksum jaancha jata hai. Instance ke page par **Download the game** se game sign-in se pehle bhi utar sakta hai; khelne ke liye account chahiye.
- Koi bhi Minecraft version; har instance ka alag folder: apni worlds, settings aur mods.
- Game, sounds aur sahi Java apne aap Mojang ke servers se aate hain. Har file ka checksum check hota hai.
- **Online aur offline apne aap:** net ho to online. Net na ho to pehle se download kiya game khulta hai (single player), aur net aate hi launcher khud online ho jata hai. Pehla sign-in aur pehla download net ke saath hi hoga.
- Fabric, aur Modrinth se mods; mod ko jo doosre mods chahiye, woh saath aate hain.
- **Modpacks:** Modrinth ka Fabric modpack ek click mein apna alag instance ban jata hai.
- **Crash Doctor:** game band ho jaye to log padh kar batata hai kya hua, kitna pakka hai, aur kya karna hai.
- **Skins:** apni skins ek jagah, ek click mein badlein. **One-click sets:** FPS, HUD, zoom, minimap, voice chat jaise mods ek saath, sab Modrinth se.
- **Backups of worlds:** har world ka backup, aur wapas laana purani ke bagal mein. Game mein khuli hui world ki copy nahi banti, kyunki woh kharab hoti.
- Dark, light ya computer ke hisaab se. RAM ki setting, har instance ke apne Java options, "Check all files", log, saaf error messages.

### Is PC par server

Naya server banane ke saare raaste 0.7.0 mein hata diye gaye: **Create server**, "With friends", Importer, aur modpack se server. Jo server purane version mein bana tha, woh apne console, backups, settings aur add-ons ke saath chalta rehta hai; sirf tab Hosting mein "This PC", **Backups** aur **Settings** dikhte hain.

### Radhey Host

- **Servers:** panel wale servers apne CPU, RAM aur disk ke saath. Start, Stop, Restart, Console, aur **Join**, jo Minecraft ko seedha us server mein kholta hai. Doston ke server bhi save hote hain, players ki ginti ke saath.
- Radhey Host wale server ke page par panel ke saare pages aur add-ons ek click par khulte hain, expiry aur **Renew** ke saath.
- **Panel** (`dash.radheyhost.in`) aur **Billing** (`radheyhost.in`) launcher ke andar: services, invoices, tickets, plans, tools, guides. Payment ki window bhi yahin khulti hai; doosri websites ke link browser mein.
- **Ctrl K:** har page, instance, server aur tool ek jagah se.
- Home par website ka chalu offer aur blog ke naye articles.
- **Social login:** panel ya billing mein Discord jaise button se ek baar sign-in karein, launcher wahi sign-in use karta hai. Panel mein kuch badalna nahi padta.
- **Google se login**, Panel aur Billing dono mein: page aapke browser mein khulta hai, aur login hote hi launcher khud andar aa jata hai. Iske liye server par teen chhote kaam ek baar karne hain: [server/README.md](server/README.md).
- Inke liye Microsoft account nahi chahiye.

Panel aur Billing mein sign-in unke apne page par hota hai. Launcher password nahi dekhta aur koi API key nahi rakhta; sirf wahi cookie is computer par rehti hai jo browser mein bhi rehti. **Settings → Sign out of both** se hat jati hai. Dono pate `config/app.json` mein hain (`panel`, `website`).

Bina game kharide khelne ka koi raasta isme nahi hai.

## Microsoft sign-in chalu karna (iske bina game nahi khulta)

Hosting, Panel aur Billing iske bina bhi chalte hain. Launcher players se koi ID nahi maangta, aur shuru mein koi login bhi nahi; yeh ek baar aapko karna hai.

**Haal (31 December 2026):** app ban gaya hai aur uski ID `config/app.json` mein hai (0.7.1). Microsoft ID ko, code wale sign-in ko aur `http://localhost` wale raste ko maanta hai. Baaki: Mojang ki manzoori (neeche 2), aur asli account se pehla sign-in.

### 1. Microsoft par app banayein

Microsoft ab har app ke liye ek "directory" (tenant) maangta hai; sirf Outlook ya Gmail wale account se seedha app nahi banta ([Microsoft ka jawab](https://learn.microsoft.com/en-us/answers/questions/1663127/question-regarding-notification-about-being-requir)). Directory free Azure account ya Microsoft 365 Developer Program se milti hai. Wahan ke kuch logon ne likha hai ki sign-up mein card ki jaankari maangi gayi.

1. [entra.microsoft.com](https://entra.microsoft.com) kholein → **App registrations** → **New registration**.
2. Name: `Radhey Launcher`. ("Minecraft" ko naam ki shuruaat mein na rakhein, [Mojang ke niyam](https://www.minecraft.net/en-us/usage-guidelines).)
3. Supported account types: **Personal accounts only** → **Register**.
4. **Authentication** → **Add a platform** → **Mobile and desktop applications** → address `http://localhost` likh kar save karein.
5. Wahin **Allow public client flows** ko **Yes** karein (code wale sign-in ke liye).
6. **Overview** se **Application (client) ID** copy karein. Client secret mat banayein, uski zaroorat nahi.

### 2. Mojang se manzoori lein

Naye apps ko Minecraft API ke liye Mojang ki manzoori chahiye: [aka.ms/mce-reviewappid](https://aka.ms/mce-reviewappid) par form bharein, client ID ke saath. Isme time lag sakta hai; form 19 November 2026 ko bharne wale ek developer ko do din baad tak jawab nahi mila tha ([post](https://learn.microsoft.com/en-us/answers/questions/6078582/minecraft-api-access-review-no-answer-yet-for-our)). Tab tak launcher sign-in ke aakhir mein "Mojang has not approved this launcher yet" dikhayega. Matlab baaki sab sahi hai.

### 3. ID launcher mein daalein

`config/app.json` mein `clientId` mein likhein aur installer dobara banayein (`npm run installer`). ID password nahi hai, use app mein rakhna theek hai. Jab tak ID nahi hai, sign-in ka button saaf bata deta hai ki Microsoft wala login abhi taiyaar nahi hai.

`config/app.json` mein `userAgent` bhi hai. Modrinth chahta hai ki isme app ka naam aur aapka contact ho, jaise `radhey-launcher/0.7.1 (contact address)`. Maine aapki jaankari khud se nahi daali.

## Installer

`dist/Radhey-Launcher-Setup-<version>.exe`: double-click, bas. Admin ki zaroorat nahi, aur alag se kuch install nahi karna. Isi ek file mein sab hai:

- launcher, saare add-ons, fonts, pictures, SFTP;
- **Java 25, 21 aur 17** (Microsoft ka OpenJDK): Minecraft 1.18 se 26.4.1 tak, game aur server dono ke liye.

Yeh cheezein internet se aati hain, aur andar nahi ho saktin:

- **Minecraft** khud, aur server ki file: Mojang kisi ko inhe baantne nahi deta. Launcher inhe Mojang se laata hai.
- **Java 8** (Minecraft 1.16.5 aur purane) Oracle ka hai, isliye andar nahi hai. Java 16 sirf 1.17 ko chahiye. Dono zaroorat padne par apne aap aate hain.

Installer par abhi digital signature nahi hai, isliye Windows SmartScreen "Windows protected your PC" dikha sakta hai (**More info → Run anyway**). Isse hatane ke liye code signing certificate kharidna padta hai.

| Kya | Kahan (Windows) |
|---|---|
| Launcher | `%LOCALAPPDATA%\Programs\radhey-launcher` |
| Game, Java, instances | `%LOCALAPPDATA%\RadheyLauncher` (Settings mein badal sakte hain) |
| Isi PC ke servers, backups ke saath | `%LOCALAPPDATA%\RadheyLauncher\servers` |
| Settings, sign-in (Windows se encrypted) | `%APPDATA%\Radhey Launcher` |

Uninstall karne par worlds aur settings rehti hain.

## Code

Electron 45, bina kisi UI framework ke. Ek hi runtime package hai, `ssh2` (SFTP ke liye; uska page, Importer, 0.7.0 mein hata, code aur uske tests abhi hain). Electron isliye, kyunki uska Chromium theme ke kate hue corners (`corner-shape`) seedha dikhata hai aur Windows installer Linux par bhi ban jata hai.

```
src/core   kaam: download, Java, sign-in, start, mods, modpacks, hosting, add-ons, SFTP, panel, Crash Doctor (Electron ke bina bhi chalta hai)
src/addons theme ke add-ons ka hisaab: lag, crash, map, config, players, rules
src/main   window, Panel aur Billing ke pages, computer se judi cheezein
src/ui     screens
art tools  pictures, icon, test aur build ke tools
test       tests
server     Google login ke liye Panel aur Billing ka hissa (installer mein nahi jata)
```

Node 22.12 ya naya chahiye.

```bash
npm ci
```

```bash
npm start
```

```bash
npm test
```

Asli app ke saath, nakli servers par. Ek window khulti hai aur khud chalti hai:

```bash
npm run test:app
```

Windows installer: Windows par `npm run installer`. Pehle `tools/java.mjs` teeno Java laata hai (pehli baar lagbhag 300 MB, baad mein sirf jaanch). Linux par Docker ke saath:

```bash
tools/box/installer.sh
```

Asli app aur asli game ke tests Linux par, virtual screen ke saath (`docker build -t radhey-launcher-box tools/box` ek baar):

```bash
tools/box/run.sh app node test/app.mjs
```

```bash
tools/box/run.sh game node tools/box/game.mjs 26.4.1 no 60
```

```bash
tools/box/windows.sh
```

## Kya test hua

**31 December 2026, Windows 11 (0.7.1):** Microsoft ki client ID lagi. Asli Microsoft server se poocha gaya, bina kisi login ke: ID maani gayi, code mila, browser wala page "Sign in to your Microsoft account" tak khula. Galat ID aur galat wapsi ka pata usi jaanch mein mana hue. 86 unit tests aur asli app par 41 steps pass. Installer 0.7.1 isi PC par 0.7.0 ke upar install hua, aur install kiye hue launcher ko bhi asli Microsoft se code mila.

**31 December 2026, Windows 11 (0.7.0):** Play page par Single player aur Multiplayer; server banane ka option hata.

- 86 unit tests pass. Asli app par nakli servers ke saath 41 steps pass (24 game, 17 Radhey Host): khaali list, world par ek click, Multiplayer se Join, aur kahin bhi server banane ka button nahi.
- Installer 0.7.0 isi PC par 0.6.1 ke upar install hua, purana instance "Ready" raha, har file ka checksum mila, dono tab chale.
- Asli Minecraft 26.4.1 ki version file mein world ko seedha kholne ka switch maujood hai. Asli account ke saath world ka khulna abhi nahi dekha gaya, kyunki tab sign-in ki client ID nahi thi.

**31 December 2026, Windows 11 (0.6.2):** Create and start ke baad kabhi-kabhi "This server is gone" dikhta tha aur server chalu nahi hota tha. Wajah: naye server ka page, servers ki taaza list aane se pehle khul jata tha. Ab launcher pehle list laata hai. App test ab dheere computer ko har baar khelta hai: purane code par woh fail hua, naye par pass.

- 85 unit tests, aur asli app par game aur hosting ke 24 steps, sab pass. Panel aur Billing ke steps is baar nahi chale; unka code nahi badla.

Abhi baaki: agar download shuru hote waqt hi internet band ho (abhi kuch bhi nahi aaya), to launcher 2 minute nahi rukta, teen koshish ke baad "No internet connection" kehta hai.

**31 December 2026, Windows 11 (0.6.1):** isi PC ka internet download ke beech baar-baar toota, aur 0.6.0 ne har baar kuch second mein haar maan li. Ab woh intezaar karta hai aur aage badhta hai; tests mein line baar-baar kaati gayi, aadhi file wahin se judi, aur galat data checksum se pakda gaya.

- 85 unit tests pass. Asli app par game ke 15 steps pass; hosting ke steps tab chhode gaye (`SKIP`), kyunki "a server on this PC: made and started" fail hua tha (0.6.2 mein theek).
- Installer 0.6.1 isi PC par 0.6.0 ke upar install hua. Minecraft 26.4.1 poora utra, har file ka checksum mila, instance "Ready" hai.

**31 December 2026, Windows 11 (0.6.0):** 0.5.0 mein Play Mojang ka alag launcher kholta tha; woh hata diya gaya, game phir se seedha yahin se chalta hai.

- **Asli Minecraft 26.4.1 isi PC par khula**, launcher ke apne engine se: version, Java 25, libraries aur 5404 assets Mojang se aaye, checksum mile, game ki window "Welcome to Minecraft" tak pahunchi, aur launcher ke Stop se band hui. Fabric ke saath bhi. Koi doosra launcher nahi laga. Yeh jaanch `tools/box/game.mjs` ki tarah Mojang ke apne demo mode mein hui, kyunki yahan koi sign-in kiya hua account nahi hai. App mein aisa koi switch nahi hai: wahan Play khareede hue account se chalta hai.
- Asli Java ko galat options diye: launcher ne har baar crash pakda, aur Crash Doctor ab wajah batata hai.
- 82 unit tests, aur asli app par 41 steps (17 hosting, 24 game), sab pass.
- Installer 0.6.0 isi PC par 0.5.0 ke upar install hua, purana instance raha. Asli internet par: panel ka asli login chala, Panel aur Billing ke page, mods aur modpacks ki search, Java options, aur Velocity server bana, chala, band hua. Play Microsoft ka page kholta hai aur batata hai ki client ID abhi baaki hai.

**31 December 2026, Windows 11 (0.4.0, bina login ke khulta hai):**

- 80 automatic tests, aur asli app par 40 steps nakli servers ke saath: launcher seedha khulta hai, neeche sirf Panel aur Billing ka **Sign in**, Microsoft ka page sirf Play par, login aur logout ke baad menu mein sahi naam.
- Installer 0.4.0 isi PC par 0.3.0 ke upar install hua, purana instance raha. Asli internet par: seedha khula, asli panel ke login ke tareeke, Panel aur Billing ke login page, mods aur modpacks ki search, asli prices, aur Velocity server bana, chala, band hua.

**30 December 2026, Windows 11 (0.3.0):**

- 80 automatic tests, nakli Microsoft, Xbox, Mojang, Modrinth, Hangar, SpigotMC, SFTP server, panel aur website ke saath.
- Asli app, nakli servers par: 39 steps, console mein koi error nahi. Panel ka sign-in, Google se login (Panel aur Billing), Start, Stop, Join, billing, payment ki window, server banana, har add-on, doosre host se import, modpack, Crash Doctor.
- Asli internet par: sabhi 9 server programs ki newest files milti hain; Paper aur Purpur poore download hue, checksum sahi. **Asli Velocity** server bana, asli Java ke saath chala, ping ka jawab diya, command li, band hua.
- Modrinth, Hangar, SpigotMC aur data packs mein asli search; DNS aur ek asli public server ka jawab.
- Installer 0.3.0 (319 MB), isi Windows 11 par: chupchaap install, launcher khula, pehli screen koi ID nahi maangti, teeno Java chale, Velocity server installer wale Java se bana aur chala (Java download nahi hua), asli panel ke login ke tareeke dikhe, uninstall ke baad program aur uski entry gayi, servers aur settings rahi.

**29 December 2026, Linux** (is din ka code, Radhey Host wale features se pehle):

- Asli Mojang servers se download aur asli game: 26.4.1 (Java 25) world ke andar tak, 1.21.11 Fabric aur Mod Menu ke saath, 1.12.2 (Java 8). Account na hone se 26.4.1 aur 1.21.11 Mojang ke demo mode mein, sirf test code mein.
- 26.4.1 aur 1.12.2 internet poora band karke bhi khule.
- Asli bhari disk (chhoti virtual disk) par: saaf message, aadhi file koi nahi bachi.
- Installer Wine mein: install, shortcuts, app ka khulna. Windows wala Java aur 26.4.1 bhi Wine mein title screen tak.

## Kya test nahi hua

- **Asli Microsoft sign-in.** Client ID ab hai; Mojang ki manzoori aur kisi asli account ka sign-in baaki hai. Isliye asli game sirf Mojang ke demo mode mein khula hai, kisi asli account se abhi nahi.
- **Asli Google login:** Google ki ID aur server ka hissa lagne ke baad hi ho sakta hai. Server ka hissa asli PHP, theme ki asli files aur asli Socialite ke saath jaancha gaya, aapke server par nahi.
- **Panel aur Billing mein asli sign-in ke baad ke pages:** asli servers ki list, Start aur Stop, Discord aur Paymenter wala sign-in, asli payment. Nakli panel par sab chalta hai; asli par pehli baar aap dekhenge.
- **Asli Minecraft server** (Paper, Vanilla, Fabric …) ka start: uske liye EULA accept karna padta hai, aur woh aapko karna hai.
- Internet se doston ka aana: bina router ki port forwarding ke iske liye apna relay server chahiye, jo abhi nahi hai.
- CurseForge (apni API key chahiye), launcher ke andar friends list, chat aur roles (inke liye apna backend chahiye), kai Microsoft accounts ek saath: abhi nahi hain, aur launcher inhe dikhata bhi nahi.
- Spigot aur BungeeCord ki file unke banane wale seedha nahi dete; apni `.jar` se chalte hain.
- SmartScreen, antivirus, uninstall, asli multiplayer server par Join, Game Pass account.
- **Game** Forge, NeoForge aur Quilt ke saath nahi khulta, sirf Fabric (modpacks bhi). Launcher khud ko update nahi karta. Mac aur Linux ke installer nahi bane.

Licences: [LICENCES.txt](LICENCES.txt)
