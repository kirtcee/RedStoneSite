// pages/kitchen-login.js
//
// The kitchen's shared staff password. In the Red Stone Kitchen app the
// password can be remembered on the tablet (utils/kitchenApp.js), and then
// this page signs in by itself.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { onAuthStateChanged, signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../utils/firebaseConfig";
import { STAFF_EMAIL } from "../utils/kitchenAuth";
import { kitchenApp, appSavedLogin, appSaveLogin, appForgetLogin } from "../utils/kitchenApp";

const WRONG = ["auth/wrong-password", "auth/invalid-credential", "auth/invalid-login-credentials", "auth/user-not-found"];

export default function KitchenLogin() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [inApp, setInApp] = useState(false);
  const [remember, setRemember] = useState(true);
  const [autoTrying, setAutoTrying] = useState(false);
  const tried = useRef(false);

  // already signed in: straight to the kitchen
  useEffect(
    () =>
      onAuthStateChanged(auth, (user) => {
        if (user && user.email === STAFF_EMAIL) router.replace("/kitchen");
      }),
    [router]
  );

  const signIn = async (pw, { saved = false } = {}) => {
    setSubmitting(true);
    setError(null);
    try {
      await signInWithEmailAndPassword(auth, STAFF_EMAIL, pw);
      if (kitchenApp()) {
        if (remember || saved) appSaveLogin(pw);
        else appForgetLogin();
      }
      router.replace("/kitchen");
    } catch (e) {
      const wrong = WRONG.includes(e?.code);
      if (saved && wrong) appForgetLogin(); // the password was changed: type the new one
      setError(
        wrong
          ? saved
            ? "The saved password didn't work. Type the new one."
            : "Incorrect password."
          : "Couldn't sign in. Check the wifi and try again."
      );
      setSubmitting(false);
      setAutoTrying(false);
    }
  };

  // in the app with a saved password: sign in without typing
  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    if (!kitchenApp()) return;
    setInApp(true);
    const saved = appSavedLogin();
    if (saved) {
      setAutoTrying(true);
      signIn(saved, { saved: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!password || submitting) return;
    signIn(password);
  };

  return (
    <div className="kitchen-login">
      <form className="kitchen-login__card" onSubmit={handleSubmit}>
        <div className="kitchen-login__header">Kitchen Staff Login</div>
        <div className="kitchen-login__body">
          {autoTrying ? (
            <div className="kitchen-login__auto">Signing in with the saved password...</div>
          ) : (
            <>
              {/* lets the browser's password manager save it for this account */}
              <input type="text" name="username" autoComplete="username" value={STAFF_EMAIL} readOnly hidden />
              <label className="kitchen-login__label">
                Staff Password
                <input
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="kitchen-login__input"
                />
              </label>
              {inApp && (
                <label className="kitchen-login__remember">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                  Remember on this tablet
                </label>
              )}
              {error && <div className="kitchen-login__error">{error}</div>}
              <button type="submit" disabled={submitting} className="kitchen-login__submit">
                {submitting ? "Signing In..." : "Sign In"}
              </button>
            </>
          )}
        </div>
      </form>

      <style jsx>{`
        .kitchen-login {
          min-height: 100vh;
          background: #f1f2f4;
          display: flex;
          align-items: center;
          justify-content: center;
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
        .kitchen-login__card {
          background: #fff;
          width: 100%;
          max-width: 360px;
          border-radius: 8px;
          overflow: hidden;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
        }
        .kitchen-login__header {
          background: #e91e28;
          color: #fff;
          padding: 0.75rem 1rem;
          font-weight: bold;
        }
        .kitchen-login__body {
          padding: 20px;
          display: grid;
          gap: 14px;
        }
        .kitchen-login__label {
          display: grid;
          gap: 6px;
          font-size: 18px;
          font-weight: 700;
          color: #333;
        }
        .kitchen-login__remember {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 18px;
          color: #333;
        }
        .kitchen-login__remember input { width: 22px; height: 22px; }
        .kitchen-login__auto { font-size: 18px; color: #333; }
        .kitchen-login__input {
          padding: 10px 12px;
          border-radius: 6px;
          border: 1px solid #ccc;
          font-size: 18px;
        }
        .kitchen-login__error {
          color: #b00020;
          font-size: 18px;
          font-weight: 600;
        }
        .kitchen-login__submit {
          background: #289c52;
          color: #fff;
          border: none;
          padding: 10px 14px;
          border-radius: 6px;
          font-weight: 700;
          font-size: 18px;
          cursor: pointer;
        }
        .kitchen-login__submit:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
      `}</style>
    </div>
  );
}
