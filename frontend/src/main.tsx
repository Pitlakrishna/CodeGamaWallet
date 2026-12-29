import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  NavLink,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  useIsFetching,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import {
  LayoutGrid,
  ArrowLeftRight,
  ChartNoAxesCombined,
  LogOut,
  RefreshCw,
  PanelLeft,
  Menu,
  LockKeyhole,
} from "lucide-react";
import { resetLimits, setPin as savePin, useRead, type User } from "./api";
import { Brand, Theme, Data, Modal } from "./ui";
import { Auth } from "./features/Auth";
import { Limit } from "./features/Limits";
import { Balance } from "./features/Wallet";
import { History } from "./features/History";
import { Rates } from "./features/Rates";
import "@fontsource-variable/manrope";
import "./style.css";
const pages = [
  ["/", "Overview", LayoutGrid],
  ["/transactions", "Transactions", ArrowLeftRight],
  ["/rates", "Exchange Rates", ChartNoAxesCombined],
] as const;
const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 15000, networkMode: "always" },
  },
});
function PinModal({ close }: { close: () => void }) {
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(pin)) {
      setErr("PIN must be exactly 6 digits.");
      return;
    }
    if (pin !== confirm) {
      setErr("PINs do not match.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      await savePin(pin);
      await client.invalidateQueries({ queryKey: ["auth/me"] });
      close();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Set 6-digit transaction PIN" close={close} busy={busy}>
      <form className="stack" onSubmit={(e) => void submit(e)}>
        <p>Required before adding funds, transferring, or withdrawing money.</p>
        <label>
          New 6-digit PIN
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            placeholder="••••••"
            value={pin}
            disabled={busy}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          />
        </label>
        <label>
          Confirm 6-digit PIN
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            placeholder="••••••"
            value={confirm}
            disabled={busy}
            onChange={(e) =>
              setConfirm(e.target.value.replace(/\D/g, "").slice(0, 6))
            }
          />
        </label>
        {err && <small role="alert">{err}</small>}
        <button
          className="primary"
          disabled={busy || pin.length !== 6 || confirm.length !== 6}
        >
          {busy ? "Saving…" : "Save PIN"}
        </button>
      </form>
    </Modal>
  );
}
function Home({ user, logout }: { user: User; logout: () => void }) {
  const path = useLocation().pathname;
  const [compact, toggle] = useState(false),
    [drawer, show] = useState(false),
    [pinModal, showPinModal] = useState(false);
  const q = useRead("wallet");
  const refreshing = useIsFetching() > 0;
  const hasPin = Boolean(user.hasPin);
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title =
      (pages.find(([p]) => p === path)?.[1] || "Overview") + " | WalletFlow";
  }, [path]);
  const page = pages.find(([p]) => p === path);
  if (!page) return <Navigate replace to="/" />;
  const nav = (
    <nav>
      {pages.map(([p, name, Icon]) => (
        <NavLink
          key={p}
          to={p}
          title={name}
          aria-label={name}
          onClick={() => show(false)}
        >
          <Icon />
          <span>{name}</span>
        </NavLink>
      ))}
      <button onClick={logout} aria-label="Log out">
        <LogOut />
        <span>Log out</span>
      </button>
    </nav>
  );
  return (
    <div className={compact ? "shell compact" : "shell"}>
      <aside>
        <Brand />
        {nav}
      </aside>
      {drawer && (
        <Modal title="WalletFlow" close={() => show(false)}>
          {nav}
        </Modal>
      )}
      <main>
        <header className="row">
          <button
            className="icon wide"
            aria-label="Toggle sidebar"
            onClick={() => toggle(!compact)}
          >
            <PanelLeft />
          </button>
          <button
            className="icon narrow"
            aria-label="Open menu"
            onClick={() => show(true)}
          >
            <Menu />
          </button>
          <h2 className="mr-auto">{page[1]}</h2>
          <button
            className="icon"
            aria-label="Refresh wallet data"
            disabled={refreshing}
            onClick={() => client.invalidateQueries()}
          >
            <RefreshCw className={refreshing ? "animate-spin" : ""} />
          </button>
          <Theme />
          <div className="profile row" aria-label="Profile">
            <b>{user.name.charAt(0).toUpperCase()}</b>
            <span>{user.name}</span>
          </div>
        </header>
        {!hasPin && (
          <div
            role="status"
            className="mx-6 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/50 bg-amber-500/10 px-4 py-3 text-sm"
          >
            <span className="row gap-2">
              <LockKeyhole className="size-4 shrink-0" />
              Set your 6-digit transaction PIN to enable Add funds, Transfer,
              and Withdraw.
            </span>
            <button className="primary" onClick={() => showPinModal(true)}>
              Set PIN
            </button>
          </div>
        )}
        {pinModal && <PinModal close={() => showPinModal(false)} />}
        <div className="content stack" key={path}>
          {path === "/" && (
            <div>
              <h1>Hello, {user.name.split(" ")[0]}</h1>
              <p>Here’s your wallet at a glance.</p>
            </div>
          )}
          {path === "/transactions" ? (
            <History />
          ) : (
            <Data q={q}>
              {(w) =>
                path === "/rates" ? (
                  <Rates currency={w.currency} />
                ) : (
                  <>
                    <div className="overview">
                      <Balance wallet={w} hasPin={hasPin} />
                      <Limit currency={w.currency} />
                    </div>
                    <History recent />
                  </>
                )
              }
            </Data>
          )}
        </div>
      </main>
    </div>
  );
}
function Protected({ logout }: { logout: () => void }) {
  const q = useRead("auth/me");
  return <Data q={q}>{(user) => <Home user={user} logout={logout} />}</Data>;
}
function App() {
  const [signed, set] = useState(!!sessionStorage.token),
    [expired, mark] = useState(false);
  const go = useNavigate(),
    path = useLocation().pathname;
  function logout(stale = false) {
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("until");
    client.clear();
    resetLimits();
    set(false);
    mark(stale);
    go("/login", { replace: true });
  }
  useEffect(() => {
    if (!signed) return;
    const end = () => logout(true);
    window.addEventListener("expired", end);
    const id = setTimeout(end, Number(sessionStorage.until) - Date.now());
    return () => {
      clearTimeout(id);
      window.removeEventListener("expired", end);
    };
  }, [signed]);
  if (signed) return <Protected logout={() => logout()} />;
  if (!["/login", "/register"].includes(path))
    return <Navigate to="/login" replace />;
  return (
    <Auth
      key={path}
      signup={path === "/register"}
      expired={expired}
      done={(token, seconds) => {
        sessionStorage.token = token;
        sessionStorage.until = Date.now() + seconds * 1000;
        set(true);
        mark(false);
        go("/", { replace: true });
      }}
    />
  );
}
document.documentElement.classList.toggle(
  "dark",
  localStorage.theme === "dark",
);
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
