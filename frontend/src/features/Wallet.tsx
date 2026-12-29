import { useState } from "react";
import { ArrowUpRight, Eye, EyeOff, Plus, ArrowDownToLine } from "lucide-react";

import { money, type Wallet, type Kind } from "../api";
import { WalletId } from "../ui";
import { Payment, actions } from "./Payment";
export function Balance({
  wallet: w,
  hasPin = true,
}: {
  wallet: Wallet;
  hasPin?: boolean;
}) {
  const [hidden, hide] = useState(sessionStorage.masked === "true"),
    [kind, open] = useState<Kind>();
  const pending = JSON.parse(
    sessionStorage.getItem("pending-" + w.id) || "null",
  );
  return (
    <section className="balance stack">
      <div className="row">
        Available balance <span className="currency-tag">{w.currency}</span>
        <button
          className="icon"
          aria-label={hidden ? "Show balance" : "Hide balance"}
          onClick={() => {
            sessionStorage.masked = String(!hidden);
            hide(!hidden);
          }}
        >
          {hidden ? <EyeOff /> : <Eye />}
        </button>
      </div>
      <h1>{hidden ? w.currency + " ••••••" : money(w.balance, w.currency)}</h1>
      <WalletId id={w.id} />
      {pending ? (
        <button disabled={!hasPin} onClick={() => open(pending.kind)}>
          Resume pending {pending.kind}
        </button>
      ) : (
        <div className="actions">
          {(["deposit", "transfer", "withdrawal"] as const).map((k, i) => {
            const Icon = [Plus, ArrowUpRight, ArrowDownToLine][i];
            return (
              <button
                key={k}
                disabled={!hasPin}
                title={!hasPin ? "Set your 6-digit transaction PIN first" : undefined}
                onClick={() => open(k)}
              >
                <Icon />
                {actions[k]}
              </button>
            );
          })}
        </div>
      )}
      {kind && <Payment wallet={w} kind={kind} close={() => open(undefined)} />}
    </section>
  );
}
