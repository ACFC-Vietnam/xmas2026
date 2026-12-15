# Wish Status: Apps Script setup

Owner account: **communication.acfc@gmail.com**. Do this after Tally's Google Sheets sync has created the responses sheet.

1. Open the responses spreadsheet → **Extensions → Apps Script**.
2. Replace the default code with `Code.gs` from this folder and save.
3. In the sheet, add two columns at the far right:
   - **`Trạng thái`**: the status HR updates (e.g. "Đã nhận", "Đang chuẩn bị").
   - **`Ghi chú`** (optional): a short note shown under the status.
4. In the editor, run **`logHeaders`** (approve the permission prompt once). Check the log: every field should show `→ fieldName`. If one says *Not mapped*, edit its text in `FIELDS` to match part of the real column header.
5. Optional: put a real Submission ID into `testLookup` and run it to see the JSON.
6. **Deploy → New deployment → Web app**
   - Execute as: **Me (communication.acfc@gmail.com)**
   - Who has access: **Anyone**
7. Copy the URL ending in `/exec` and paste it into `appsScriptUrl` in `assets/js/config.js`.

Notes:
- Lookups return `NOT_OPEN` before **18/12/2026 00:00** (Vietnam time), whatever the website shows.
- Only the fields listed in `FIELDS` are returned. Email and phone are never sent.
- After editing the code, use **Deploy → Manage deployments → Edit → New version** so the `/exec` URL stays the same.

## Wish wall ("Những lá thư điều ước") — added 15/12/2026

The same web app also serves the wall: `.../exec?action=wall`.

1. In the responses sheet, add a column with the header **`Nội dung hiển thị`** (exact text; any position).
   - Type the text that should appear on the letter card. **Blank = the letter is not shown.**
   - From / To / team come from the existing columns automatically ("Bản thân" letters show **Chính mình** + the sender's store/department).
2. In Apps Script: **+ → Script**, name it `Wall`, paste `Wall.gs` from this folder.
3. Update `Code.gs` from this folder (keep your own `CONFIG` values). It adds one line at the top of `doGet` and fixes two renamed headers (`Khối`, `Phòng ban/ Cửa hàng`).
4. Run **`testWall`** once: the log shows how many letters would be published and the first 5.
5. **Deploy → Manage deployments → Edit → New version** (same `/exec` URL — nothing to change on the website).

Notes:
- The feed is cached for 5 minutes. Run `clearWallCache` to publish edits immediately.
- Never returned: Submission ID, email, phone, gift, reason.
- The website opens the wall at `wishWallOpenAt` in `assets/js/config.js` (18/12/2026 00:00).
