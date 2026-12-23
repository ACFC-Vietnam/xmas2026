/* ACFC Xmas 2026 — shared site config.
   Edit here, not in the page scripts. All times are Vietnam time (UTC+7). */
window.XMAS_CONFIG = {
  tallyFormId: 'LDKGNO',

  // Make A Wish closes (Tally also closes the form itself at this time) — per the KV.
  formCloseAt: '2026-12-17T23:59:59+07:00',

  // Christmas event day.
  eventDate: '2026-12-23',

  // Wish Status page opens. The Apps Script enforces the same date server-side.
  // Opened 18/12 00:00; temporarily locked again until 15:00 on 23/12 (event day).
  wishStatusOpenAt: '2026-12-23T15:00:00+07:00',

  // Wish wall ("Bức tường ước nguyện") opens. Only letters with text in the Sheet's
  // "Nội dung hiển thị" column are shown, so it can open before every letter is reviewed.
  // Opened early on 16/12/2026.
  wishWallOpenAt: '2026-12-16T00:00:00+07:00',

  // From this moment, letters ticked in the Sheet's "Highlight" column lead the wall and the
  // random-letter panel. Order: 3 South → 1 North, 2 ACFC → 1 VFBS, 1 Office → 1 Store (all repeating;
  // see RULES in assets/js/wish-wall.js).
  wallHighlightFrom: '2026-12-23T14:30:00+07:00',

  // false = the form keeps its own paper background inside a letter frame (safe default).
  // Set to true ONLY after tally/make-a-wish.css is pasted into Tally's Custom CSS box,
  // so the envelope/letter cards float directly on the snowy scene.
  tallyTransparentBackground: true,

  // Google Analytics 4 Measurement ID (looks like G-XXXXXXXXXX). Blank = analytics off.
  ga4MeasurementId: '',

  // Paste the Apps Script web-app URL (ends in /exec) after deploying apps-script/Code.gs.
  appsScriptUrl: 'https://script.google.com/macros/s/AKfycbzBBKI9ay520mCFB8I958oTR2UIFfw4jWc7r6SFLaZlLg96dS5cOk0g8U53PRWFcT4G/exec'
};
