import { run } from "./local.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { mkdir } from "node:fs/promises";
await run(async (url, cfg) => {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    p.setDefaultTimeout(5500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    const see = (text) => p.getByText(text, { exact: false }).first().waitFor();
    const fill = (key, value) => p.locator("[name=" + key + "]").fill(value);
    const shot = async (name) => {
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({
        path: "../docs/screens/" + name + ".png",
        fullPage: true,
      });
    };
    await mkdir("../docs/screens", { recursive: true });
    const api = async (path) =>
      p.evaluate(async (path) => {
        const r = await fetch("/api/v1/" + path, {
          headers: { Authorization: "Bearer " + sessionStorage.token },
        });
        if (!r.ok) throw Error("Read failed " + r.status);
        return r.json();
      }, path);
    const password = crypto.randomUUID();
    async function login(email) {
      await fill("email", email);
      await fill("password", password);
    }
    async function register(email, currency) {
      await p.goto(url + "/register");
      await fill("name", "Alex Morgan");
      await login(email);
      await fill("confirm", password);
      await p.selectOption("select", currency);
      await click("Create account");
      await see("Available balance");
      const result = await api("wallet");
      if (!email.startsWith("alex")) {
        await click("Log out");
        await see("Welcome back");
      }
      return result;
    }
    const b = await register("inr@example.com", "INR");
    const c = await register("usd@example.com", "USD");
    const a = await register("alex@example.com", "USD");
    assert.equal(new Set([a.id, b.id, c.id]).size, 3);
    await click("Log out");
    await see("Welcome back");
    await shot("login");
    await p.goto(url + "/settings");
    await see("Welcome back");
    await login("alex@example.com");
    await click("Sign in");
    await see("Available balance");
    console.log("Registration, login, logout, protection passed");
    async function pay(action, value, recipient, error) {
      await click(action);
      if (recipient) await fill("recipient", recipient);
      await fill("amount", value);
      await click("Review");
      await click("Confirm");
      await see(error || "Transaction complete");
      await click("Close");
    }
    await click("Add funds");
    await fill("amount", "1.111");
    await click("Review");
    await see("positive amount");
    await click("Close");
    const keys = [];
    await p.route("**/wallet/deposit", async (r) => {
      keys.push(r.request().headers()["idempotency-key"]);
      if (keys.length === 1) {
        assert.equal((await r.fetch()).status(), 201);
        await r.abort();
      } else await r.continue();
    });
    await pay("Add funds", "15000", null, "Outcome unknown");
    await p.reload();
    await click("Resume pending deposit");
    await click("Retry safely");
    await see("Transaction complete");
    await click("Close");
    assert.ok(keys[0] && keys[0] === keys[1]);
    assert.equal((await api("wallet")).balance, "15000.00");
    console.log("Interrupted response, refresh and replay passed");
    await pay("Transfer", "25", c.id);
    await pay("Transfer", "100", "inr@example.com");
    await pay("Withdraw", "50");
    assert.equal((await api("wallet")).balance, "14825.00");
    await pay("Withdraw", "16000", null, "Insufficient");
    await pay("Transfer", "1", a.id, "own wallet");
    await pay("Transfer", "1", "absent@example.com", "not found");
    await pay("Withdraw", "10000", null, "daily outgoing");
    await pay("Withdraw", "2000");
    await pay("Withdraw", "2000");
    await pay("Withdraw", "2000", null, "suspicious");
    await pay("Withdraw", "1", null, "API request limit");
    assert.equal((await api("wallet")).balance, "10825.00");
    await p.goto(url + "/security");
    await see("Blocked withdrawal");
    await p.goto(url + "/rates");
    await fill("amount", "10");
    await click("Convert");
    await see("850.00");
    await p.goto(url + "/transactions");
    await p.selectOption("[aria-label=Operation]", "transfer");
    await p.locator(".txn:not(.heading)").first().click();
    await see("Transaction details");
    await see("8,500.00");
    await click("Close");
    console.log(
      "Funds, errors, fraud, throttling, FX, history and details passed",
    );
    for (const width of [1440, 1024, 768, 390, 375]) {
      await p.setViewportSize({ width, height: 850 });
      for (const path of [
        "/",
        "/transactions",
        "/wallet",
        "/security",
        "/rates",
        "/settings",
      ]) {
        await p.goto(url + path);
        await p.locator(".content .panel").first().waitFor();
        if (path === "/") await see("Recent transactions");
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          path + width,
        );
        if (path === "/" && [1440, 390].includes(width)) {
          await p.locator(".recharts-bar").first().waitFor();
          await shot("overview-" + width);
        }
      }
    }
    await p.getByRole("button", { name: "Use dark theme" }).first().click();
    await p.reload();
    await see("Wallet currency");
    assert.ok(await p.locator("html.dark").count());
    await p.goto(url + "/");
    await see("Recent transactions");
    await p.locator(".recharts-bar").first().waitFor();
    await shot("mobile-dark");
    await click("Transfer");
    await fill("recipient", "inr@example.com");
    await fill("amount", "5");
    await click("Review");
    await see("Check the recipient");
    assert.ok(
      await p.locator("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth),
    );
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "detached" });
    await click("Open menu");
    await click("Log out");
    for (const [email, balance] of [
      ["inr@example.com", "8500.00"],
      ["usd@example.com", "25.00"],
    ]) {
      await login(email);
      await click("Sign in");
      await see("Available balance");
      assert.equal((await api("wallet")).balance, balance);
      if (email.startsWith("inr")) {
        await see("₹8,50,000.00");
        await see("₹8,500.00");
        await click("Hide balance");
        await see("••••••");
        await click("Show balance");
        await pay("Add funds", "5.30");
        await see("₹8,505.30");
        assert.equal((await api("wallet/limits")).used, "0.00");

        await pay("Withdraw", "5.30");
        await see("₹8,49,994.05");
        assert.equal((await api("wallet/limits")).used, "0.07");
        await shot("inr-mobile");
        await p.goto(url + "/security");
        await see("₹8,49,994.05");
        await p.locator("summary").click();
        await see("USD 0.07");
        await p.route("**/exchange-rates/quote?**", (r) => r.abort());
        await p.reload();
        await see("INR estimate unavailable");
        await see("9,999.93");
        await p.unroute("**/exchange-rates/quote?**");
        await click("Retry");
        await see("₹8,49,994.05");
        await p.setViewportSize({ width: 1440, height: 960 });
        await p.goto(url + "/");
        await see("₹8,49,994.05");
        await click("Use light theme");
        await p.locator(".recharts-bar").first().waitFor();
        await shot("inr-desktop");
        await p.setViewportSize({ width: 375, height: 850 });
        console.log(
          "INR balance masking, cent rounding, deposit exclusion, security, FX failure and recovery passed",
        );

        assert.equal((await api("wallet")).balance, balance);
        await click("Open menu");
        await click("Log out");
      }
    }
    await p.evaluate(
      (token) => (sessionStorage.token = token),
      jwt.sign({}, cfg.JWT_SECRET, {
        subject: crypto.randomUUID(),
        issuer: "walletflow",
        audience: "walletflow-api",
        expiresIn: -1,
      }),
    );
    await p.reload();
    await see("Session expired");
    assert.deepEqual(errors, []);
    console.log(
      "Five widths, persistent theme, recipient balances and expiry passed",
    );
  } finally {
    await browser.close();
  }
});
