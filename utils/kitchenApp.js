// utils/kitchenApp.js
//
// The Red Stone Kitchen Android app (android-kitchen/) shows the kitchen
// website and adds window.RedStoneApp: Bluetooth printing and a few tablet
// settings. These helpers do nothing in a normal browser.
export const APP_DOWNLOAD_URL =
  "https://github.com/kirtcee/RedStoneSite/releases/download/kitchen-app/RedStoneKitchen.apk";

export const kitchenApp = () => (typeof window !== "undefined" && window.RedStoneApp) || null;

export function appStatus() {
  const app = kitchenApp();
  if (!app) return null;
  try {
    return JSON.parse(app.status());
  } catch {
    return null;
  }
}

export function appPairedPrinters() {
  try {
    return JSON.parse(kitchenApp()?.pairedPrinters() || "[]");
  } catch {
    return [];
  }
}

// after Accept / Print / Test Print: the app checks the print queue now
export function pokeAppPrinter() {
  try {
    kitchenApp()?.pokePrinter();
  } catch {}
}
