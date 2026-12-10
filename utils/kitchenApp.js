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

// The kitchen password saved in the app (Android secure storage), so staff
// don't type it every time. Empty string when none, or outside the app.
export function appSavedLogin() {
  try {
    return kitchenApp()?.savedLogin?.() || "";
  } catch {
    return "";
  }
}
export function appSaveLogin(password) {
  try {
    kitchenApp()?.saveLogin?.(password);
  } catch {}
}
export function appForgetLogin() {
  try {
    kitchenApp()?.forgetLogin?.();
  } catch {}
}
export function appHasSavedLogin() {
  try {
    return !!kitchenApp()?.hasSavedLogin?.();
  } catch {
    return false;
  }
}
