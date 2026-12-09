# ACFC Xmas 2026 🎄

Hub site for ACFC's Christmas 2026 event series. Live at **https://acfc-vietnam.github.io/xmas2026/** once GitHub Pages is on (Settings → Pages → Deploy from branch `main`, folder `/`).

| Path | What |
|---|---|
| `/` | Site frame: holds the background music (`assets/js/bgm.js`) and shows the pages below in a full-screen frame, so the music never stops between pages. Address bar shows `/?p=make-a-wish/` etc. |
| `/home/` | Series hub. The Wish Status card appears automatically from 19/12/2026 00:00 |
| `/make-a-wish/` | Embedded Tally form `LDKGNO` + sealing ceremony + key (copy / save as image) |
| `/wish-status/` | Countdown until 19/12/2026 00:00, then key lookup (via Apps Script) |
| `assets/js/frame.js` | On every page: opened directly → reloads inside the frame; inside the frame → passes taps up so the first tap starts the music |
| `assets/audio/xmas-medley.mp3` | Original instrumental medley (Jingle Bells → We Wish You a Merry Christmas → Deck the Halls → Jingle Bells), rendered by `tools/render-bgm.py` |
| `assets/js/config.js` | **All settings**: form ID, dates, Apps Script URL, transparent embed switch |
| `apps-script/` | Status lookup backend for communication.acfc@gmail.com (setup in its README) |
| `tally/` | Custom CSS for the Tally form (paste into Tally, see its README) |

## Key dates (Vietnam time)
- 30/11/2026: launch
- Fri 18/12/2026 23:59: form closes (per the KV; set in Tally)
- Sat 19/12/2026 00:00: Wish Status opens (enforced by the Apps Script)
- Wed 23/12/2026: Christmas event

## Testing
- Preview the ceremony without submitting: `/?p=make-a-wish/%23preview-key%3DTest12` (or `/make-a-wish/#preview-key=Test12`, which redirects there)
- Delete test submissions in Tally before launch.

## Placeholder art
All visuals are CSS placeholders until the event KV is ready. Colours are variables at the top of `assets/css/site.css` and `tally/make-a-wish.css`. Replace `assets/img/og-make-a-wish.png` (1200×630) with the KV link-preview image.
