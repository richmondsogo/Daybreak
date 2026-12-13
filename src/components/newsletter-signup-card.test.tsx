// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import {
  NewsletterSignupCard,
  resetNewsletterDismissedForTests,
} from "./newsletter-signup-card";
import { NEWSLETTER_DISMISSED_STORAGE_KEY } from "@/lib/newsletter";

// @ts-expect-error test environment global
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value"
  )?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("NewsletterSignupCard", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    window.localStorage.clear();
    resetNewsletterDismissedForTests();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    window.localStorage.clear();
    resetNewsletterDismissedForTests();
    vi.restoreAllMocks();
  });

  it("renders Daybreak digest copy, date preview, lowercase sender, and aria-hidden decorative preview", () => {
    const html = renderToStaticMarkup(
      <NewsletterSignupCard previewDate="Sunday, December 13" />
    );

    expect(html).toContain("Daily Digest");
    expect(html).toContain(
      "A few good reads from Daybreak, delivered to your inbox."
    );
    expect(html).toContain("Sunday, December 13");
    expect(html).toContain("daybreak");
    expect(html).toContain("you@gmail.com");
    expect(html).toContain('placeholder="tunde@sardine.com"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('aria-label="Dismiss newsletter signup"');
  });

  it("keeps submit disabled until a valid email is entered and enables it for trimmed valid emails", async () => {
    await act(async () => {
      root.render(<NewsletterSignupCard previewDate="Sunday, December 13" />);
    });

    const input = container.querySelector<HTMLInputElement>('input[type="email"]');
    const submit = container.querySelector<HTMLButtonElement>(
      'button[type="submit"]'
    );
    expect(input).not.toBeNull();
    expect(submit).not.toBeNull();
    expect(submit!.disabled).toBe(true);

    await act(async () => {
      setInputValue(input!, "not-an-email");
    });
    expect(submit!.disabled).toBe(true);

    await act(async () => {
      setInputValue(input!, "  reader@example.com  ");
    });
    expect(submit!.disabled).toBe(false);
  });

  it("submits valid email via handler and transitions to the confirmed status message", async () => {
    const onSubscribe = vi.fn(async (email: string) => ({
      status: "subscribed" as const,
      email: email.trim().toLowerCase(),
    }));

    await act(async () => {
      root.render(
        <NewsletterSignupCard
          previewDate="Sunday, December 13"
          onSubscribe={onSubscribe}
        />
      );
    });

    const input = container.querySelector<HTMLInputElement>('input[type="email"]')!;
    const form = container.querySelector("form")!;

    await act(async () => {
      setInputValue(input, "Reader@Example.com");
    });

    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(onSubscribe).toHaveBeenCalledWith("Reader@Example.com");
    const status = container.querySelector('[role="status"]');
    expect(status?.textContent).toContain(
      "You're on the list — first digest coming soon."
    );
    expect(container.querySelector("form")).toBeNull();
  });

  it("shows an inline error instead of subscribing when form is submitted with invalid email", async () => {
    await act(async () => {
      root.render(<NewsletterSignupCard previewDate="Sunday, December 13" />);
    });

    const input = container.querySelector<HTMLInputElement>('input[type="email"]')!;
    const form = container.querySelector("form")!;

    await act(async () => {
      setInputValue(input, "bad-address");
    });

    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Please enter a valid email address.");
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it("persists dismissal to localStorage, renders fallback, and syncs other mounted instances in the same tab", async () => {
    const secondContainer = document.createElement("div");
    document.body.appendChild(secondContainer);
    const secondRoot = createRoot(secondContainer);

    try {
      await act(async () => {
        root.render(
          <NewsletterSignupCard
            previewDate="Sunday, December 13"
            fallback={<p data-testid="fallback">Select an article to read</p>}
          />
        );
        secondRoot.render(
          <NewsletterSignupCard previewDate="Sunday, December 13" />
        );
      });

      const dismissButton = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Dismiss newsletter signup"]'
      )!;
      expect(dismissButton).not.toBeNull();

      await act(async () => {
        dismissButton.click();
      });

      expect(window.localStorage.getItem(NEWSLETTER_DISMISSED_STORAGE_KEY)).toBe(
        "1"
      );
      expect(
        container.querySelector('[data-testid="fallback"]')?.textContent
      ).toBe("Select an article to read");
      expect(secondContainer.textContent).toBe("");
    } finally {
      await act(async () => {
        secondRoot.unmount();
      });
      secondContainer.remove();
    }
  });

  it("gracefully handles localStorage SecurityError on read and dismiss", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Blocked", "SecurityError");
    });

    await act(async () => {
      root.render(
        <NewsletterSignupCard
          previewDate="Sunday, December 13"
          fallback={<p data-testid="fallback">Select an article to read</p>}
        />
      );
    });

    expect(container.textContent).toContain("Daily Digest");

    const dismissButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Dismiss newsletter signup"]'
    )!;
    await act(async () => {
      dismissButton.click();
    });

    expect(
      container.querySelector('[data-testid="fallback"]')?.textContent
    ).toBe("Select an article to read");
  });

  it("still dismisses in-memory when localStorage.setItem throws QuotaExceededError while getItem succeeds", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });

    await act(async () => {
      root.render(
        <NewsletterSignupCard
          previewDate="Sunday, December 13"
          fallback={<p data-testid="fallback">Select an article to read</p>}
        />
      );
    });

    const dismissButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Dismiss newsletter signup"]'
    )!;
    await act(async () => {
      dismissButton.click();
    });

    expect(
      container.querySelector('[data-testid="fallback"]')?.textContent
    ).toBe("Select an article to read");
  });
});
