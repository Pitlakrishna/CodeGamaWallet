import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  ReceiptText,
} from "lucide-react";
import { lazy, Suspense } from "react";
import { date, money, useRead, type Item } from "../api";
import { Data, Modal } from "../ui";
const Activity = lazy(() => import("./Activity"));
function Detail({ item, close }: { item: Item; close: () => void }) {
  return (
    <Modal title="Transaction details" close={close}>
      <div className="stack">
        <strong className="capitalize">
          {item.kind} · {item.type} · {money(item.amount, item.currency)}
        </strong>
        <dl>
          <dt>Status</dt>
          <dd className={item.status !== "COMPLETED" ? "debit" : "credit"}>
            {item.status}
          </dd>
          <dt>Type</dt>
          <dd>{item.txType}</dd>
          <dt>Reference</dt>
          <dd className="font-mono text-xs break-all">
            {item.referenceKey || item.id}
          </dd>
          <dt>Timestamp</dt>
          <dd>{date(item.createdAt)}</dd>
          <dt>Amount</dt>
          <dd>{money(item.amount, item.currency)}</dd>
          <dt>INR equivalent</dt>
          <dd>{money(item.inrEquivalent, "INR")}</dd>
          <dt>FX rate to INR</dt>
          <dd>1 {item.currency} = {item.fxRateToInr.replace(/\.?0+$/, "")} INR</dd>
          {(item.counterpartyWalletHandle || item.counterpartyEmail) && (
            <>
              <dt>Counterparty</dt>
              <dd>
                {item.counterpartyName
                  ? `${item.counterpartyName} (${item.counterpartyWalletHandle || item.counterpartyEmail})`
                  : item.counterpartyWalletHandle || item.counterpartyEmail}
              </dd>
            </>
          )}
          {item.note && (
            <>
              <dt>Note</dt>
              <dd>{item.note}</dd>
            </>
          )}
        </dl>
      </div>
    </Modal>
  );
}
export function History({ recent = false }: { recent?: boolean }) {
  const [page, set] = useState(1),
    [kind, operation] = useState(""),
    [type, direction] = useState(""),
    [selected, detail] = useState<Item | null>(null);
  const q = useRead(
    `transactions?page=${page}&limit=10${kind ? "&kind=" + kind : ""}${type ? "&type=" + type : ""}`,
  );
  return (
    <div className="stack">
      {!recent && (
        <div className="row">
          <select
            aria-label="Direction"
            onChange={(e) => {
              direction(e.target.value);
              set(1);
            }}
          >
            <option value="">All directions</option>
            <option value="credit">Credits</option>
            <option value="debit">Debits</option>
          </select>
          <select
            aria-label="Operation"
            onChange={(e) => {
              operation(e.target.value);
              set(1);
            }}
          >
            <option value="">All operations</option>
            <option value="deposit">Deposits</option>
            <option value="transfer">Transfers</option>
            <option value="withdrawal">Withdrawals</option>
          </select>
        </div>
      )}
      <Data q={q}>
        {({ items, pagination }) => (
          <>
            <section className="panel">
              <div className="row justify-between mb-4">
                <h2>{recent ? "Recent transactions" : "Wallet history"}</h2>
                {recent && <Link to="/transactions">View all →</Link>}
              </div>
              {items.length ? (
                <>
                  <div className="txn heading">
                    <span>Operation</span>
                    <span>Reference</span>
                    <span>Date & time</span>
                    <span>Amount</span>
                  </div>
                  {items.slice(0, recent ? 5 : 10).map((i) => (
                    <button
                      className="txn"
                      key={i.id}
                      onClick={() => detail(i)}
                    >
                      <span className="row capitalize">
                        <span className={"bubble " + i.type}>
                          {i.type === "credit" ? (
                            <ArrowDownLeft />
                          ) : (
                            <ArrowUpRight />
                          )}
                        </span>
                        <span>
                          {i.kind}
                          <small>
                            {i.type}
                            {i.status !== "COMPLETED" ? ` · ${i.status}` : ""}
                          </small>
                        </span>
                      </span>
                      <span
                        title={i.referenceKey || i.id}
                        className="ref font-mono"
                      >
                        {(i.referenceKey || i.id).slice(0, 8)}…
                      </span>
                      <small>{date(i.createdAt)}</small>
                      <strong className={i.status !== "COMPLETED" ? "debit" : i.type}>
                        {i.type === "credit" ? "+" : "−"}
                        {money(i.amount, i.currency)}
                      </strong>
                      <ChevronRight />
                    </button>
                  ))}
                </>
              ) : (
                <div className="text-center py-8">
                  <ReceiptText className="mx-auto mb-3" />
                  {recent
                    ? "Add funds to see your first transaction and cash flow."
                    : "No matching transactions. Try changing your filters."}
                </div>
              )}
              {!recent && (
                <div className="row justify-between mt-4">
                  <button disabled={page === 1} onClick={() => set(page - 1)}>
                    Previous
                  </button>
                  <span>
                    Page {page} of {pagination.totalPages}
                  </span>
                  <button
                    disabled={page >= pagination.totalPages}
                    onClick={() => set(page + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </section>
          </>
        )}
      </Data>
      {selected && <Detail item={selected} close={() => detail(null)} />}
    </div>
  );
}
