import { afterEach, it, expect } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Auth } from "./features/Auth";
import { amount, money } from "./api";
afterEach(cleanup);
it.each(["0", "-1", "1.234", "1e3", "00.20", "10000000000000.01"])(
  "rejects %s",
  (s) => expect(amount.safeParse(s).success).toBe(false),
);
it("keeps exact cents when formatting large totals", () =>
  expect(money("99999999999999.99")).toContain("99,999,999,999,999.99"));
it("validates email before submission and toggles password visibility", async () => {
  render(
    <MemoryRouter>
      <Auth
        signup={false}
        expired={false}
        done={() => {
          throw Error("unexpected");
        }}
      />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "bad" },
  });
  fireEvent.click(screen.getByLabelText("Show password"));
  expect(
    screen.getByPlaceholderText("Enter your password").getAttribute("type"),
  ).toBe("text");
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByText("Enter a valid email");
});
