# Home Credit eShop Run

*Buy only what you can manage.*

A 90-second downhill race in a shopping cart through an old Czech town and a whole year. January sells treadmills in the snow, July sells air conditioners under palm trees, December ends at the Christmas market. Keep the tower standing and hit the thieves with a frying pan. Taking everything loses to buying wisely. Runs in the browser on phones and computers, in Czech and English.

## Run it

You need [Node.js](https://nodejs.org) 22.13 or newer.

```sh
npm install
npm run demo
```

Open http://localhost:8787 to play and http://localhost:8787/screen on the big screen. The window also prints the address for phones on the same Wi-Fi.

| | Steer | Brake | Frying pan |
|---|---|---|---|
| Phone | left thumb (or tilt, in settings) | right button | right button |
| Keyboard | A/D or arrows | Space | F |
| Gamepad | left stick | B or left trigger | A or X |

Graphics: **Ultra** for a gaming computer, **High** for ordinary ones, **Light** for phones, **Dev** for the weakest devices. Change it in settings, or add `?q=ultra`, `?q=high`, `?q=light` or `?q=dev` to the address. Phones use WebGL 2 instead of WebGPU (`?gl=0` turns that off). If the graphics connection drops or the picture stays black, the game restarts by itself in an easier mode; the last such problem is shown at the bottom of the settings. When a device cannot keep up, the game lowers only the internal resolution. Sharpness adapts to the speed of the device and recovers (`src/render/sharpness.ts`); the settings show the size of the drawn picture and the frames per second.

## Give the demo

1. Before people arrive: `npm run demo`, open `/screen` on the projector and click once so that it may play sound.
2. Open the game once on the demo computer and wait a minute. After that it also works without a network.
3. People scan the QR code, type a nickname and race. New results appear on the screen within a few seconds.
4. After a race, **Vyzvat kolegu** shows a link and a QR code. Whoever opens it races against exactly that run.

Five starter ghosts are always there. They are bots driving the real game, and they are labelled as robots.
To start with an empty leaderboard, stop the server and delete `data/game.sqlite*`.

## Put it on the internet (HTTPS)

HTTPS is needed for tilt steering, offline play and link copying on phones. Any server with Docker works:

```sh
docker build -t cart-chaos .
docker run -d --name cart -p 127.0.0.1:8787:8787 -e TRUST_PROXY=1 -v cart-data:/data cart-chaos
caddy reverse-proxy --from game.example.com --to localhost:8787
```

[Caddy](https://caddyserver.com) gets the certificate by itself. The leaderboard and ghosts live in the `cart-data` volume. Keep one instance only, because the database is a single file.
With your own certificate and no proxy: `TLS_CERT=cert.pem TLS_KEY=key.pem npm start`.

Settings (environment variables): `PORT`, `HOST`, `DATA_DIR`, `TLS_CERT`, `TLS_KEY`, `TRUST_PROXY=1` (only behind a proxy), `PHOTO_AVATARS=private` (hides the photo avatars in `data/`, not the one in `public/avatars/`).

## Avatars from photos

Only for people who agreed. The photo never leaves your computer: the whole conversion runs locally.

1. Save a photo from the front as `input/players/<name>.jpg`.
2. Follow [tools/avatar/README.md](tools/avatar/README.md). It takes about a minute per person after the first setup.
3. The avatar appears in the game menu. **Anyone who can open the game can see and pick it.** To put it on another server, copy `data/avatars/<name>.*` there.

### Use a MetaPerson avatar instead

This one does upload the photo, to Avatar SDK (Itseez3D, Inc., USA). Read these first (checked December 2026):

- [Terms](https://avatarsdk.com/eula/): accounts are only for businesses, and whoever signs up confirms they may bind the company. Ask your legal or purchasing team before using a work account.
- [Privacy policy](https://avatarsdk.com/privacy-policy/): no fixed deletion date for photos, and images may be used to train their algorithms. To have the photo deleted, write to privacy@itseez3d.com.
- [Prices](https://avatarsdk.com/pricing-cloud/): the first avatar is free, further ones cost in-app credits. The $800 a month Pro plan is only for companies under $2M revenue.

1. Make the avatar on https://metaperson.avatarsdk.com and export the **full body** as **GLB**, with ARKit blendshapes if offered.
2. `npm run import-avatar -- <downloaded file> player`

The old avatar is kept in `data/avatars/.previous`. The conversion runs on your computer.

Delete a person's photo, avatar and recorded runs:

```sh
npm run delete-person -- <name> [nickname]
```

This also deletes all side-by-side comparison pictures, because they show the photo. Run it on every computer that has the data. Runs driven with another avatar are found only by nickname, so add it. Phones that already loaded the avatar drop it the next time they open the game online.

`input/` and `data/` are ignored by git and by Docker, so photos and new photo avatars never reach GitHub by themselves. The main driver's finished 3D avatar is the one exception: they agreed to have it in `public/avatars/player.*`, so **everyone who can open the project or the page can see and download it**. `delete-person` removes it from there too, but older versions in the git history keep it. Everything measured from a photo (shape, colours, beard outline) is in `input/players/<name>.json`, which is private too; without it the avatar tools build a neutral person.

## Publish as a GitHub page

1. Settings, Pages, Source: **GitHub Actions** (once).
2. Actions, **Publish game page**, **Run workflow**. Repeat this step after every change you want online.

The page is public and has no server: results stay on each device, and challenges and `/screen` are missing. Of the photo avatars, only those listed in `public/avatars/index.json` with `"photo": true` are on the page. `npm run build:pages` builds the same files into `dist` for any other web server.

## Change things

| What | Where |
|---|---|
| Name, colours, logo | `src/config/brand.ts` (official logo files in `public/brand/`, never redraw them) |
| Months: start, weather, light, flags, slogans | `src/config/year.ts` |
| Decorations in each month | `src/render/Decor.ts` |
| Jokes at the start of a month | `m0` to `m11` in `src/config/texts.ts` |
| Shops in the town (names, colours, goods in the window), house signs, stucco | `src/render/atlas.ts` |
| Kinds of houses and their colours; which kind stands where | `src/render/house.ts`; `src/render/townPlan.ts` |
| All texts, Czech and English | `src/config/texts.ts` |
| Goods, weights, points | `src/config/items.ts` |
| Track, thieves, obstacles | `src/config/track.ts` (raise `TRACK_VERSION`, then `npm run ghosts`) |

## Tests

```sh
npm test                          # scoring, weight, recording, upload retry, validation, server
npm run demo                      # then, in another window:
node tools/e2e.mjs desktop        # also: phone, offline (needs Playwright)
```

## Measured

| | |
|---|---|
| Download until the menu | 25 MB |
| Download in total | 39.3 MB (limit was 40 MB), then more in the background for offline play |
| Recorded run | 56 to 85 KB for the starter ghosts (limit was 200 KB) |
| Triangles per frame, including shadows | Light 1.4 to 1.5, Dev 1.0 to 1.1, High 2.5 to 3.2, Ultra 3.4 to 7.6 million (most at the Christmas market) |
| Game logic per frame | about 1 ms, without drawing |

**Not measured: frames per second.** The game was built on a server without a graphics card, so 60 fps on a phone and on a gaming computer is a goal, not a result. The Docker image was not built either (no Docker on that server); its install and start steps were run by hand. Also never tried on real hardware: iPhone and Android, WebGPU (only the WebGL2 path ran), tilt steering, vibration, gamepad, and how the sound feels. Test these on your devices before the demo.

## How it works

`src/sim` is the whole game without graphics (fixed 60 steps per second, Rapier physics). `src/render` draws it with three.js. Ghosts and replays play recordings back at 20 frames per second and never simulate again. `server` is a small Node.js program with SQLite; it checks every uploaded run against the track and recomputes the score.

Sources and licences of all assets: [ASSETS.md](ASSETS.md).
