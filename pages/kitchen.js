import { acceptFailText } from "../utils/acceptMessages";
import { useEffect, useRef, useState } from "react";
import KitchenOrderingControl from "../components/KitchenOrderingControl";
import { useRouter } from "next/router";
import { db, auth } from "../utils/firebaseConfig";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  where,
  doc,
  updateDoc,
  setDoc,
  serverTimestamp,
  deleteField,
  getDocsFromServer,
  limit,
} from "firebase/firestore";
import { formatMoney } from "../components/Pricing";
import KitchenItem from "../components/KitchenItem";
import KitchenNewOrderPopup from "../components/KitchenNewOrderPopup";
import KitchenSheet from "../components/KitchenSheet";
import KitchenOrderCard from "../components/KitchenOrderCard";
import KitchenOrderDetail from "../components/KitchenOrderDetail";
import KitchenSettings from "../components/KitchenSettings";
import { kitchenApp, pokeAppPrinter } from "../utils/kitchenApp";
import { loadRing, startRing } from "../utils/kitchenSounds";
import { formatScheduleText, orderRef } from "../utils/orderText";
import { paymentLineFor } from "../utils/orderRules";
import { STAFF_EMAIL } from "../utils/kitchenAuth";
import KitchenHealth from "../components/KitchenHealth";
import KitchenPastOrders from "../components/KitchenPastOrders";
import KitchenSoldOut from "../components/KitchenSoldOut";
import { MIN_WAIT, MAX_WAIT, WAIT_STEP, readWaitTimes } from "../utils/waitTimes";
import { cleanAdjust } from "../utils/orderTiming";

const UNDO_MS = 8000; // how long "Undo" shows after Mark Completed
const LATER_AFTER_MS = 30 * 60000; // scheduled orders due further out than this go in "Later"

const toMs = (ts) => (ts?.toDate ? ts.toDate().getTime() : null);

// item text for staff (components/KitchenItem.js), also used by Past Orders
const describeItem = (item) => <KitchenItem item={item} />;

function formatScheduled(order) {
  if (order.orderTiming !== "later" || !order.schedule?.date) return null;
  // "Sat, Dec 5 at 7:00 PM" (12-hour, whatever the tablet's clock setting)
  return (
    formatScheduleText(order.schedule.date, order.schedule.time) ||
    `${order.schedule.date} ${order.schedule.time || ""}`.trim()
  );
}

export default function KitchenDashboard() {
  const router = useRouter();
  const [orders, setOrders] = useState([]);
  const [isStaff, setIsStaff] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [ordersError, setOrdersError] = useState(null);
  // When the order feed started running only from the device's own copy
  // (not live from the server); null while it's live. KitchenHealth alerts
  // if this lasts more than a few seconds.
  const [fromCacheSince, setFromCacheSince] = useState(null);

  // A clock for the "due in / late" timers and the Later section
  const [now, setNow] = useState(() => Date.now());
  // Set when this screen isn't on the real site (e.g. a Vercel test link
  // saved in the kitchen app before launch): the test copy uses test Stripe
  // keys, so card orders can't be accepted from it.
  const [offSite, setOffSite] = useState(null);
  useEffect(() => {
    const h = window.location.hostname;
    if (!["redstonepizza.net", "www.redstonepizza.net", "localhost", "127.0.0.1"].includes(h)) setOffSite(h);
  }, []);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  // Mark Completed waits UNDO_MS before saving, so a mis-tap can be undone.
  // id -> { name } while waiting; the timers live in completeTimersRef.
  const [completing, setCompleting] = useState({});
  const completeTimersRef = useRef({});
  const startComplete = (order) => {
    const id = order.id;
    setCompleting((c) => ({ ...c, [id]: { name: order.contact?.name || "this order" } }));
    completeTimersRef.current[id] = setTimeout(async () => {
      delete completeTimersRef.current[id];
      try {
        await updateDoc(doc(db, "orders", id), { completed: true });
      } catch (err) {
        console.error("Could not complete order", err);
      }
      setCompleting((c) => {
        const next = { ...c };
        delete next[id];
        return next;
      });
    }, UNDO_MS);
  };
  // Mark ready (the card turns burgundy) or back to not ready
  // "Not ready yet" on a carryout order holds off auto-ready until its time
  // is moved later (+5), so it doesn't flip straight back to Ready.
  const markReady = async (id, isReady) => {
    const o = orders.find((x) => x.id === id);
    const patch = isReady
      ? { readyAt: serverTimestamp(), autoReady: deleteField() }
      : {
          readyAt: deleteField(),
          autoReady: deleteField(),
          // only once its time has come; an early mis-tap still auto-readies on time
          ...(o && dueMs(o) <= Date.now() ? { autoReadyHeldMs: dueMs(o) } : {}),
        };
    try {
      await updateDoc(doc(db, "orders", id), patch);
    } catch (err) {
      console.error("Could not mark ready", err);
      alert("Couldn't save. Check the connection and try again.");
    }
  };
  const undoComplete = (id) => {
    clearTimeout(completeTimersRef.current[id]);
    delete completeTimersRef.current[id];
    setCompleting((c) => {
      const next = { ...c };
      delete next[id];
      return next;
    });
  };

  // Accept and +5 / -5 go through the server (pages/api/acceptOrder.js,
  // updateOrderTime.js): it sets the confirmed time, takes the money held
  // on a card order and emails the customer.
  const [adjusts, setAdjusts] = useState({}); // order id -> minutes added before Accept
  const [busy, setBusy] = useState({}); // order id -> true while a request runs
  // timeoutMs: give up waiting (the server may still finish the job)
  const staffPost = async (url, body, timeoutMs = 0) => {
    const idToken = await auth.currentUser?.getIdToken();
    let res;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken, ...body }),
        ...(timeoutMs && typeof AbortSignal.timeout === "function" ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
      });
    } catch (e) {
      throw new Error(e?.name === "TimeoutError" || e?.name === "AbortError" ? "timeout" : "network");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.reason || `HTTP ${res.status}`);
    return data;
  };
  const runFor = async (id, job, failText) => {
    if (busy[id]) return;
    setBusy((b) => ({ ...b, [id]: true }));
    try {
      await job();
    } catch (err) {
      console.error(failText, err);
      alert(`${failText}\n${err.message}`);
    } finally {
      setBusy((b) => {
        const next = { ...b };
        delete next[id];
        return next;
      });
    }
  };
  const loadPrinter = async () => {
    try {
      setPrinterInfo(await staffPost("/api/printer", { action: "status" }));
    } catch {}
  };
  useEffect(() => {
    if (!isStaff) return undefined;
    loadPrinter();
    const id = setInterval(loadPrinter, 60000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStaff]);
  const printOrder = async (order) => {
    if (!printerInfo?.printer?.everSeen) {
      setPrintingOrder(order); // no Star printer yet: the tablet's print screen
      return;
    }
    try {
      await staffPost("/api/printer", { action: "print", orderId: order.id });
      pokeAppPrinter();
      setToast(printerInfo.printer.online ? "Sent to the printer." : "Sent. It prints when the printer is back online.");
    } catch (err) {
      alert(`Couldn't send it to the printer.\n${err.message}`);
    }
  };

  const nudgeBeforeAccept = (id, step) =>
    setAdjusts((a) => ({ ...a, [id]: cleanAdjust((a[id] || 0) + step) }));
  // Accept problems show as a red note on the order (KitchenOrderCard),
  // not a popup: the server saves them on the order (acceptError), and
  // this keeps the ones it couldn't save (no connection) on this tablet.
  const [acceptErrs, setAcceptErrs] = useState({}); // id -> { reason, at }
  const acceptOrder = async (id) => {
    if (busy[id]) return;
    setBusy((b) => ({ ...b, [id]: true }));
    setAcceptErrs(({ [id]: _, ...rest }) => rest);
    try {
      await staffPost("/api/acceptOrder", { orderId: id, adjust: adjusts[id] || 0 }, 30000);
      pokeAppPrinter();
    } catch (err) {
      console.error("accept failed", err);
      setAcceptErrs((e) => ({ ...e, [id]: { reason: err.message, at: Date.now() } }));
    } finally {
      setBusy(({ [id]: _, ...rest }) => rest);
    }
  };
  // The newest accept problem for an order: { text, at } or null.
  const msOf = (t) => (t?.toMillis ? t.toMillis() : typeof t === "number" ? t : 0);
  const acceptProblem = (o) => {
    if (o.acceptedAt) return null;
    const mine = acceptErrs[o.id];
    const saved = o.acceptError ? { reason: o.acceptError.reason, at: msOf(o.acceptError.at) } : null;
    const e = mine && (!saved || mine.at >= saved.at) ? mine : saved;
    return e ? { text: acceptFailText(e.reason), at: e.at } : null;
  };
  const moveOrderTime = (id, step) =>
    runFor(id, () => staffPost("/api/updateOrderTime", { orderId: id, delta: step }), "Couldn't change the time. Check the connection and try again.");

  // Carryout / delivery wait times (settings/waitTimes): the kitchen can
  // raise them when busy, never below 20 / 45 minutes.
  const [waitTimes, setWaitTimes] = useState({ ...MIN_WAIT });
  const [waitError, setWaitError] = useState(null);

  // New-order sound + visual alert. Browsers block audio until a real user
  // gesture unlocks it, so staff click "Enable Order Alerts" once per page
  // load (it stays open on a tablet all shift) — see enableAlerts below.
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const alertsEnabledRef = useRef(false);
  const audioCtxRef = useRef(null);
  const knownIdsRef = useRef(null); // null until the first snapshot lands
  const [listenKey, setListenKey] = useState(0); // bumped to re-connect the live order feed
  const [newOrderIds, setNewOrderIds] = useState(() => new Set());
  const flashTimeoutsRef = useRef({});

  // Manual print fallback (no automatic kitchen printer hooked up yet —
  // see printingOrder effect below, which fires window.print() for just
  // this one order via the .print-receipt/@media print rules).
  const [printingOrder, setPrintingOrder] = useState(null);
  const [showPast, setShowPast] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  // Star printer (kitchen Settings > Printer, pages/api/printer.js).
  // Checked every minute for the "printer offline" strip; Print buttons send
  // the ticket to it, or use the tablet's own print screen if it was never set up.
  const [printerInfo, setPrinterInfo] = useState(null);
  const [toast, setToast] = useState(null);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);
  const [showMenu, setShowMenu] = useState(false); // ☰ menu

  // "Close for the Day" (☰ menu): a full-screen "Closed" page with no sounds
  // or connection alarms, so the tablet can be switched off for the night.
  // Remembered on the tablet, so after switching back on it still shows
  // "Closed" until someone taps the screen. The code only guards against a
  // mis-tap during the day; it isn't security (staff login is).
  const CLOSE_CODE = "4505";
  const CLOSED_KEY = "rs_kitchen_closed";
  const [closedForDay, setClosedForDay] = useState(false);
  const [closeAsk, setCloseAsk] = useState(null); // null, or { code, wrong }
  useEffect(() => {
    try {
      if (localStorage.getItem(CLOSED_KEY)) setClosedForDay(true);
    } catch {}
  }, []);
  const closeForDay = () => {
    try {
      localStorage.setItem(CLOSED_KEY, String(Date.now()));
    } catch {}
    setCloseAsk(null);
    setClosedForDay(true);
  };
  const openForDay = () => {
    try {
      localStorage.removeItem(CLOSED_KEY);
    } catch {}
    setClosedForDay(false);
    enableAlerts(); // the tap counts as turning the order sound on
  };
  const [showWait, setShowWait] = useState(false); // wait-times pop-up

  useEffect(() => {
    alertsEnabledRef.current = alertsEnabled;
  }, [alertsEnabled]);

  const enableAlerts = () => {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      audioCtxRef.current.resume();
      loadRing(audioCtxRef.current); // load the sound now so it starts instantly
      setAlertsEnabled(true);
    } catch (err) {
      console.error("Could not enable order alerts:", err);
    }
  };

  // In the kitchen app the sound is allowed without a tap: turn it on by itself.
  useEffect(() => {
    if (kitchenApp()) enableAlerts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!printingOrder) return;
    const timer = setTimeout(() => window.print(), 50);
    const onAfterPrint = () => setPrintingOrder(null);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, [printingOrder]);

  // Anonymous customers are also "signed in" (see firebaseConfig.js), so
  // staff access requires the specific staff account, not just any user.
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      const staff = !!user && user.email === STAFF_EMAIL;
      setIsStaff(staff);
      setAuthChecked(true);
      if (!staff) router.replace("/kitchen-login");
    });
    return () => unsubscribe();
  }, [router]);

  useEffect(() => {
    if (!isStaff) return;

    const q = query(
      collection(db, "orders"),
      where("completed", "==", false),
      orderBy("createdAt", "desc")
    );

    const unsubscribe = onSnapshot(
      q,
      { includeMetadataChanges: true }, // also tells us when the server connection drops
      (snapshot) => {
        const cached = snapshot.metadata.fromCache;
        setFromCacheSince((prev) => (cached ? prev || Date.now() : null));
        // "estimate": a time the server will fill in (like readyAt) shows
        // straight away, so Mark ready turns the card burgundy at once
        const liveOrders = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data({ serverTimestamps: "estimate" }),
        }));
        setOrders(liveOrders);
        setOrdersError(null);

        const currentIds = new Set(liveOrders.map((o) => o.id));
        // Skip the very first snapshot — every already-open order would
        // otherwise read as "new" the moment the dashboard loads.
        if (knownIdsRef.current) {
          const arrivedIds = liveOrders
            .map((o) => o.id)
            .filter((id) => !knownIdsRef.current.has(id));
          if (arrivedIds.length > 0) {
            setNewOrderIds((prev) => new Set([...prev, ...arrivedIds]));
            arrivedIds.forEach((id) => {
              clearTimeout(flashTimeoutsRef.current[id]);
              flashTimeoutsRef.current[id] = setTimeout(() => {
                setNewOrderIds((prev) => {
                  const next = new Set(prev);
                  next.delete(id);
                  return next;
                });
              }, 10000);
            });
          }
        }
        knownIdsRef.current = currentIds;
      },
      (err) => {
        console.error("Kitchen orders listener failed:", err);
        setOrdersError(err.message || "Failed to load orders.");
      }
    );

    return () => unsubscribe();
  }, [isStaff, listenKey]);

  // Watchdog: after a tablet sits idle for a long time, the live order feed
  // can go quiet without any error (an order then only appears when
  // something else opens a new connection). So: re-connect whenever the
  // screen comes back or the wifi returns, and every 30 seconds ask the
  // server directly for open orders; if it has one this screen doesn't,
  // re-connect at once (the new order then alerts as usual).
  useEffect(() => {
    if (!isStaff) return undefined;
    const relisten = () => setListenKey((k) => k + 1);
    const onVisible = () => {
      if (document.visibilityState === "visible") relisten();
    };
    const check = async () => {
      try {
        const snap = await getDocsFromServer(
          query(collection(db, "orders"), where("completed", "==", false), orderBy("createdAt", "desc"), limit(30))
        );
        const known = knownIdsRef.current;
        if (known && snap.docs.some((d) => !known.has(d.id))) {
          console.warn("Kitchen: an order was missing from the live feed, reconnecting");
          relisten();
        }
      } catch {
        // offline: the "offline" banner already shows; try again next time
      }
    };
    const timer = setInterval(check, 30000);
    window.addEventListener("online", relisten);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", relisten);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isStaff]);

  useEffect(() => {
    if (!isStaff) return undefined;
    return onSnapshot(
      doc(db, "settings", "waitTimes"),
      (snap) => setWaitTimes(readWaitTimes(snap.exists() ? snap.data() : null)),
      // Usually "permission denied" until the Firestore rules with
      // settings/waitTimes are published (see TODO.md). Shown in the wait
      // bar instead of console.error (which Next.js shows as a red overlay).
      (err) =>
        setWaitError(
          err?.code === "permission-denied"
            ? "Wait times can't be saved yet: publish the updated Firestore rules (see TODO.md)."
            : "Couldn't load the wait times. Check the connection."
        )
    );
  }, [isStaff]);

  // − / + only change a draft; Confirm, then "Yes, Change It", saves it.
  const [waitDraft, setWaitDraft] = useState(null); // null = no unsaved change
  const [waitSaving, setWaitSaving] = useState(false);
  const [waitSaved, setWaitSaved] = useState(null); // success note text
  const shownWait = waitDraft || waitTimes;
  const waitDirty =
    !!waitDraft && (waitDraft.carryout !== waitTimes.carryout || waitDraft.delivery !== waitTimes.delivery);

  const changeWait = (key, delta) => {
    const base = waitDraft || waitTimes;
    const next = { ...base, [key]: Math.min(MAX_WAIT, Math.max(MIN_WAIT[key], base[key] + delta)) };
    setWaitDraft(next);
    setWaitSaved(null);
    setWaitError(null);
  };

  const saveWait = async () => {
    if (!waitDirty) return;
    setWaitSaving(true);
    setWaitError(null);
    try {
      await setDoc(doc(db, "settings", "waitTimes"), {
        carryoutMinutes: waitDraft.carryout,
        deliveryMinutes: waitDraft.delivery,
        updatedAt: serverTimestamp(),
      });
      setWaitTimes(waitDraft);
      setWaitSaved(
        `Changed. Customers now see ${waitDraft.carryout} min for carryout and ${waitDraft.delivery} min for delivery.`
      );
      setWaitDraft(null);
    } catch (err) {
      console.warn("Could not save wait times", err?.code);
      setWaitError(
        err?.code === "permission-denied"
          ? "Couldn't save: publish the updated Firestore rules (see TODO.md)."
          : "Couldn't save. Check the connection and try again."
      );
    }
    setWaitSaving(false);
  };

  // the success note fades after a while
  useEffect(() => {
    if (!waitSaved) return undefined;
    const t = setTimeout(() => setWaitSaved(null), 15000);
    return () => clearTimeout(t);
  }, [waitSaved]);

  // The tone plays non-stop while any order is waiting to be accepted.
  // An order stops ringing while it's being accepted (on this tablet or
  // any other), and for 2 minutes after a failed accept, which shows a
  // red note on the order instead. Then it rings again so it's not missed.
  const quietNow = (o) =>
    !!busy[o.id] ||
    (o.acceptingAt && now - msOf(o.acceptingAt) < 60000) ||
    (acceptProblem(o) && now - acceptProblem(o).at < 120000);
  const unacceptedCount = orders.filter((o) => !o.acceptedAt && !completing[o.id] && !quietNow(o)).length;
  const ringing = unacceptedCount > 0 && alertsEnabled && !closedForDay;
  useEffect(() => {
    if (!ringing) return undefined;
    return startRing(audioCtxRef.current);
  }, [ringing]);

  // Green "New order" screen: shows while there's a new order nobody has
  // looked at yet. Tap it: the oldest new order opens full screen (to
  // accept). X: back to the board. Either way the orders waiting at that
  // moment count as seen; the next new order brings it back.
  const [viewedIds, setViewedIds] = useState(() => new Set());
  const waitingOrders = orders
    .filter((o) => !o.acceptedAt && !completing[o.id])
    .sort((a, b) => (toMs(a.createdAt) || 0) - (toMs(b.createdAt) || 0));
  const unseen = waitingOrders.filter((o) => !viewedIds.has(o.id));
  const markSeen = () => setViewedIds((v) => new Set([...v, ...waitingOrders.map((o) => o.id)]));
  const openFromAlert = () => {
    const first = unseen[0] || waitingOrders[0];
    markSeen();
    if (first) setDetailId(first.id);
  };

  // Full-screen view of one order (tap a card, or from the green screen)
  const [detailId, setDetailId] = useState(null);

  // Due time = the order's pickup / delivery time.
  const dueMs = (o) => toMs(o.pickupTime) ?? (toMs(o.createdAt) || 0) + 20 * 60000;
  const visible = orders.filter((o) => !completing[o.id]);
  const isLater = (o) => o.orderTiming === "later" && dueMs(o) - now > LATER_AFTER_MS;
  const byDue = (a, b) => dueMs(a) - dueMs(b);

  // Carryout orders mark themselves ready when their timer runs out (like
  // DoorDash / Uber); the card shows "Auto ready" and "Not ready yet" undoes
  // it. Delivery stays manual: ready means it's going out with a driver.
  const autoTriedRef = useRef(new Set());
  useEffect(() => {
    for (const o of orders) {
      if (!o.acceptedAt || o.readyAt || o.completed || o.cancelled) continue;
      if (o.serviceMethod === "Delivery") continue;
      const due = dueMs(o);
      if (!due || due > now || due <= (o.autoReadyHeldMs || 0)) continue;
      const key = `${o.id}:${due}`;
      if (autoTriedRef.current.has(key)) continue;
      autoTriedRef.current.add(key);
      updateDoc(doc(db, "orders", o.id), { readyAt: serverTimestamp(), autoReady: true }).catch((err) => {
        console.error("Could not auto-mark ready", err);
        autoTriedRef.current.delete(key); // try again on the next tick
      });
    }
  }, [now, orders]);

  // Board filters (tabs at the top)
  const [filter, setFilter] = useState("all");
  const newList = visible.filter((o) => !o.acceptedAt).sort((a, b) => (toMs(a.createdAt) || 0) - (toMs(b.createdAt) || 0));
  const progressList = visible.filter((o) => o.acceptedAt && !o.readyAt && !isLater(o)).sort(byDue);
  const readyList = visible
    .filter((o) => o.acceptedAt && o.readyAt)
    .sort((a, b) => (toMs(a.readyAt) || 0) - (toMs(b.readyAt) || 0));
  const scheduledList = visible.filter((o) => o.orderTiming === "later").sort(byDue);
  const laterAccepted = visible.filter((o) => o.acceptedAt && !o.readyAt && isLater(o)).sort(byDue);
  const TABS = [
    ["all", "All", visible.length],
    ["new", "New", newList.length],
    ["progress", "In progress", progressList.length],
    ["ready", "Ready", readyList.length],
    ["scheduled", "Scheduled", scheduledList.length],
  ];
  const shown =
    filter === "new"
      ? newList
      : filter === "progress"
      ? progressList
      : filter === "ready"
      ? readyList
      : filter === "scheduled"
      ? scheduledList
      : [...newList, ...progressList, ...readyList, ...laterAccepted];

  const renderCard = (order) => (
    <KitchenOrderCard
      key={order.id}
      order={order}
      now={now}
      dueMs={dueMs(order)}
      isLater={isLater(order)}
      scheduledLabel={formatScheduled(order)}
      waitTimes={waitTimes}
      adjust={adjusts[order.id] || 0}
      busy={!!busy[order.id]}
      flash={newOrderIds.has(order.id)}
      onOpen={setDetailId}
      onNudge={nudgeBeforeAccept}
      onMove={moveOrderTime}
      onAccept={acceptOrder}
      acceptProblem={acceptProblem(order)?.text}
      onComplete={startComplete}
      onReady={markReady}
      onPrint={printOrder}
    />
  );

  if (!authChecked || !isStaff) {
    return (
      <div className="kitchen kitchen--glass">
        <p style={{ padding: 24 }}>Checking staff login…</p>
      </div>
    );
  }

  if (closedForDay) {
    return (
      <div className="kitchen kitchen--glass">
        <button type="button" className="kc-closed" onClick={openForDay}>
          <span className="kc-closed__title">Closed for the day</span>
          <span className="kc-closed__sub">You can turn the tablet off now.</span>
          <span className="kc-closed__tap">Tap anywhere to open the kitchen screen</span>
        </button>
        <style jsx>{`
          .kc-closed {
            position: fixed;
            inset: 0;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 18px;
            border: 0;
            background: #111;
            color: #fff;
            font-family: var(--font-plain);
            text-align: center;
            cursor: pointer;
            padding: 24px;
          }
          .kc-closed__title { font-size: 44px; font-weight: 800; }
          .kc-closed__sub { font-size: 22px; color: #bbb; }
          .kc-closed__tap {
            margin-top: 24px;
            padding: 16px 28px;
            border-radius: 999px;
            background: #fff;
            color: #111;
            font-size: 22px;
            font-weight: 700;
          }
        `}</style>
      </div>
    );
  }

  return (
    <div className="kitchen kitchen--glass">
      {offSite && (
        <div className="kitchen-offsite" role="alert">
          <strong>Wrong address: this screen is on a test link ({offSite}).</strong>
          {"\n"}Card orders can&apos;t be accepted here. Open the menu, Settings, Kitchen address, tap Change and enter
          https://redstonepizza.net/kitchen
        </div>
      )}
      <header className="kitchen-header">
        <div className="kitchen-header__inner">
          <button type="button" className="kh-menu" aria-label="Menu" onClick={() => setShowMenu(true)}>
            <span aria-hidden="true">☰</span>
            <span className={`kh-menu__dot${alertsEnabled ? " is-on" : ""}`} />
          </button>
          <nav className="kh-tabs" aria-label="Filter orders">
            {TABS.map(([key, label, n]) => (
              <button
                key={key}
                type="button"
                className={`kh-tab${filter === key ? " is-on" : ""}`}
                onClick={() => setFilter(key)}
              >
                {label}
                <span className="kh-tab__n">{n}</span>
              </button>
            ))}
          </nav>
          <div className="kh-controls">
            <KitchenOrderingControl />
            <KitchenSoldOut />
            <button type="button" className="kh-btn" onClick={() => setShowWait(true)}>
              Wait {waitTimes.carryout} / {waitTimes.delivery}m
            </button>
          </div>
        </div>
      </header>

      {/* ☰ menu: things not needed often */}
      {showMenu && (
        <div className="kh-drawer-bg" onClick={() => setShowMenu(false)}>
          <nav className="kh-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="kh-drawer__title">Kitchen</div>
            <button type="button" onClick={() => { setShowMenu(false); setShowPast(true); }}>
              Order History
            </button>
            <button type="button" onClick={() => { setShowMenu(false); setShowSettings(true); }}>
              Settings
            </button>
            <button type="button" onClick={() => { setShowMenu(false); router.push("/stats"); }}>
              Stats
            </button>
            <button type="button" onClick={() => { setShowMenu(false); setCloseAsk({ code: "", wrong: false }); }}>
              Close for the Day
            </button>
            <button type="button" className="kh-drawer__close" onClick={() => setShowMenu(false)}>
              Close
            </button>
          </nav>
        </div>
      )}

      {/* Close for the Day: asks for the code first */}
      {closeAsk && (
        <div className="kh-drawer-bg kc-ask-bg" onClick={() => setCloseAsk(null)}>
          <form
            className="kc-ask"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (closeAsk.code === CLOSE_CODE) closeForDay();
              else setCloseAsk({ code: "", wrong: true });
            }}
          >
            <div className="kc-ask__title">Close for the Day?</div>
            <p className="kc-ask__text">
              The screen goes to "Closed" with no sounds, so the tablet can be turned off. Enter the code to close.
            </p>
            <input
              className="kc-ask__input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              placeholder="Code"
              value={closeAsk.code}
              onChange={(e) => setCloseAsk({ code: e.target.value.replace(/\D/g, "").slice(0, 8), wrong: false })}
            />
            {closeAsk.wrong && <div className="kc-ask__wrong">Wrong code. Try again.</div>}
            <div className="kc-ask__btns">
              <button type="button" className="kc-ask__cancel" onClick={() => setCloseAsk(null)}>
                Cancel
              </button>
              <button type="submit" className="kc-ask__ok" disabled={!closeAsk.code}>
                Close for the Day
              </button>
            </div>
          </form>
        </div>
      )}

      <main className="kitchen-body">
        {/* Wait times customers see; can only go up from 20 / 45 min */}
        {showWait && (
        <KitchenSheet
          title="Wait Times Customers See"
          onClose={() => {
            setShowWait(false);
            setWaitDraft(null); // closing without Save keeps the old times
          }}
        >
        <div className="wait-panel">
          {[
            ["carryout", "Carryout"],
            ["delivery", "Delivery"],
          ].map(([key, label]) => (
            <div key={key} className="wait-ctl">
              <span className="wait-ctl__label">{label}</span>
              <button
                type="button"
                onClick={() => changeWait(key, -WAIT_STEP)}
                disabled={shownWait[key] <= MIN_WAIT[key]}
                aria-label={`Shorter ${label} time`}
              >
                −
              </button>
              <span className={`wait-ctl__value${waitDraft && waitDraft[key] !== waitTimes[key] ? " is-changed" : ""}`}>
                {shownWait[key]} min
              </span>
              <button type="button" onClick={() => changeWait(key, WAIT_STEP)} aria-label={`Longer ${label} time`}>
                +
              </button>
            </div>
          ))}
          <div className="wait-panel__actions">
            {/* one tap to save; this pop-up is already a deliberate step */}
            {waitDirty && (
              <>
                <button type="button" className="wait-cancel" onClick={() => setWaitDraft(null)} disabled={waitSaving}>
                  Undo
                </button>
                <button type="button" className="wait-confirm" onClick={saveWait} disabled={waitSaving}>
                  {waitSaving ? "Saving..." : "Save"}
                </button>
              </>
            )}
          </div>
          {(waitSaved || waitError || waitDirty) && (
            <div className="wait-panel__msg">
              {waitError ? (
                <span className="wait-panel__error">{waitError}</span>
              ) : waitSaved ? (
                <span className="wait-panel__ok">✓ {waitSaved}</span>
              ) : (
                <span className="wait-panel__pending">Not saved yet. Tap Save and customers see the new time right away.</span>
              )}
            </div>
          )}
        </div>
        </KitchenSheet>
        )}
        <KitchenNewOrderPopup
          count={unseen.length ? waitingOrders.length : 0}
          onOpen={openFromAlert}
          onClose={markSeen}
          soundOff={!alertsEnabled}
          onEnableSound={enableAlerts}
        />
        {printerInfo?.failed > 0 && (
          <div className="printer-strip printer-strip--bad" role="alert">
            <span>
              🖨️ {printerInfo.failed} ticket{printerInfo.failed === 1 ? "" : "s"} didn't print. Check the printer (is
              another app like DoorDash connected to it?), then tap Retry.
            </span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await staffPost("/api/printer", { action: "retryFailed" });
                  pokeAppPrinter();
                  setToast("Printing them again.");
                  loadPrinter();
                } catch (err) {
                  alert(`Couldn't retry.\n${err.message}`);
                }
              }}
            >
              Retry
            </button>
          </div>
        )}
        {printerInfo?.printer?.everSeen && (!printerInfo.printer.online || printerInfo.printer.problem) && (
          <div className="printer-strip" role="alert">
            <span>
              🖨️{" "}
              {printerInfo.printer.online
                ? `Printer needs attention: ${printerInfo.printer.problem}`
                : "Printer is offline. Check it's on, has paper, and its cable is plugged in."}
            </span>
            <button type="button" onClick={() => setShowSettings(true)}>
              Printer Settings
            </button>
          </div>
        )}
        <KitchenSettings
          open={showSettings}
          onClose={() => {
            setShowSettings(false);
            loadPrinter();
          }}
          alertsEnabled={alertsEnabled}
          onEnableSound={enableAlerts}
          audioCtxRef={audioCtxRef}
          onPrinterChange={setPrinterInfo}
        />
        <KitchenHealth
          ordersError={ordersError}
          fromCacheSince={fromCacheSince}
          alertsEnabled={alertsEnabled}
          audioCtxRef={audioCtxRef}
          onEnableAlerts={enableAlerts}
        />
        {!ordersError && shown.length === 0 && (
          <p className="kitchen-empty">
            {filter === "all" ? "No orders right now." : `No ${TABS.find((t) => t[0] === filter)[1].toLowerCase()} orders.`}
          </p>
        )}

        <div className="kitchen-board">{shown.map((order) => renderCard(order))}</div>

        {(() => {
          const o = detailId ? visible.find((x) => x.id === detailId) : null;
          if (!o) return null; // closes by itself once the order is completed or cancelled
          return (
            <KitchenOrderDetail
              order={o}
              now={now}
              dueMs={dueMs(o)}
              isLater={isLater(o)}
              scheduledLabel={formatScheduled(o)}
              waitTimes={waitTimes}
              adjust={adjusts[o.id] || 0}
              busy={!!busy[o.id]}
              onClose={() => setDetailId(null)}
              onNudge={nudgeBeforeAccept}
              onMove={moveOrderTime}
              onAccept={acceptOrder}
              acceptProblem={acceptProblem(o)?.text}
              onComplete={startComplete}
              onReady={markReady}
              onPrint={printOrder}
            />
          );
        })()}
      </main>

      <KitchenPastOrders
        open={showPast}
        onClose={() => setShowPast(false)}
        describeItem={describeItem}
        onPrint={printOrder}
      />

      {toast && (
        <div className="undo-stack">
          <div className="undo-bar">
            <span>{toast}</span>
          </div>
        </div>
      )}

      {/* "Undo" for Mark Completed (it only saves after UNDO_MS) */}
      {Object.keys(completing).length > 0 && (
        <div className="undo-stack">
          {Object.entries(completing).map(([id, c]) => (
            <div key={id} className="undo-bar">
              <span>Order for {c.name} done.</span>
              <button type="button" onClick={() => undoComplete(id)}>
                Undo
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Hidden on screen; shown (and isolated) only inside @media print
          below, for the one order the staff clicked "Print Receipt" on —
          see printingOrder's effect, which triggers window.print(). This is
          the manual fallback until a real networked kitchen printer is set
          up; see the project notes for the recommended hardware. */}
      {printingOrder && (
        <div className="print-receipt">
          <h2>Red Stone Pizza</h2>
          <p>576 Concession Street, 905-385-9888</p>
          <hr />
          <p>
            Order #{orderRef(printingOrder.id)}
            <br />
            Placed:{" "}
            {printingOrder.createdAt?.toDate
              ? printingOrder.createdAt.toDate().toLocaleString("en-US", {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                  timeZone: "America/Toronto",
                })
              : "N/A"}
            <br />
            Service: {printingOrder.serviceMethod || "N/A"}
            {formatScheduled(printingOrder) ? (
              <>
                <br />
                Scheduled: {formatScheduled(printingOrder)}
              </>
            ) : null}
          </p>
          <hr />
          <p>
            {printingOrder.contact?.name || "N/A"}
            <br />
            {printingOrder.contact?.phone || "N/A"}
          </p>
          <hr />
          <ul>
            {(printingOrder.items || []).map((it, i) => (
              <li key={i}>
                {it.qty || 1}× {describeItem(it)}
              </li>
            ))}
          </ul>
          {printingOrder.orderNote && (
            <>
              <hr />
              <p>ORDER NOTE: {printingOrder.orderNote}</p>
            </>
          )}
          <hr />
          <p className="print-receipt__total">
            Total: {printingOrder.totalCents != null ? formatMoney(printingOrder.totalCents) : "N/A"}
          </p>
          <p className="print-receipt__total">{paymentLineFor(printingOrder, formatMoney).toUpperCase()}</p>
        </div>
      )}

      {/* global: the order cards are drawn by renderCard(), outside this
          JSX, so scoped styles wouldn't reach them. All names are kitchen-only. */}
      <style jsx global>{`
        .kitchen-offsite {
          background: #c62828;
          color: #fff;
          font-family: var(--font-plain, system-ui, sans-serif);
          font-size: 20px;
          line-height: 1.35;
          padding: 14px 18px;
          white-space: pre-line;
          text-align: center;
        }
        /* ---- wait times ---- */
        .wait-panel {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px 18px;
          margin: 0 0 12px;
          padding: 10px 14px;
          border-radius: 8px;
          background: #fff;
          border: 1px solid #ddd;
          font-family: var(--font-plain);
        }
        .wait-panel__title { font-weight: 700; font-size: 16px; }
        .wait-ctl { display: flex; align-items: center; gap: 8px; }
        .wait-ctl__label { font-weight: 600; font-size: 16px; }
        .wait-ctl button {
          width: 40px; height: 40px; border-radius: 50%; border: 0;
          background: #111; color: #fff; font-size: 22px; line-height: 1; cursor: pointer;
        }
        .wait-ctl button:disabled { background: #ccc; cursor: not-allowed; }
        .wait-ctl__value { min-width: 64px; text-align: center; font-weight: 800; font-size: 18px; }
        .wait-panel__error { color: #c62828; font-weight: 700; }
        .wait-ctl__value.is-changed { color: #e31837; }
        .wait-panel__actions { display: flex; align-items: center; gap: 8px; margin-left: auto; }
        .wait-confirm, .wait-cancel {
          padding: 9px 18px; border-radius: 8px; font: inherit; font-size: 16px; font-weight: 800; cursor: pointer;
        }
        .wait-confirm { border: 0; background: #1b7a3a; color: #fff; }
        .wait-cancel { border: 1px solid #999; background: #fff; color: #222; }
        .wait-confirm:disabled, .wait-cancel:disabled { opacity: 0.6; cursor: default; }
        .wait-ask {
          display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
          padding: 8px 10px; border-radius: 8px; background: #fff4d6; border: 1px solid #e0b400;
          font-size: 15px; font-weight: 700;
        }
        .wait-panel__msg { flex-basis: 100%; font-size: 15px; }
        .wait-panel__ok { color: #1b7a3a; font-weight: 700; }
        .wait-panel__pending { color: #8a5a00; font-weight: 600; }

        /* ---- undo ---- */
        .printer-strip {
          display: flex;
          align-items: center;
          gap: 10px;
          margin: 0 0 6px;
          padding: 8px 12px;
          border-radius: 18px;
          background: rgba(255, 226, 140, 0.9);
          color: #4a3200;
          font-size: 16px;
          font-weight: 700;
        }
        .printer-strip span { flex: 1; }
        .printer-strip--bad { background: rgba(211, 47, 47, 0.92); color: #fff; }
        .printer-strip button {
          padding: 6px 14px;
          border: 0;
          border-radius: 999px;
          background: #111;
          color: #fff;
          font: inherit;
          font-size: 15px;
          cursor: pointer;
        }
        .undo-stack {
          position: fixed;
          left: 50%;
          bottom: 18px;
          transform: translateX(-50%);
          z-index: 50;
          display: flex;
          flex-direction: column;
          gap: 8px;
          width: min(560px, calc(100% - 24px));
        }
        .undo-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 12px 14px;
          border-radius: 10px;
          background: #222;
          color: #fff;
          font-family: var(--font-plain);
          font-size: 17px;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
        }
        .undo-bar button {
          padding: 8px 18px;
          border: 0;
          border-radius: 6px;
          background: #ffd54f;
          color: #222;
          font-weight: 800;
          font-size: 17px;
          cursor: pointer;
        }

        .kitchen {
          min-height: 100vh;
          background: #f1f2f4;
          /* Kitchen screens stay in the device's plain, very legible font
             (not the brand font): every font name points at it in here. */
          --font-body: var(--font-plain);
          --font-face: var(--font-plain);
          --font-text: var(--font-plain);
          --font-display-text: var(--font-plain);
          --font-heading: var(--font-plain);
          --font-display: var(--font-plain);
          font-family: var(--font-plain);
        }
        /* the screen is one column: top bar, any warnings, then the cards fill the rest */
        .kitchen {
          background: #0e0e10;
          height: 100vh;
          height: 100dvh;
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }
        .kitchen-body { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
        .kitchen-header {
          position: sticky;
          top: 0;
          z-index: 50;
          background: #0e0e10;
          color: #fff;
        }
        /* one line always: when a control's text grows (e.g. "Sold Out (2)"),
           the tabs give up a little width and scroll sideways instead of the
           controls dropping onto a second line */
        .kitchen-header__inner {
          padding: 12px 16px 10px;
          display: flex;
          align-items: center;
          flex-wrap: nowrap;
          gap: 10px;
        }
        .kh-menu {
          position: relative;
          width: 60px;
          height: 60px;
          flex: 0 0 auto;
          border: 0;
          border-radius: 50%;
          background: #3a3a3d;
          color: #fff;
          font-size: 26px;
          line-height: 1;
          cursor: pointer;
        }
        .kh-menu__dot {
          position: absolute;
          right: 2px;
          bottom: 2px;
          width: 18px;
          height: 18px;
          border: 3px solid #0e0e10;
          border-radius: 50%;
          background: #d32f2f;
        }
        .kh-menu__dot.is-on { background: #2ecc71; }
        .kh-tabs {
          display: flex;
          gap: 4px;
          padding: 5px;
          border-radius: 999px;
          background: #232326;
          overflow-x: auto;
          flex: 0 1 auto;
          min-width: 0;
          scrollbar-width: none;
        }
        .kh-tabs::-webkit-scrollbar { display: none; }
        .kh-tab {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 10px 16px;
          border: 0;
          border-radius: 999px;
          background: transparent;
          color: #e8e8e8;
          font: inherit;
          font-size: 17px;
          font-weight: 700;
          white-space: nowrap;
          cursor: pointer;
        }
        .kh-tab.is-on { background: #fff; color: #111; }
        .kh-tab__n {
          min-width: 26px;
          height: 26px;
          padding: 0 6px;
          border-radius: 999px;
          background: #4a4a4e;
          color: #fff;
          font-size: 15px;
          line-height: 26px;
          text-align: center;
        }
        .kh-tab.is-on .kh-tab__n { background: #111; }
        .kh-controls { display: flex; flex-wrap: nowrap; flex: 0 0 auto; gap: 8px; margin-left: auto; }
        :global(.kh-btn) {
          min-height: 46px;
          padding: 8px 14px;
          border: 0;
          border-radius: 999px;
          background: #232326;
          color: #fff;
          font-family: var(--font-plain);
          font-size: 16px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        :global(.kh-btn--ok) { background: #0b7a3b; }
        :global(.kh-btn--alert) { background: #c62828; }
        :global(.kh-btn--warn) { background: #a86b00; }
            .kc-ask-bg { display: flex; align-items: center; justify-content: center; }
        .kc-ask {
          width: min(440px, calc(100vw - 32px));
          background: #fff;
          border-radius: 18px;
          padding: 22px;
          font-family: var(--font-plain);
          color: #111;
          box-shadow: 0 20px 50px rgba(0, 0, 0, 0.3);
        }
        .kc-ask__title { font-size: 24px; font-weight: 800; }
        .kc-ask__text { font-size: 17px; color: #444; margin: 8px 0 14px; }
        .kc-ask__input {
          width: 100%;
          padding: 14px 16px;
          font-size: 26px;
          letter-spacing: 0.3em;
          text-align: center;
          border: 2px solid #ccc;
          border-radius: 12px;
        }
        .kc-ask__wrong { color: #c62828; font-weight: 700; margin-top: 8px; font-size: 17px; }
        .kc-ask__btns { display: flex; gap: 10px; margin-top: 16px; }
        .kc-ask__btns button {
          flex: 1;
          padding: 14px;
          border-radius: 999px;
          font: inherit;
          font-size: 18px;
          font-weight: 700;
          cursor: pointer;
        }
        .kc-ask__cancel { background: #fff; border: 2px solid #ccc; color: #111; }
        .kc-ask__ok { background: #111; border: 2px solid #111; color: #fff; }
        .kc-ask__ok:disabled { opacity: 0.4; cursor: default; }
        .kh-drawer-bg {
          position: fixed;
          inset: 0;
          z-index: 950;
          background: rgba(0, 0, 0, 0.5);
        }
        .kh-drawer {
          position: absolute;
          top: 0;
          left: 0;
          bottom: 0;
          width: min(320px, 85vw);
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 18px 16px;
          background: #fff;
          box-shadow: 4px 0 24px rgba(0, 0, 0, 0.3);
        }
        .kh-drawer__title { font-size: 22px; font-weight: 800; margin-bottom: 6px; }
        .kh-drawer button {
          padding: 16px;
          border: 0;
          border-radius: 14px;
          background: #f0f0f2;
          color: #111;
          font: inherit;
          font-size: 20px;
          font-weight: 700;
          text-align: left;
          cursor: pointer;
        }
        .kh-drawer .kh-drawer__close { margin-top: auto; background: #111; color: #fff; text-align: center; }
        .kitchen-body { padding: 4px 16px 16px; }
        .kitchen-body > :global(*) { flex: 0 0 auto; }
        .kitchen-empty {
          margin: 80px 0;
          color: #8a8a8f;
          font-size: 22px;
          font-weight: 600;
          text-align: center;
        }
        .kitchen-error {
          margin: 0 0 12px;
          padding: 12px 14px;
          border-radius: 12px;
          background: #3a1416;
          color: #ffb4b4;
          font-size: 15px;
          font-weight: 600;
        }
        /* the cards sit side by side and scroll sideways, each one fills the height */
        .kitchen-board {
          display: flex;
          align-items: stretch;
          gap: 14px;
          flex: 1 1 auto !important;
          min-height: 0;
          overflow-x: auto;
          overflow-y: hidden;
          padding-bottom: 6px;
          scroll-snap-type: x proximity;
          -webkit-overflow-scrolling: touch;
        }
        .print-receipt {
          display: none;
        }
        @media print {
          body * {
            visibility: hidden;
          }
          .print-receipt,
          .print-receipt * {
            visibility: visible;
          }
          .print-receipt {
            display: block;
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            padding: 12px;
            font-family: "Courier New", monospace;
            font-size: 13px;
          }
          .print-receipt h2 {
            text-align: center;
            margin: 0 0 4px;
          }
          .print-receipt__total {
            font-weight: 800;
            font-size: 15px;
          }
        }
      `}</style>
    </div>
  );
}
