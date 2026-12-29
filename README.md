# Radhey Launcher

Minecraft: Java Edition ka launcher, `radhey` theme ke look mein. Pehla version, **Windows 64-bit** ke liye.

Yeh official Minecraft product nahi hai, aur Mojang ya Microsoft se approved ya juda hua nahi hai.

![Play screen](docs/home.png)

## Isme kya hai

- Microsoft se sign-in (browser mein, ya chhote code se). Password launcher ko kabhi nahi dikhta.
- Koi bhi Minecraft version; har instance ka alag folder: apni worlds, settings aur mods.
- Game, sounds aur sahi Java apne aap Mojang ke servers se aate hain. Har file ka checksum check hota hai.
- **Online aur offline apne aap:** net ho to online. Net na ho to pehle se download kiya game khulta hai (single player), aur net aate hi launcher khud online ho jata hai. Pehla sign-in aur pehla download net ke saath hi hoga.
- Fabric, aur Modrinth se mods; mod ko jo doosre mods chahiye, woh saath aate hain.
- Dark, light ya computer ke hisaab se. RAM ki setting, "Check all files", log, saaf error messages.

Bina game kharide khelne ka koi raasta isme nahi hai.

## Aapko kya karna hai (iske bina koi sign-in nahi kar sakta)

### 1. Microsoft par app banayein

1. [entra.microsoft.com](https://entra.microsoft.com) kholein → **App registrations** → **New registration**.
2. Name: `Radhey Launcher`. ("Minecraft" ko naam ki shuruaat mein na rakhein, [Mojang ke niyam](https://www.minecraft.net/en-us/usage-guidelines).)
3. Supported account types: **Personal Microsoft accounts only** → **Register**.
4. **Authentication** → **Add a platform** → **Mobile and desktop applications** → address `http://localhost` likh kar save karein.
5. Wahin **Allow public client flows** ko **Yes** karein (code wale sign-in ke liye).
6. **Overview** se **Application (client) ID** copy karein. Client secret mat banayein, uski zaroorat nahi.

### 2. Mojang se manzoori lein

Naye apps ko Minecraft API ke liye Mojang ki manzoori chahiye: [aka.ms/mce-reviewappid](https://aka.ms/mce-reviewappid) par form bharein, client ID ke saath. Isme time lag sakta hai; form 19 November 2026 ko bharne wale ek developer ko do din baad tak jawab nahi mila tha ([post](https://learn.microsoft.com/en-us/answers/questions/6078582/minecraft-api-access-review-no-answer-yet-for-our)). Tab tak launcher sign-in ke aakhir mein "Mojang has not approved this launcher yet" dikhayega. Matlab baaki sab sahi hai.

### 3. ID launcher mein daalein

- **Sirf apne test ke liye:** launcher ki pehli screen par paste karein.
- **Players ke liye:** `config/app.json` mein `clientId` mein likhein aur installer dobara banayein. Phir players ko yeh screen nahi dikhegi.

ID password nahi hai, use app mein rakhna theek hai.

`config/app.json` mein `userAgent` bhi hai. Modrinth chahta hai ki isme app ka naam aur aapka contact ho, jaise `radhey-launcher/0.1.0 (contact address)`. Maine aapki jaankari khud se nahi daali.

## Installer

`dist/Radhey-Launcher-Setup-<version>.exe`: double-click, bas. Admin ki zaroorat nahi, game ki koi file andar nahi.

Installer par abhi digital signature nahi hai, isliye Windows SmartScreen "Windows protected your PC" dikha sakta hai (**More info → Run anyway**). Isse hatane ke liye code signing certificate kharidna padta hai.

| Kya | Kahan (Windows) |
|---|---|
| Launcher | `%LOCALAPPDATA%\Programs\radhey-launcher` |
| Game, Java, instances | `%LOCALAPPDATA%\RadheyLauncher` (Settings mein badal sakte hain) |
| Settings, sign-in (Windows se encrypted) | `%APPDATA%\Radhey Launcher` |

Uninstall karne par worlds aur settings rehti hain.

## Code

Electron 45, bina kisi UI framework aur bina runtime dependency ke. Electron isliye, kyunki uska Chromium theme ke kate hue corners (`corner-shape`) seedha dikhata hai aur Windows installer Linux par bhi ban jata hai.

```
src/core   kaam: download, Java, sign-in, start, mods (Electron ke bina bhi chalta hai)
src/main   window aur computer se judi cheezein
src/ui     screens
art tools  pictures, icon, test aur build ke tools
test       tests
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

Windows installer: Windows par `npm run installer`. Linux par Docker ke saath:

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

## Kya test hua (29 December 2026)

- 36 automatic tests, nakli Microsoft, Xbox aur Mojang servers ke saath: sign-in ke dono tareeke, 12 tarah ke inkaar, kharab file, cancel, crash, offline aur wapas online.
- Asli app virtual screen par: 12 steps, screenshots ke saath, console mein koi error nahi.
- Asli Mojang servers se download aur asli game: 26.4.1 (Java 25) world ke andar tak, 1.21.11 Fabric aur Mod Menu ke saath, 1.12.2 (Java 8). Account na hone se 26.4.1 aur 1.21.11 Mojang ke demo mode mein, sirf test code mein.
- 26.4.1 aur 1.12.2 internet poora band karke bhi khule.
- Asli bhari disk (chhoti virtual disk) par: saaf message, aadhi file koi nahi bachi.
- Installer Wine mein: install, shortcuts, app ka khulna. Windows wala Java aur 26.4.1 bhi Wine mein title screen tak.

## Kya test nahi hua

- **Asli Microsoft sign-in.** Client ID aur Mojang ki manzoori ke bina ho hi nahi sakta.
- **Asli Windows computer.** Wine Windows nahi hai: window ke buttons, SmartScreen, antivirus, Recycle Bin, sign-in ka encryption aur uninstall wahan dekhne honge.
- Asli graphics card, awaaz, multiplayer server par khelna, Game Pass account.
- Forge, NeoForge aur Quilt isme nahi hain, sirf Fabric. Launcher khud ko update nahi karta. Mac aur Linux ke installer nahi bane.

Licences: [LICENCES.txt](LICENCES.txt)
