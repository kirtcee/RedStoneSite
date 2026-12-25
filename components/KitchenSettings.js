// components/KitchenSettings.js
//
// Kitchen ☰ > Settings. Everything staff (or the owner) might need to set up
// or check, in one place:
//   Printer  status (online / offline / paper), Test Print, print tickets
//            automatically on Accept (carryout, delivery, how many copies),
//            clear stuck tickets, and the one-time printer setup steps with
//            the address to type into the printer
//   Sound    on/off and a test
//   Screen   reload the kitchen screen
// Printer settings are saved on the server (pages/api/printer.js), so every
// tablet and the printer follow the same ones.
import { useEffect, useRef, useState } from "react";
import { auth } from "../utils/firebaseConfig";
import KitchenSheet from "./KitchenSheet";
import { startRing } from "../utils/kitchenSounds";
import { kitchenApp, appStatus, appPairedPrinters, appHasSavedLogin, appForgetLogin, APP_DOWNLOAD_URL } from "../utils/kitchenApp";

async function printerApi(action, extra = {}) {
  const idToken = await auth.currentUser?.getIdToken();
  const res = await fetch("/api/printer", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken, action, ...extra }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.reason || `error ${res.status}`);
  return data;
}

const ago = (ms) => {
  if (!ms) return "never";
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s} sec ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} hr ago` : `${Math.round(h / 24)} days ago`;
};

const clockSec = (ms) =>
  new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit", timeZone: "America/Toronto" });
// one line of Printer activity, in plain words
// who took a ticket: the Pi bridge, the kitchen app, or the Star's own CloudPRNT
function printedBy(by) {
  const b = String(by || "");
  if (b.startsWith("pi:")) return "the printer bridge (Pi)";
  if (b.startsWith("app:")) return "the kitchen tablet (Bluetooth)";
  return "the Star printer's own CloudPRNT (network)";
}

function activityText(e) {
  const what = e.kind === "test" ? "test ticket" : "order ticket";
  switch (e.what) {
    case "offered":
      return `Printer checked in. A ${what} was waiting.`;
    case "sent":
      return `Sent the ${what} to ${printedBy(e.by)} (${e.type === "text/plain" ? "plain text" : "picture"}, ${Math.round((e.bytes || 0) / 1024)} KB).`;
    case "sent again":
      return `Sent the ${what} again to ${printedBy(e.by)}: the printer never said the first one printed, so it's marked REPRINT.`;
    case "result":
      return String(e.code || "").startsWith("2") ? "Printer says: printed OK." : `Printer says it couldn't print: ${e.code}`;
    case "taken":
      return "Another printer took that ticket first (no double print).";
    case "no-job":
      return `Printer asked for a ticket that isn't there (token ${e.token || "none"}).`;
    case "refused":
      return `Refused a request: the address didn't match (${e.method} ${e.url}).`;
    case "error":
      return `Website error (${e.method}): ${e.error}`;
    default:
      return e.what;
  }
}

function Switch({ on, onChange, label, sub, disabled }) {
  return (
    <button type="button" className={`set-row set-switch${on ? " is-on" : ""}`} onClick={() => onChange(!on)} disabled={disabled} aria-pressed={on}>
      <span className="set-row__text">
        <span className="set-row__label">{label}</span>
        {sub && <span className="set-row__sub">{sub}</span>}
      </span>
      <span className="set-switch__track" aria-hidden="true">
        <span className="set-switch__dot" />
      </span>
    </button>
  );
}

export default function KitchenSettings({ open, onClose, alertsEnabled, onEnableSound, audioCtxRef, onPrinterChange }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(null);
  const [showSetup, setShowSetup] = useState(false);
  const stopTest = useRef(null);
  // the Android kitchen app (only when this screen runs inside it)
  const [app, setApp] = useState(null);
  const [paired, setPaired] = useState(null); // list shown by "Choose printer"
  const [ipDraft, setIpDraft] = useState(null); // printer IP being typed (Network)
  const isApp = !!kitchenApp();

  const load = async () => {
    setApp(appStatus());
    try {
      const d = await printerApi("status");
      setInfo(d);
      setError(null);
      onPrinterChange?.(d);
    } catch (e) {
      setError(`Couldn't load the printer settings (${e.message}).`);
    }
  };
  // result of the app's Bluetooth test
  useEffect(() => {
    if (!open || !isApp) return undefined;
    const onApp = (e) => {
      const t = e.detail?.test;
      if (t) setNote(t === "ok" ? { ok: true, text: "Bluetooth test printed." } : { ok: false, text: `Bluetooth test didn't print: ${t}` });
      setApp(appStatus());
    };
    window.addEventListener("redstoneapp", onApp);
    return () => window.removeEventListener("redstoneapp", onApp);
  }, [open, isApp]);

  useEffect(() => {
    if (!open) return undefined;
    load();
    const id = setInterval(load, 10000);
    return () => {
      clearInterval(id);
      stopTest.current?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const run = async (key, job, okText) => {
    setBusy(key);
    setNote(null);
    try {
      await job();
      if (okText) setNote({ ok: true, text: okText });
      await load();
    } catch (e) {
      setNote({ ok: false, text: `Didn't work (${e.message}). Check the connection and try again.` });
    } finally {
      setBusy(null);
    }
  };
  const save = (patch) => {
    const settings = { ...info.settings, ...patch };
    setInfo((i) => ({ ...i, settings })); // show it straight away
    run("save", () => printerApi("save", { settings }), "Saved.");
  };
  const testSound = () => {
    if (!alertsEnabled) onEnableSound();
    stopTest.current?.();
    const stop = startRing(audioCtxRef.current);
    stopTest.current = stop;
    setTimeout(stop, 4000);
  };

  const p = info?.printer;
  const s = info?.settings;
  const state = !p ? "loading" : !p.everSeen ? "new" : !p.online ? "offline" : p.problem ? "problem" : "online";
  const stateText = {
    loading: "Checking...",
    new: "Not set up yet",
    offline: "Offline",
    problem: `Needs attention: ${p?.problem}`,
    online: "Online and ready",
  }[state];

  return (
    <KitchenSheet title="Settings" onClose={onClose}>
      <div className="set">
        {error && <div className="set-msg set-msg--bad">{error}</div>}

        <section className="set-sec">
          <h3>Printer</h3>
          <div className={`set-status set-status--${state}`}>
            <span className="set-status__dot" />
            <span className="set-status__text">
              {stateText}
              {p?.everSeen && <span className="set-status__sub">Last check-in {ago(p.lastSeenMs)}</span>}
            </span>
            <button
              type="button"
              className="set-btn set-btn--main"
              disabled={!!busy || !info}
              onClick={() => run("test", () => printerApi("test"), "Test ticket sent. It prints within a few seconds if the printer is online.")}
            >
              {busy === "test" ? "Sending..." : "Test Print"}
            </button>
          </div>
          {state === "offline" && (
            <div className="set-help">
              Check the printer is switched on, has paper, and its internet cable is plugged in. It checks in every few
              seconds when it's working. Another app connected to it by USB (like DoorDash) can also block it: connect
              that app by Bluetooth instead.
            </div>
          )}

          {s && (
            <div className="set-group">
              <Switch
                on={s.autoPrint}
                onChange={(v) => save({ autoPrint: v })}
                label="Print a ticket when an order is accepted"
                sub="Tickets print by themselves, even if this tablet is asleep."
                disabled={busy === "save"}
              />
              {s.autoPrint && (
                <>
                  <Switch on={s.carryout} onChange={(v) => save({ carryout: v })} label="Carryout orders" disabled={busy === "save"} />
                  <Switch on={s.delivery} onChange={(v) => save({ delivery: v })} label="Delivery orders" disabled={busy === "save"} />
                  <div className="set-row">
                    <span className="set-row__text">
                      <span className="set-row__label">Copies of each ticket</span>
                      <span className="set-row__sub">For example 2: one for the kitchen, one for the driver.</span>
                    </span>
                    <span className="set-seg">
                      {[1, 2, 3].map((n) => (
                        <button key={n} type="button" className={s.copies === n ? "is-on" : ""} onClick={() => save({ copies: n })} disabled={busy === "save"}>
                          {n}
                        </button>
                      ))}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          {info?.queued > 0 && (
            <div className="set-row set-row--plain">
              <span className="set-row__text">
                <span className="set-row__label">
                  {info.queued} ticket{info.queued === 1 ? "" : "s"} waiting to print
                </span>
                <span className="set-row__sub">They print as soon as the printer is online. Clear them if they're old.</span>
              </span>
              <button type="button" className="set-btn" disabled={!!busy} onClick={() => run("clear", () => printerApi("clearQueue"), "Cleared.")}>
                Clear
              </button>
            </div>
          )}

          {info?.activity?.length > 0 && (
            <div className="set-log">
              <div className="set-log__title">Printer activity (newest first)</div>
              {info.activity.map((e, i) => (
                <div key={i} className={`set-log__row${e.what === "error" || e.what === "refused" || (e.what === "result" && !String(e.code || "").startsWith("2")) ? " is-bad" : ""}`}>
                  <span className="set-log__time">{clockSec(e.t)}</span>
                  <span>{activityText(e)}</span>
                </div>
              ))}
            </div>
          )}

          <button type="button" className="set-link" onClick={() => setShowSetup((v) => !v)}>
            {showSetup ? "Hide printer setup" : "Printer setup (one time)"}
          </button>
          {showSetup && (
            <div className="set-tip">
              <strong>Using the printer bridge (Raspberry Pi)?</strong> Tap Copy next to the address below, open the
              bridge's page (redstone-bridge.local), paste it under Website tickets, and tap Save. Skip the other
              steps.
            </div>
          )}
          {showSetup && (
            <ol className="set-steps">
              <li>Plug the printer into the internet router with its network cable, turn it on, and load paper.</li>
              <li>
                Hold the printer's FEED button while turning it on: it prints its settings. Find its <strong>IP address</strong>.
              </li>
              <li>
                On a computer or phone on the same wifi, type that IP address into the browser to open the printer's own
                settings page (or use Star's free "Star Quick Setup Utility" app). If it asks for a password, it's in the
                printer's manual or on its label.
              </li>
              <li>
                Open <strong>CloudPRNT</strong>, turn it on, and paste this as the <strong>Server URL</strong>:
                <div className="set-url">
                  <code>{info?.setupUrl || "Loading..."}</code>
                  {info?.setupUrl && (
                    <button
                      type="button"
                      className="set-btn"
                      onClick={() => navigator.clipboard?.writeText(info.setupUrl).then(() => setNote({ ok: true, text: "Address copied." }))}
                    >
                      Copy
                    </button>
                  )}
                </div>
                Set the check every (polling) time to 5 seconds, save, and restart the printer.
              </li>
              <li>Within a minute this page says "Online and ready". Tap Test Print.</li>
            </ol>
          )}
        </section>

        {isApp && app ? (
          <section className="set-sec">
            <h3>This tablet: printing</h3>
            <div className="set-group">
              <Switch
                on={app.printing}
                onChange={(v) => {
                  kitchenApp().setPrinting(v, info?.setupUrl || "");
                  setTimeout(() => setApp(appStatus()), 300);
                  if (v && !app.printerAddress) setNote({ ok: false, text: "Now choose the printer below." });
                }}
                label="Print tickets from this tablet"
                sub="Only turn this on for ONE tablet, the one that stays in the kitchen."
              />
              <div className="set-row">
                <span className="set-row__text">
                  <span className="set-row__label">Connect to the printer by</span>
                  <span className="set-row__sub">
                    Network lets DoorDash keep Bluetooth for itself. Use the printer's IP address (from its settings page).
                  </span>
                </span>
                <span className="set-seg">
                  {[
                    ["bt", "Bluetooth"],
                    ["lan", "Network"],
                  ].map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      className={(app.connType || "bt") === k ? "is-on" : ""}
                      onClick={() => {
                        kitchenApp().setConnection(k, app.lanIp || "");
                        setApp(appStatus());
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </span>
              </div>
              {app.connType === "lan" && (
                <div className="set-row">
                  <span className="set-row__text">
                    <span className="set-row__label">Printer IP address</span>
                    <input
                      className="set-input"
                      inputMode="decimal"
                      placeholder="192.168.2.151"
                      value={ipDraft ?? app.lanIp ?? ""}
                      onChange={(e) => setIpDraft(e.target.value)}
                    />
                  </span>
                  <button
                    type="button"
                    className="set-btn"
                    onClick={() => {
                      kitchenApp().setConnection("lan", (ipDraft ?? app.lanIp ?? "").trim());
                      setIpDraft(null);
                      setApp(appStatus());
                      setNote({ ok: true, text: "Saved. Tap Test below." });
                    }}
                  >
                    Save
                  </button>
                </div>
              )}
              {app.connType !== "lan" && (
              <div className="set-row">
                <span className="set-row__text">
                  <span className="set-row__label">Printer: {app.printerName || "none chosen"}</span>
                  <span className="set-row__sub">
                    {app.bluetoothAllowed
                      ? "Pair it first in Android Settings > Connections > Bluetooth."
                      : "Allow \"Nearby devices\" for this app when Android asks."}
                  </span>
                </span>
                <button type="button" className="set-btn" onClick={() => setPaired(appPairedPrinters())}>
                  Choose
                </button>
              </div>
              )}
              {app.connType !== "lan" && paired && (
                <div className="set-pick">
                  {paired.length === 0 && <div className="set-row__sub">No paired Bluetooth devices found.</div>}
                  {paired.map((d) => (
                    <button
                      key={d.address}
                      type="button"
                      className={`set-btn${d.address === app.printerAddress ? " set-btn--main" : ""}`}
                      onClick={() => {
                        kitchenApp().choosePrinter(d.address, d.name);
                        setPaired(null);
                        setApp(appStatus());
                        setNote({ ok: true, text: `Printer set: ${d.name}. Tap Bluetooth Test.` });
                      }}
                    >
                      {d.name}
                    </button>
                  ))}
                </div>
              )}
              <div className="set-row">
                <span className="set-row__text">
                  <span className="set-row__label">{app.connType === "lan" ? "Network Test" : "Bluetooth Test"}</span>
                  <span className="set-row__sub">Prints straight from this tablet, without the website.</span>
                </span>
                <button
                  type="button"
                  className="set-btn"
                  onClick={() => {
                    const r = kitchenApp().bluetoothTest();
                    setNote(r === "started" ? { ok: true, text: "Printing a Bluetooth test..." } : { ok: false, text: r });
                  }}
                >
                  Test
                </button>
              </div>
              <div className="set-row">
                <span className="set-row__text">
                  <span className="set-row__label">
                    {app.printing ? `Last check ${ago(app.lastPollMs)}, last ticket printed ${ago(app.lastPrintMs)}` : "Bluetooth printing is off on this tablet"}
                  </span>
                  {app.lastError && app.lastErrorMs > app.lastPrintMs && (
                    <span className="set-row__sub set-bad">
                      {ago(app.lastErrorMs)}: {app.lastError}
                    </span>
                  )}
                </span>
              </div>
              {!app.batteryUnrestricted && (
                <div className="set-row">
                  <span className="set-row__text">
                    <span className="set-row__label">Let the app run all the time</span>
                    <span className="set-row__sub">So Android never pauses printing to save battery.</span>
                  </span>
                  <button type="button" className="set-btn" onClick={() => kitchenApp().askBatteryUnrestricted()}>
                    Allow
                  </button>
                </div>
              )}
              <div className="set-row">
                <span className="set-row__text">
                  <span className="set-row__label">Kitchen address</span>
                  <span className="set-row__sub">
                    {app.siteUrl} (app version {app.version})
                  </span>
                </span>
                <button type="button" className="set-btn" onClick={() => kitchenApp().changeSiteUrl()}>
                  Change
                </button>
              </div>
              {typeof kitchenApp()?.hasSavedLogin === "function" && (
                <div className="set-row">
                  <span className="set-row__text">
                    <span className="set-row__label">Saved password</span>
                    <span className="set-row__sub">
                      {appHasSavedLogin()
                        ? "This tablet signs in by itself."
                        : "Not saved. It's saved the next time someone signs in with \"Remember on this tablet\" ticked."}
                    </span>
                  </span>
                  {appHasSavedLogin() && (
                    <button
                      type="button"
                      className="set-btn"
                      onClick={() => {
                        appForgetLogin();
                        setApp(appStatus());
                        setNote({ ok: true, text: "Saved password removed from this tablet." });
                      }}
                    >
                      Forget
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className="set-sec">
            <h3>Kitchen app (Android)</h3>
            <div className="set-row set-row--plain">
              <span className="set-row__text">
                <span className="set-row__label">Print over Bluetooth with the kitchen app</span>
                <span className="set-row__sub">
                  The same kitchen screen as an app, which can print to the Star printer over Bluetooth. Open this on the
                  kitchen tablet to download and install it.
                </span>
              </span>
              <a className="set-btn" href={APP_DOWNLOAD_URL}>
                Get the App
              </a>
            </div>
          </section>
        )}

        <section className="set-sec">
          <h3>Sound</h3>
          <div className="set-row set-row--plain">
            <span className="set-row__text">
              <span className="set-row__label">{alertsEnabled ? "New order sound is on" : "New order sound is off"}</span>
              <span className="set-row__sub">Keep the tablet volume all the way up.</span>
            </span>
            <button type="button" className="set-btn" onClick={testSound}>
              {alertsEnabled ? "Test Sound" : "Turn On"}
            </button>
          </div>
        </section>

        <section className="set-sec">
          <h3>Screen</h3>
          <div className="set-row set-row--plain">
            <span className="set-row__text">
              <span className="set-row__label">Reload the kitchen screen</span>
              <span className="set-row__sub">If something looks stuck. Orders are never lost by reloading.</span>
            </span>
            <button type="button" className="set-btn" onClick={() => window.location.reload()}>
              Reload
            </button>
          </div>
        </section>

        {note && <div className={`set-msg${note.ok ? "" : " set-msg--bad"}`}>{note.text}</div>}
      </div>

      <style jsx>{`
        .set { display: flex; flex-direction: column; gap: 18px; font-size: 17px; }
        .set-sec h3 { margin: 0 0 10px; font-size: 20px; font-weight: 800; }
        .set-status {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 14px 16px;
          border-radius: 18px;
          background: rgba(0, 0, 0, 0.05);
        }
        .set-status__dot { width: 14px; height: 14px; border-radius: 50%; background: #999; flex: 0 0 auto; }
        .set-status--online .set-status__dot { background: #1fa855; box-shadow: 0 0 0 4px rgba(31, 168, 85, 0.2); }
        .set-status--offline .set-status__dot,
        .set-status--problem .set-status__dot { background: #d32f2f; box-shadow: 0 0 0 4px rgba(211, 47, 47, 0.2); }
        .set-status__text { flex: 1; font-weight: 800; font-size: 18px; }
        .set-status__sub { display: block; font-size: 15px; font-weight: 500; color: #666; }
        .set-help { margin-top: 8px; color: #8a3a00; font-weight: 600; }
        .set-group { margin-top: 10px; border-radius: 18px; background: rgba(0, 0, 0, 0.04); overflow: hidden; }
        :global(.set-row) {
          display: flex;
          align-items: center;
          gap: 14px;
          width: 100%;
          padding: 14px 16px;
          border: 0;
          border-bottom: 1px solid rgba(0, 0, 0, 0.06);
          background: transparent;
          color: inherit;
          font: inherit;
          text-align: left;
        }
        :global(.set-row:last-child) { border-bottom: 0; }
        .set-row--plain { margin-top: 10px; border-radius: 18px; background: rgba(0, 0, 0, 0.04); border-bottom: 0; }
        :global(.set-row__text) { flex: 1; display: flex; flex-direction: column; gap: 2px; }
        :global(.set-row__label) { font-weight: 700; }
        :global(.set-row__sub) { font-size: 15px; color: #666; }
        :global(.set-switch) { cursor: pointer; }
        :global(.set-switch__track) {
          position: relative;
          width: 56px;
          height: 32px;
          flex: 0 0 auto;
          border-radius: 999px;
          background: rgba(0, 0, 0, 0.18);
          transition: background 0.2s;
        }
        :global(.set-switch__dot) {
          position: absolute;
          top: 3px;
          left: 3px;
          width: 26px;
          height: 26px;
          border-radius: 50%;
          background: #fff;
          box-shadow: 0 2px 4px rgba(0, 0, 0, 0.25);
          transition: left 0.2s;
        }
        :global(.set-switch.is-on .set-switch__track) { background: #1fa855; }
        :global(.set-switch.is-on .set-switch__dot) { left: 27px; }
        .set-seg { display: flex; gap: 4px; padding: 4px; border-radius: 999px; background: rgba(0, 0, 0, 0.08); }
        .set-seg button {
          min-width: 48px;
          padding: 8px 12px;
          border: 0;
          border-radius: 999px;
          background: transparent;
          font: inherit;
          font-weight: 800;
          cursor: pointer;
        }
        .set-seg button.is-on { background: #0b1f44; color: #fff; }
        .set-btn {
          flex: 0 0 auto;
          padding: 12px 20px;
          border: 1px solid rgba(0, 0, 0, 0.15);
          border-radius: 999px;
          background: #fff;
          color: #111;
          font: inherit;
          font-weight: 800;
          cursor: pointer;
        }
        .set-btn--main { border: 0; background: #0b1f44; color: #fff; }
        .set-btn:disabled { opacity: 0.6; cursor: wait; }
        .set-link {
          margin-top: 12px;
          padding: 4px 0;
          border: 0;
          background: none;
          color: #1f3fd1;
          font: inherit;
          font-weight: 700;
          text-decoration: underline;
          cursor: pointer;
        }
        .set-tip { margin: 8px 0 0; line-height: 1.4; }
        .set-steps { margin: 8px 0 0; padding-left: 22px; display: flex; flex-direction: column; gap: 8px; line-height: 1.4; }
        .set-url { display: flex; align-items: center; gap: 8px; margin: 6px 0; }
        .set-url code {
          flex: 1;
          min-width: 0;
          padding: 10px 12px;
          border-radius: 12px;
          background: rgba(0, 0, 0, 0.06);
          font-size: 14px;
          overflow-wrap: anywhere;
        }
        .set-log { margin-top: 12px; padding: 12px 14px; border-radius: 18px; background: rgba(0, 0, 0, 0.04); font-size: 15px; }
        .set-log__title { margin-bottom: 6px; font-weight: 800; }
        .set-log__row { display: flex; gap: 10px; padding: 4px 0; border-top: 1px solid rgba(0, 0, 0, 0.05); overflow-wrap: anywhere; }
        .set-log__row.is-bad { color: #9b1c1c; font-weight: 700; }
        .set-log__time { flex: 0 0 auto; color: #666; font-variant-numeric: tabular-nums; }
        .set-input {
          margin-top: 6px;
          padding: 10px 14px;
          border: 1px solid rgba(0, 0, 0, 0.2);
          border-radius: 999px;
          font: inherit;
          font-size: 18px;
          max-width: 260px;
        }
        .set-pick { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 16px; border-bottom: 1px solid rgba(0, 0, 0, 0.06); }
        :global(.set-bad) { color: #9b1c1c; font-weight: 700; }
        a.set-btn { text-decoration: none; display: inline-block; }
        .set-msg { padding: 12px 14px; border-radius: 14px; background: #e7f6ec; color: #135c2f; font-weight: 700; }
        .set-msg--bad { background: #fdeaea; color: #9b1c1c; }
      `}</style>
    </KitchenSheet>
  );
}
