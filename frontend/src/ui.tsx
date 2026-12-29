import { useRef, useEffect, type ReactNode, useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { Copy, X, Moon, Sun } from "lucide-react";
import { currencies } from "./api";
export function Brand() {
  return (
    <strong className="brand">
      <svg aria-hidden viewBox="0 0 42 36">
        <path
          fill="currentColor"
          d="M0 4h10l5 16L21 4h9L19 32h-9zm23 28L34 4h8L31 32z"
        />
      </svg>
      WalletFlow
    </strong>
  );
}
export function Theme() {
  const [dark, set] = useState(localStorage.theme === "dark");
  useEffect(() => {
    const sync = () => set(localStorage.theme === "dark");
    window.addEventListener("theme", sync);
    return () => window.removeEventListener("theme", sync);
  }, []);
  return (
    <button
      className="icon"
      aria-label={dark ? "Use light theme" : "Use dark theme"}
      onClick={() => {
        document.documentElement.classList.toggle("dark", !dark);
        localStorage.theme = dark ? "light" : "dark";
        window.dispatchEvent(new Event("theme"));
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
export function Data<T>({
  q,
  children,
}: {
  q: UseQueryResult<T>;
  children: (v: T) => ReactNode;
}) {
  if (q.isError && q.data === undefined)
    return (
      <div role="alert">
        {q.error.message} <button onClick={() => q.refetch()}>Retry</button>
      </div>
    );
  return q.data !== undefined ? (
    <>
      {q.isError && (
        <div role="alert">
          Showing previous data. {q.error.message}{" "}
          <button onClick={() => q.refetch()}>Retry</button>
        </div>
      )}
      {children(q.data)}
    </>
  ) : (
    <div
      role="status"
      aria-label="Loading"
      className="animate-pulse rounded-xl h-28 bg-slate-400/20"
    />
  );
}
const names: Record<string, string> = {
  INR: "Indian rupee",
  USD: "US dollar",
  EUR: "Euro",
  GBP: "British pound",
};
export function CurrencyOptions({ full = false }: { full?: boolean }) {
  return currencies.map((c) => (
    <option key={c} value={c}>
      {full ? c + " · " + names[c] : c}
    </option>
  ));
}
export function WalletId({ id }: { id: string }) {
  const [status, set] = useState("");
  return (
    <div className="row text-sm wallet-id">
      Wallet ID <span className="font-mono">{id}</span>
      <button
        className="icon"
        aria-label="Copy wallet ID"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(id);
            set("Copied");
          } catch {
            set("Select the ID to copy manually");
          }
        }}
      >
        <Copy />
      </button>
      <span role="status">{status}</span>
    </div>
  );
}
export function Modal({
  title,
  close,
  children,
  busy,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="stack">
        <div className="row justify-between">
          <h2>{title}</h2>
          <button
            className="icon"
            aria-label="Close"
            disabled={busy}
            onClick={close}
          >
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Source({ source }: { source: string }) {
  if (source === "identity") return "No conversion";
  if (source === "config" || source === "config_fallback") {
    return "Configured INR reference rates";
  }
  if (source === "demo") return "Illustrative demo rates";
  return (
    <a href="https://www.exchangerate-api.com/" target="_blank" rel="noreferrer">
      ExchangeRate-API · Daily reference
    </a>
  );
}
