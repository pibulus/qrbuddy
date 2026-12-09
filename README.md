# QRBuddy

Print-ready gradient QR codes for links, Wi-Fi, photo slideshows, audio
mixtapes, and timed file drops.

Static codes never expire and never get held hostage behind a subscription
paywall.

**[Try it live at qrbuddy.app](https://qrbuddy.app)**

![QRBuddy gradient QR code studio](screenshots/hero.png)

## What it does

- **No-hostage QR codes:** Static links, Wi-Fi cards, contacts, and text encode
  directly into the pattern so they keep working forever.
- **Print-safe design studio:** Pick gradients, dot styles, frames, and center
  logos with built-in contrast checks so codes stay scannable on paper.
- **Shareable drops:** Create quick photo slideshows, audio mixtapes, or
  expiring file lockers from the same studio.

## Run it locally

```bash
git clone https://github.com/pibulus/qrbuddy.git
cd qrbuddy
deno task start
```

Runs with Deno and Fresh. Check `deno.json` for test and build tasks.

## Deep dive

- Architecture and printing notes live in [`docs/`](./docs/).

## License

See [`LICENSE`](LICENSE). Built by [Pablo](https://madebypablo.app) in Melbourne
and Bangkok.
