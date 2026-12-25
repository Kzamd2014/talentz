import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SignInForm } from "./sign-in-form";

const actions = vi.hoisted(() => ({
  requestSignInLink: vi.fn(async (): Promise<Record<string, string>> => ({})),
  signInWithProvider: vi.fn(async () => ({ error: "We couldn't reach the sign-in service just now." })),
}));
vi.mock("./actions", () => actions);

beforeEach(() => {
  vi.clearAllMocks();
  delete window.turnstile;
});

describe("SignInForm", () => {
  it("shows only the email form when Google and Microsoft aren't set up", () => {
    render(<SignInForm providers={[]} />);
    expect(screen.getByRole("button", { name: "Email me a sign-in link" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sign in with/ })).not.toBeInTheDocument();
    expect(screen.queryByText("or use your email")).not.toBeInTheDocument();
    expect(screen.queryByTestId("turnstile")).not.toBeInTheDocument();
  });

  it("offers Google and Microsoft above the email form", () => {
    render(<SignInForm providers={["google", "microsoft"]} />);
    const google = screen.getByRole("button", { name: "Sign in with Google" });
    const microsoft = screen.getByRole("button", { name: "Sign in with Microsoft" });
    const email = screen.getByRole("button", { name: "Email me a sign-in link" });
    expect(google.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(microsoft).toBeEnabled();
    expect(screen.getByText("or use your email")).toBeInTheDocument();
  });

  it("offers company sign-in only when an organization here uses it", () => {
    const { rerender } = render(<SignInForm providers={[]} />);
    expect(screen.queryByRole("link", { name: "Use company sign-in" })).not.toBeInTheDocument();
    rerender(<SignInForm providers={[]} company />);
    expect(screen.getByRole("link", { name: "Use company sign-in" })).toHaveAttribute("href", "/sign-in/company");
    expect(screen.getByText("or use your email")).toBeInTheDocument();
  });

  it("starts the provider's sign-in, and says so if it can't", async () => {
    render(<SignInForm providers={["google"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/couldn't reach the sign-in service/));
    expect(actions.signInWithProvider).toHaveBeenCalledWith("google");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveFocus());
  });

  it("explains why a Google or Microsoft sign-in came back unfinished", () => {
    render(<SignInForm providers={["microsoft"]} providerError="Sign-in was cancelled." />);
    expect(screen.getByRole("alert")).toHaveTextContent("Sign-in was cancelled.");
    expect(screen.getByRole("alert")).toHaveFocus();
  });

  it("shows the bot check inside the email form when it's on", async () => {
    const render_ = vi.fn(() => "widget-1");
    window.turnstile = { render: render_, reset: vi.fn(), remove: vi.fn() };
    render(<SignInForm providers={[]} turnstileSiteKey="site-key" />);
    const check = screen.getByTestId("turnstile");
    expect(check.closest("form")).not.toBeNull();
    await waitFor(() => expect(render_).toHaveBeenCalledWith(check, expect.objectContaining({ sitekey: "site-key", action: "sign-in" })));
  });

  it("says the bot check failed without marking the email as wrong", async () => {
    actions.requestSignInLink.mockResolvedValueOnce({ email: "pat@org.test", formError: "We couldn't check that you're a person just now." });
    window.turnstile = { render: vi.fn(() => "w"), reset: vi.fn(), remove: vi.fn() };
    render(<SignInForm providers={[]} turnstileSiteKey="site-key" />);
    fireEvent.change(screen.getByLabelText("Work email"), { target: { value: "pat@org.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/check that you're a person/));
    expect(screen.getByLabelText("Work email")).not.toHaveAttribute("aria-invalid");
    // The widget resets in an effect after the message renders, so wait for it too.
    await waitFor(() => expect(window.turnstile?.reset).toHaveBeenCalledWith("w"));
  });

  it("says so when the bot check can't load", async () => {
    window.turnstile = {
      render: vi.fn((_el: HTMLElement, options: Record<string, unknown>) => {
        (options["error-callback"] as () => void)();
        return "w";
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };
    render(<SignInForm providers={["google"]} turnstileSiteKey="site-key" />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/security check didn't load.*sign in with an account above/));
  });

  it("names Cloudflare's code when the site isn't set up for the check", async () => {
    window.turnstile = {
      render: vi.fn((_el: HTMLElement, options: Record<string, unknown>) => {
        (options["error-callback"] as (code: string) => void)("110200");
        return "w";
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };
    render(<SignInForm providers={[]} turnstileSiteKey="site-key" />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/didn't load.*Error code 110200/));
  });

  it("waits for Cloudflare's own retry before calling a passing hiccup a failure", async () => {
    let options: Record<string, unknown> = {};
    window.turnstile = {
      render: vi.fn((_el: HTMLElement, o: Record<string, unknown>) => {
        options = o;
        return "w";
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    render(<SignInForm providers={[]} turnstileSiteKey="site-key" />);
    await waitFor(() => expect(options["error-callback"]).toBeDefined());
    const fail = options["error-callback"] as (code: string) => boolean;
    act(() => void fail("300030"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    act(() => void fail("300030"));
    expect(screen.getByRole("alert")).toHaveTextContent(/Error code 300030/);
    act(() => (options.callback as (token: string) => void)("token"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
