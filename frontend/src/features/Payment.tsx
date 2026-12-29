import { Decimal } from "decimal.js";
import { useState, useRef, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { CircleCheck } from "lucide-react";
import { z } from "zod";
import {
  amount,
  date,
  execute,
  Failure,
  money,
  type Intent,
  type Kind,
  type Receipt,
  type Wallet,
} from "../api";
import { Modal, Source } from "../ui";

export const actions = {
  deposit: "Add funds",
  transfer: "Transfer",
  withdrawal: "Withdraw",
};
export function Details({
  r,
  currency,
}: {
  r: Receipt;
  currency: Wallet["currency"];
}) {
  return (
    <dl>
      <dt>Reference</dt>
      <dd className="font-mono text-xs break-all">
        {r.referenceKey || r.id}
      </dd>
      <dt>Completed</dt>
      <dd>{date(r.createdAt)}</dd>
      <dt>
        {r.kind === "transfer"
          ? "Sent"
          : r.kind === "deposit"
            ? "Added"
            : "Withdrawn"}
      </dt>
      <dd>{money(r.source.amount, r.source.currency)}</dd>
      {r.kind === "transfer" && (
        <>
          <dt>Received</dt>
          <dd>{money(r.destination.amount, r.destination.currency)}</dd>
          <dt>Applied rate</dt>
          <dd>
            1 {r.source.currency} = {r.exchangeRate.replace(/\.?0+$/, "")}{" "}
            {r.destination.currency}
          </dd>
        </>
      )}
      {r.rateSource !== "identity" && (
        <>
          <dt>Rate source</dt>
          <dd>
            <Source source={r.rateSource} /> · {date(r.rateAsOf)}
          </dd>
        </>
      )}
      {r.inrEquivalent && r.source.currency !== "INR" && (
        <>
          <dt>INR equivalent</dt>
          <dd>{money(r.inrEquivalent, "INR")}</dd>
        </>
      )}
      {r.balance !== undefined && (
        <>
          <dt>Balance after</dt>
          <dd>{money(r.balance, currency)}</dd>
        </>
      )}
    </dl>
  );
}

export function Payment({
  wallet,
  kind,
  close,
}: {
  wallet: Wallet;
  kind: Kind;
  close: () => void;
}) {
  const storage = "pending-" + wallet.id;
  const [intent, set] = useState<Intent | null>(() =>
    JSON.parse(sessionStorage.getItem(storage) || "null"),
  );
  const [uncertain, mark] = useState(!!intent);
  const [pin, setPin] = useState("");
  const [error, fail] = useState("");
  const [receipt, finish] = useState<Receipt>();
  const [busy, working] = useState(false);
  const lock = useRef(false);
  const client = useQueryClient();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ amount: string; recipient: string }>();
  const focus = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (receipt || intent) focus.current?.focus();
  }, [receipt, intent]);
  const after = intent
    ? new Decimal(wallet.balance).plus(
      new Decimal(intent.body.amount).times(kind === "deposit" ? 1 : -1),
    )
    : null;
  const transfer = kind === "transfer";
  async function confirm(i: Intent) {
    if (lock.current) return;
    if (!/^\d{6}$/.test(pin)) {
      fail("Enter your 6-digit transaction PIN.");
      return;
    }
    lock.current = true;
    working(true);
    fail("");
    try {
      // Never persist the plain PIN in sessionStorage
      sessionStorage.setItem(storage, JSON.stringify(i));
      const result = await execute({ ...i, body: { ...i.body, pin } });
      sessionStorage.removeItem(storage);
      setPin("");
      finish(result);
      void client.invalidateQueries();
    } catch (e) {
      const problem = e as Failure;
      const unknown =
        !(e instanceof Failure) ||
        problem.code === "unknown" ||
        (uncertain && ["429", "UNAUTHORIZED"].includes(problem.code));
      if (!unknown) sessionStorage.removeItem(storage);
      mark(unknown);
      fail(
        problem.code === "DAILY_LIMIT_EXCEEDED"
          ? problem.message ||
          "This exceeds your rolling 24-hour outbound INR limit."
          : problem.code === "FRAUD_BURST_DETECTED" ||
            problem.code === "FRAUD_BLOCKED"
            ? "Blocked for suspicious burst activity. No money moved."
            : problem.message,
      );
      if (["INSUFFICIENT_FUNDS", "DAILY_LIMIT_EXCEEDED"].includes(problem.code))
        void client.invalidateQueries();
    } finally {
      working(false);
      lock.current = false;
    }
  }
  return (
    <Modal
      title={
        receipt
          ? "Transaction complete"
          : (intent ? "Review · " : "") + actions[kind]
      }
      close={close}
      busy={busy}
    >
      <div ref={focus} tabIndex={-1} className="stack outline-none">
        {receipt ? (
          <>
            <CircleCheck className="credit mx-auto size-12" />
            <Details r={receipt} currency={wallet.currency} />
            <Link className="primary" to="/transactions" onClick={close}>
              View transactions
            </Link>
          </>
        ) : (
          <>
            <p>Available · {money(wallet.balance, wallet.currency)}</p>
            {!transfer && (
              <p>
                Simulated {kind}. No real funds or bank accounts are involved.
              </p>
            )}
            {!intent ? (
              <form
                className="stack"
                onSubmit={handleSubmit((v) => {
                  const who = v.recipient?.trim().toLowerCase();
                  set({
                    kind,
                    key: crypto.randomUUID(),
                    body: {
                      amount: v.amount,
                      ...(transfer
                        ? who.includes("@")
                          ? { recipientEmail: who }
                          : { recipientWalletId: Number(who) }
                        : {}),
                    },
                  });
                })}
              >
                {transfer && (
                  <label>
                    Recipient
                    <input
                      placeholder="Email or numeric wallet ID"
                      {...register("recipient", {
                        validate: (v) =>
                          z
                            .union([
                              z.string().email().max(254),
                              z.string().regex(/^[1-9]\d*$/),
                            ])
                            .safeParse(v.trim()).success ||
                          "Enter a valid email or wallet ID",
                      })}
                    />
                    <small role="alert">{errors.recipient?.message}</small>
                  </label>
                )}
                <label>
                  Amount ({wallet.currency})
                  <input
                    inputMode="decimal"
                    placeholder="0.00"
                    {...register("amount", {
                      validate: (v) =>
                        amount.safeParse(v).error?.issues[0].message || true,
                    })}
                  />
                  <small role="alert">{errors.amount?.message}</small>
                </label>
                <button className="primary">Review</button>
              </form>
            ) : (
              <>
                <div className="review">
                  <small>
                    {transfer
                      ? "You send"
                      : kind === "deposit"
                        ? "You add"
                        : "You withdraw"}
                  </small>
                  <h1>{money(intent.body.amount, wallet.currency)}</h1>
                  {!uncertain &&
                    after &&
                    (after.lt(0) ? (
                      <p className="debit">
                        This exceeds your displayed balance.
                      </p>
                    ) : (
                      <p>
                        Estimated balance after ·{" "}
                        {money(after.toFixed(2), wallet.currency)}
                      </p>
                    ))}
                </div>
                {transfer && (
                  <>
                    <strong>
                      To{" "}
                      {intent.body.recipientEmail ||
                        intent.body.recipientWalletId}
                    </strong>
                  </>
                )}
                <label>
                  6-digit transaction PIN
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="••••••"
                    value={pin}
                    disabled={busy}
                    onChange={(e) =>
                      setPin(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                  />
                </label>
                {uncertain && (
                  <p role="alert">
                    Outcome unknown. Retry this exact request to retrieve or
                    complete it safely.
                  </p>
                )}
                {error && <p role="alert">{error}</p>}
                <div className="flex flex-row gap-2 justify-between ">
                  {!uncertain && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        set(null);
                        setPin("");
                        fail("");
                      }}
                    >
                      Back
                    </button>
                  )}
                  <button
                    className="primary"
                    disabled={busy || pin.length !== 6}
                    onClick={() => confirm(intent)}
                    aria-busy={busy}
                  >
                    {busy
                      ? "Processing…"
                      : uncertain
                        ? "Retry safely"
                        : "Confirm"}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
