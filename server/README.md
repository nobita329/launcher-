# Launcher mein Google se login: server par kya karna hai

Google kisi bhi program ke andar apna login nahi khulne deta. Isliye launcher Google ka page aapke **browser** mein kholta hai, aur login hote hi launcher **khud** andar aa jata hai. Iske liye Panel aur Billing ko ek chhoti si cheez sikhani padti hai: Google ka jawab launcher tak pahunchana. Woh isi folder mein hai.

Jab tak yeh teen kaam nahi hote, launcher Google ka button dikhata hi nahi, ya saaf bata deta hai ki abhi nahi chalega. Email-password, Discord aur Radhey Host wala login waise hi chalta rehta hai.

## 1. Google se ID aur secret lein (ek baar, dono ke liye ek hi)

1. [console.cloud.google.com/apis/credentials](https://console.cloud.google.com/apis/credentials) kholein. Pehli baar ho to project banayein aur consent screen bharein (**External**, phir **Publish app**; sirf email aur naam maange jate hain).
2. **Create credentials → OAuth client ID → Web application**.
3. **Authorised redirect URIs** mein yeh dono pate daalein, ek bhi akshar badle bina:

   ```
   https://dash.radheyhost.in/auth/social/google/callback
   https://radheyhost.in/oauth/google/callback
   ```

4. **Client ID** aur **Client secret** copy kar lein. Secret kisi ko na bhejein, chat mein bhi nahi.

## 2. Panel (Pterodactyl)

1. Panel ke admin mein **Social Login → Google**: ID aur secret daal kar chalu karein.
2. **Same email address** ko On karein, agar aap chahte hain ki jis customer ka wahi email hai woh seedha apne account mein aaye. Off ho to customer ko pehle ek baar **Account → Connections** mein Google jodna padega. Admin account hamesha password se hi pehli baar judta hai.
3. `panel/launcher-google.php` ko server par daalein aur chalayein:

   ```bash
   sudo php launcher-google.php /var/www/pterodactyl
   ```

Yeh theme ki teen files mein kuch lines jodta hai. Kuch bhi likhne se pehle sab jaanchta hai; theme alag ho to kuch nahi badalta aur bata deta hai. Hatana ho to:

```bash
sudo php launcher-google.php /var/www/pterodactyl --undo
```

**Theme update karne ke baad** ise ek baar phir chalana hai, kyunki update files ko wapas pehle jaisa kar deta hai.

## 3. Billing (Paymenter)

1. Admin → **Settings → Social login**: Google chalu karein, wahi ID aur secret daalein.
2. Admin → **Extensions → Install Extension → Upload Extension**: `billing/RadheyLauncher.zip` chunein.
3. **Ready to Install** mein **Radhey Launcher** par **Install**, phir uski setting mein **enabled** On.

Paymenter Google se sirf unhi ko andar aane deta hai jinka usi email se account pehle se hai. Baaki logon ko woh register page par bhejta hai. Yeh Paymenter ka apna niyam hai.

## Kya yeh surakshit hai

- Kaun andar aayega, yeh ab bhi sirf Panel aur Paymenter tay karte hain. 2FA bhi waise hi rehta hai.
- Google ka jawab sirf usi computer par jata hai jahan browser khula hai (`127.0.0.1`), kisi doosri website par nahi.
- Woh jawab akela kisi kaam ka nahi: use sirf wahi launcher istemal kar sakta hai jisne login shuru kiya tha.
- Website par browser se hone wala aam login bilkul nahi badalta.

## Kya jaancha gaya

Asli PHP 8.3, theme ki asli files, Laravel ke asli Request aur Session, aur asli Socialite ke saath: jaana, wapas aana, galat aur nakli jawab, script lagana aur hatana. **Asli Google account ke saath aapke server par abhi nahi**, kyunki uske liye upar wali ID chahiye.
