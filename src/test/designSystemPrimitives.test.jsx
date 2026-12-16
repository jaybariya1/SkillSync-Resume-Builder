import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import indexHtml from "../../index.html?raw";

import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Textarea } from "../components/ui/textarea";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "../components/ui/card";
import { Badge } from "../components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../components/ui/tabs";
import { Label } from "../components/ui/label";
import { Progress } from "../components/ui/progress";
import { Separator } from "../components/ui/separator";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "../components/ui/dialog";
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "../components/ui/alert-dialog";
import { Skeleton } from "../components/ui/skeleton";
import { EmptyState } from "../components/ui/empty-state";
import { ToastProvider, ToastBanner, useToast } from "../components/ui/toast";

function relativeLuminance(hex) {
  const [r, g, b] = hex
    .replace("#", "")
    .match(/../g)
    .map((x) => parseInt(x, 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractCssVar(cssBlock, varName) {
  const match = cssBlock.match(new RegExp(`${varName}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
  return match ? match[1] : null;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Design system tokens, typography & WCAG AA contrast", () => {
  it("loads Plus Jakarta Sans, Inter, and JetBrains Mono in index.html", () => {
    expect(indexHtml).toContain("Plus+Jakarta+Sans");
    expect(indexHtml).toContain("Inter");
    expect(indexHtml).toContain("JetBrains+Mono");
    expect(indexHtml).toContain("display=swap");
  });

  it("defines Refined Ember semantic CSS variables with measured WCAG AA contrast and no global scrollbar hiding", () => {
    const indexCss = fs.readFileSync(path.resolve(process.cwd(), "src/index.css"), "utf8");
    const rootBlock = indexCss.slice(indexCss.indexOf(":root {"), indexCss.indexOf(".dark {"));
    const darkBlock = indexCss.slice(indexCss.indexOf(".dark {"), indexCss.indexOf("@layer base"));

    // Light theme AA contrast checks (>= 4.5:1 text, >= 3.0:1 focus indicator)
    const primary = extractCssVar(rootBlock, "--primary");
    const primaryFg = extractCssVar(rootBlock, "--primary-foreground");
    const primaryHover = extractCssVar(rootBlock, "--primary-hover");
    const ring = extractCssVar(rootBlock, "--ring");
    const bg = extractCssVar(rootBlock, "--background");
    const card = extractCssVar(rootBlock, "--card");

    expect(contrastRatio(primaryFg, primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(primaryFg, primaryHover)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(ring, bg)).toBeGreaterThanOrEqual(3.0);
    expect(contrastRatio(ring, card)).toBeGreaterThanOrEqual(3.0);

    // Badge & toast soft foregrounds on soft backgrounds (>= 4.5:1 AA)
    expect(
      contrastRatio(
        extractCssVar(rootBlock, "--success-soft-foreground"),
        extractCssVar(rootBlock, "--success-soft")
      )
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        extractCssVar(rootBlock, "--warning-soft-foreground"),
        extractCssVar(rootBlock, "--warning-soft")
      )
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        extractCssVar(rootBlock, "--destructive-soft-foreground"),
        extractCssVar(rootBlock, "--destructive-soft")
      )
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        extractCssVar(rootBlock, "--info-soft-foreground"),
        extractCssVar(rootBlock, "--info-soft")
      )
    ).toBeGreaterThanOrEqual(4.5);

    // Dark theme internal coherence (>= 4.5:1 primary & semantic soft tokens)
    expect(
      contrastRatio(
        extractCssVar(darkBlock, "--primary-foreground"),
        extractCssVar(darkBlock, "--primary")
      )
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        extractCssVar(darkBlock, "--destructive-foreground"),
        extractCssVar(darkBlock, "--destructive")
      )
    ).toBeGreaterThanOrEqual(4.5);

    expect(indexCss).toContain("--input: #e7e5e4;");
    expect(indexCss).not.toContain("--input: transparent");
    expect(indexCss).not.toContain("scrollbar-width: none");
    expect(indexCss).not.toContain("::-webkit-scrollbar");
    expect(indexCss).toContain(".preview ul");
    expect(indexCss).toContain(".editor ul");
  });
});

describe("Button compatibility & asChild accessibility", () => {
  it("preserves all existing variants, sizes, default type='button', and explicit type='submit'", () => {
    const { rerender } = render(
      <Button variant="ai" size="sm">
        Generate
      </Button>
    );
    const btn = screen.getByRole("button", { name: "Generate" });
    expect(btn.getAttribute("type")).toBe("button");
    expect(btn.disabled).toBe(false);

    rerender(
      <Button variant="warm" size="xl" type="submit">
        Submit
      </Button>
    );
    expect(screen.getByRole("button", { name: "Submit" }).getAttribute("type")).toBe("submit");

    rerender(<Button loading>Saving</Button>);
    const loadingBtn = screen.getByRole("button", { name: "Saving" });
    expect(loadingBtn.disabled).toBe(true);
    expect(loadingBtn.getAttribute("aria-busy")).toBe("true");
  });

  it("enforces disabled behavior and prevents mouse & keyboard activation when asChild is used", () => {
    const onParentClick = vi.fn();
    const onChildClick = vi.fn();

    render(
      <Button asChild disabled onClick={onParentClick}>
        <a href="#export" onClick={onChildClick}>
          Export Link
        </a>
      </Button>
    );

    const link = screen.getByRole("link", { name: "Export Link" });
    expect(link.getAttribute("aria-disabled")).toBe("true");
    expect(link.getAttribute("tabindex")).toBe("-1");

    fireEvent.click(link);
    fireEvent.keyDown(link, { key: "Enter" });
    fireEvent.keyDown(link, { key: " " });

    expect(onParentClick).not.toHaveBeenCalled();
    expect(onChildClick).not.toHaveBeenCalled();
  });

  it("represents loading accessibly with asChild without nested interactive elements and blocks activation", () => {
    const onChildClick = vi.fn();
    const { container } = render(
      <Button asChild loading>
        <a href="#download" onClick={onChildClick}>
          Downloading
        </a>
      </Button>
    );

    const link = screen.getByRole("link", { name: "Downloading" });
    expect(link.getAttribute("aria-busy")).toBe("true");
    expect(link.getAttribute("aria-disabled")).toBe("true");
    expect(link.getAttribute("tabindex")).toBe("-1");
    // No nested button inside anchor
    expect(container.querySelector("a button")).toBeNull();
    // Spinner icon is rendered inside anchor with aria-hidden
    expect(link.querySelector('svg[aria-hidden="true"]')).toBeTruthy();

    fireEvent.click(link);
    fireEvent.keyDown(link, { key: "Enter" });
    expect(onChildClick).not.toHaveBeenCalled();
  });

  it("prevents child tabIndex, aria-disabled, and aria-busy props from overriding disabled/loading Button asChild", () => {
    render(
      <div>
        <Button asChild disabled>
          <a href="#disabled-child" tabIndex={0} aria-disabled={false}>
            Disabled Override Attempt
          </a>
        </Button>
        <Button asChild loading>
          <a href="#loading-child" tabIndex={0} aria-disabled={false} aria-busy={false}>
            Loading Override Attempt
          </a>
        </Button>
      </div>
    );

    const disabledLink = screen.getByRole("link", { name: "Disabled Override Attempt" });
    expect(disabledLink.getAttribute("tabindex")).toBe("-1");
    expect(disabledLink.getAttribute("aria-disabled")).toBe("true");

    const loadingLink = screen.getByRole("link", { name: "Loading Override Attempt" });
    expect(loadingLink.getAttribute("tabindex")).toBe("-1");
    expect(loadingLink.getAttribute("aria-disabled")).toBe("true");
    expect(loadingLink.getAttribute("aria-busy")).toBe("true");
  });

  it("preserves non-activation keyboard callbacks and child refs when Button asChild is disabled", () => {
    const childKeyDown = vi.fn();
    const childRef = React.createRef();

    render(
      <Button asChild disabled>
        <a ref={childRef} href="#nav" onKeyDown={childKeyDown}>
          Nav Item
        </a>
      </Button>
    );

    const link = screen.getByRole("link", { name: "Nav Item" });
    expect(childRef.current).toBe(link);

    // Activation keys must be blocked
    fireEvent.keyDown(link, { key: "Enter" });
    fireEvent.keyDown(link, { key: " " });
    expect(childKeyDown).not.toHaveBeenCalled();

    // Non-activation keys (Escape, ArrowDown) must still reach child handler
    fireEvent.keyDown(link, { key: "Escape" });
    fireEvent.keyDown(link, { key: "ArrowDown" });
    expect(childKeyDown).toHaveBeenCalledTimes(2);
    expect(childKeyDown.mock.calls[0][0].key).toBe("Escape");
    expect(childKeyDown.mock.calls[1][0].key).toBe("ArrowDown");
  });

  it("renders Input, Textarea, Label, Card, Badge, Tabs, Progress, and Separator cleanly", () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
          <CardDescription>Manage preferences</CardDescription>
        </CardHeader>
        <CardContent>
          <Label htmlFor="name-input">Full name</Label>
          <Input id="name-input" placeholder="Ada Lovelace" />
          <Textarea aria-label="Bio" placeholder="Short bio" />
          <Badge variant="success">Verified</Badge>
          <Badge variant="warning">Pending</Badge>
          <Badge variant="info">Beta</Badge>
          <Progress value={65} aria-label="Completion" />
          <Separator />
          <Tabs defaultValue="a">
            <TabsList>
              <TabsTrigger value="a">Tab A</TabsTrigger>
              <TabsTrigger value="b">Tab B</TabsTrigger>
            </TabsList>
            <TabsContent value="a">Panel A</TabsContent>
            <TabsContent value="b">Panel B</TabsContent>
          </Tabs>
        </CardContent>
        <CardFooter>Footer</CardFooter>
      </Card>
    );

    expect(screen.getByLabelText("Full name")).toBeTruthy();
    expect(screen.getByLabelText("Bio")).toBeTruthy();
    expect(screen.getByText("Verified")).toBeTruthy();
    expect(screen.getByText("Panel A")).toBeTruthy();
  });
});

describe("Dialog (Radix-backed) accessibility & lifecycle", () => {
  it("links ARIA title/description, handles Escape, restores focus to trigger, and cleans up scroll lock", async () => {
    render(
      <Dialog>
        <DialogTrigger asChild>
          <Button>Open Modal</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Title</DialogTitle>
            <DialogDescription>Update your resume name.</DialogDescription>
          </DialogHeader>
          <Input aria-label="Resume title" />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );

    const trigger = screen.getByRole("button", { name: "Open Modal" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-labelledby")).toBe(screen.getByText("Edit Title").id);
    expect(dialog.getAttribute("aria-describedby")).toBe(
      screen.getByText("Update your resume name.").id
    );
    expect(document.body.getAttribute("data-scroll-locked")).toBeTruthy();

    // Tab and Shift+Tab keep focus within the dialog
    const input = screen.getByLabelText("Resume title");
    input.focus();
    fireEvent.keyDown(input, { key: "Tab" });
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Escape closes and restores focus to trigger + cleans scroll lock
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(document.body.getAttribute("data-scroll-locked")).toBeNull();
  });

  it("does not steal focus during parent re-renders in controlled mode with unstable callbacks", () => {
    function ControlledFormDialog() {
      const [open, setOpen] = React.useState(true);
      const [text, setText] = React.useState("");
      return (
        <Dialog open={open} onOpenChange={(next) => setOpen(next)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Controlled Form</DialogTitle>
            </DialogHeader>
            <Input
              aria-label="First field"
              value=""
              onChange={() => {}}
            />
            <Input
              aria-label="Second field"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </DialogContent>
        </Dialog>
      );
    }

    render(<ControlledFormDialog />);
    const secondInput = screen.getByLabelText("Second field");
    secondInput.focus();
    expect(document.activeElement).toBe(secondInput);

    // Re-rendering with unstable onOpenChange must NOT move focus back to First field
    fireEvent.change(secondInput, { target: { value: "Hello" } });
    fireEvent.change(secondInput, { target: { value: "Hello World" } });
    expect(document.activeElement).toBe(secondInput);
    expect(secondInput.value).toBe("Hello World");
  });

  it("supports nested dialogs where Escape closes only the topmost layer", async () => {
    render(
      <Dialog defaultOpen>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Outer Dialog</DialogTitle>
          </DialogHeader>
          <Dialog>
            <DialogTrigger asChild>
              <Button>Open Inner</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Inner Dialog</DialogTitle>
              </DialogHeader>
            </DialogContent>
          </Dialog>
        </DialogContent>
      </Dialog>
    );

    expect(screen.getByText("Outer Dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open Inner" }));
    expect(screen.getByText("Inner Dialog")).toBeTruthy();

    // First Escape closes only Inner Dialog
    fireEvent.keyDown(screen.getByText("Inner Dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByText("Inner Dialog")).toBeNull());
    expect(screen.getByText("Outer Dialog")).toBeTruthy();

    // Second Escape closes Outer Dialog
    fireEvent.keyDown(screen.getByText("Outer Dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByText("Outer Dialog")).toBeNull());
  });

  it("supports overlay dismissal and honors closeOnEscape={false} and closeOnOverlayClick={false}", async () => {
    const { rerender } = render(
      <Dialog defaultOpen>
        <DialogContent closeOnEscape={false} closeOnOverlayClick={false}>
          <DialogHeader>
            <DialogTitle>Locked Dialog</DialogTitle>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    );

    const dialog = screen.getByRole("dialog");
    // Allow Radix DismissableLayer's setTimeout(0) listener registration to complete
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();

    const overlay = document.querySelector('[data-slot="dialog-overlay"]');
    fireEvent.pointerDown(overlay);
    fireEvent.click(overlay);
    await act(async () => {
      await Promise.resolve();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getByRole("dialog")).toBeTruthy();

    // Missing optional DialogDescription must not leave a dangling aria-describedby
    expect(dialog.getAttribute("aria-describedby")).toBeNull();

    // Re-enable overlay dismissal
    rerender(
      <Dialog defaultOpen>
        <DialogContent closeOnEscape={true} closeOnOverlayClick={true}>
          <DialogHeader>
            <DialogTitle>Unlocked Dialog</DialogTitle>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    );

    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    const unlockedOverlay = document.querySelector('[data-slot="dialog-overlay"]');
    fireEvent.pointerDown(unlockedOverlay);
    fireEvent.click(unlockedOverlay);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("AlertDialog (Radix-backed) accessibility & async actions", () => {
  it("focuses Cancel initially, ignores overlay clicks, and closes on Escape", async () => {
    render(
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="destructive">Delete Item</Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete resume?</AlertDialogTitle>
            <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive">Confirm Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );

    fireEvent.click(screen.getByRole("button", { name: "Delete Item" }));
    const dialog = screen.getByRole("alertdialog");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    // Overlay click (pointerDown + click) must NOT dismiss AlertDialog
    const overlay = document.querySelector('[data-slot="alert-dialog-overlay"]');
    fireEvent.pointerDown(overlay);
    fireEvent.click(overlay);
    await act(async () => {
      await Promise.resolve();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getByRole("alertdialog")).toBeTruthy();

    // Escape closes AlertDialog
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("keeps AlertDialog open during async destructive action, surfaces failure for retry, and closes on success", async () => {
    let attempt = 0;
    let resolveSecond;

    function AsyncDeleteExample() {
      const [error, setError] = React.useState("");

      const handleDelete = async () => {
        attempt += 1;
        setError("");
        if (attempt === 1) {
          setError("Network error while deleting. Please retry.");
          throw new Error("Network error");
        }
        await new Promise((res) => {
          resolveSecond = res;
        });
      };

      return (
        <AlertDialog defaultOpen>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Confirm permanent deletion</AlertDialogTitle>
              <AlertDialogDescription>The resume will be removed.</AlertDialogDescription>
            </AlertDialogHeader>
            {error && <p role="alert">{error}</p>}
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={handleDelete}>
                Delete Forever
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      );
    }

    render(<AsyncDeleteExample />);

    // First attempt fails -> dialog stays open and shows error for retry
    fireEvent.click(screen.getByRole("button", { name: "Delete Forever" }));
    await waitFor(() =>
      expect(screen.getByText("Network error while deleting. Please retry.")).toBeTruthy()
    );
    expect(screen.getByRole("alertdialog")).toBeTruthy();

    // Retry attempt stays open and marks action busy/disabled until resolved
    const retryBtn = screen.getByRole("button", { name: "Delete Forever" });
    fireEvent.click(retryBtn);
    await waitFor(() => expect(retryBtn.getAttribute("aria-busy")).toBe("true"));
    expect(retryBtn.disabled).toBe(true);
    expect(screen.getByRole("alertdialog")).toBeTruthy();

    // Resolve promise -> dialog closes cleanly
    await act(async () => {
      resolveSecond();
    });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("prevents same-tick double-clicks from invoking an async destructive AlertDialogAction twice, and resets guard on failure", async () => {
    let rejectFirst;
    let resolveSecond;
    const onConfirm = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((_, rej) => {
            rejectFirst = rej;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((res) => {
            resolveSecond = res;
          })
      );

    render(
      <AlertDialog defaultOpen>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete permanently?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={onConfirm}>
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );

    const confirmBtn = screen.getByRole("button", { name: "Confirm" });
    // Two synchronous clicks in the same tick before React flushes disabled state
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);
    expect(onConfirm).toHaveBeenCalledTimes(1);

    // Failure resets synchronous guard so user can retry
    await act(async () => {
      rejectFirst(new Error("Temporary error"));
    });
    await waitFor(() => expect(confirmBtn.disabled).toBe(false));
    expect(screen.getByRole("alertdialog")).toBeTruthy();

    // Retry fires cleanly once, blocks rapid second click, then closes on success
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);
    expect(onConfirm).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveSecond();
    });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("prevents mouse and keyboard activation when AlertDialogAction uses asChild with disabled or loading", () => {
    const childClick = vi.fn();
    const childKeyDown = vi.fn();
    const childRef = React.createRef();

    const { rerender } = render(
      <AlertDialog defaultOpen>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Link Action</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction asChild disabled>
              <a
                ref={childRef}
                href="#delete"
                tabIndex={0}
                aria-disabled={false}
                onClick={childClick}
                onKeyDown={childKeyDown}
              >
                Delete Link
              </a>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );

    const disabledLink = screen.getByRole("link", { name: "Delete Link" });
    expect(childRef.current).toBe(disabledLink);
    expect(disabledLink.getAttribute("tabindex")).toBe("-1");
    expect(disabledLink.getAttribute("aria-disabled")).toBe("true");
    expect(disabledLink.querySelector("button")).toBeNull();

    fireEvent.click(disabledLink);
    fireEvent.keyDown(disabledLink, { key: "Enter" });
    fireEvent.keyDown(disabledLink, { key: " " });
    expect(childClick).not.toHaveBeenCalled();
    expect(childKeyDown).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeTruthy();

    // Non-activation key still reaches child handler
    fireEvent.keyDown(disabledLink, { key: "ArrowLeft" });
    expect(childKeyDown).toHaveBeenCalledTimes(1);

    // Loading state with asChild renders spinner without nested interactive element and blocks activation
    rerender(
      <AlertDialog defaultOpen>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Link Action</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction asChild loading>
              <a
                href="#delete"
                tabIndex={0}
                aria-busy={false}
                onClick={childClick}
              >
                Deleting Link
              </a>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );

    const loadingLink = screen.getByRole("link", { name: "Deleting Link" });
    expect(loadingLink.getAttribute("aria-busy")).toBe("true");
    expect(loadingLink.getAttribute("aria-disabled")).toBe("true");
    expect(loadingLink.getAttribute("tabindex")).toBe("-1");
    expect(loadingLink.querySelector("button")).toBeNull();
    expect(loadingLink.querySelector('svg[aria-hidden="true"]')).toBeTruthy();

    fireEvent.click(loadingLink);
    fireEvent.keyDown(loadingLink, { key: "Enter" });
    expect(childClick).not.toHaveBeenCalled();
  });
});

describe("Skeleton, EmptyState & Toast lifecycle", () => {
  it("Skeleton and EmptyState render semantic slots cleanly", () => {
    const { container } = render(
      <div>
        <Skeleton className="h-6 w-32" />
        <EmptyState
          icon={<span data-testid="empty-icon">Icon</span>}
          title="No resumes yet"
          description="Create your first tailored resume."
          action={<Button>New Resume</Button>}
        />
      </div>
    );

    const skel = container.querySelector('[data-slot="skeleton"]');
    expect(skel.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByTestId("empty-icon")).toBeTruthy();
    expect(screen.getByText("No resumes yet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "New Resume" })).toBeTruthy();
  });

  it("ToastProvider renders persistent accessible viewport, handles deduplication, queue cap (5), pause/resume, and unmount cleanup", () => {
    vi.useFakeTimers();
    let triggerRenderCount = 0;

    function DemoTrigger() {
      triggerRenderCount += 1;
      const { toast } = useToast();
      return (
        <div>
          <Button
            onClick={() =>
              toast({
                title: "Saved",
                description: "Changes synced.",
                variant: "success",
                duration: 2000,
              })
            }
          >
            Show Success
          </Button>
          <Button
            onClick={() =>
              toast({
                title: "Error happened",
                variant: "destructive",
                duration: 2000,
              })
            }
          >
            Show Error
          </Button>
          <Button
            onClick={() => {
              for (let i = 1; i <= 7; i += 1) {
                toast({ title: `Item ${i}`, duration: 5000 });
              }
            }}
          >
            Flood Queue
          </Button>
        </div>
      );
    }

    const { unmount } = render(
      <ToastProvider>
        <DemoTrigger />
      </ToastProvider>
    );

    // Persistent viewport region exists even before any toast fires
    const region = screen.getByRole("region", { name: "Notifications" });
    expect(region).toBeTruthy();
    expect(region.querySelector('[aria-live="polite"]')).toBeTruthy();
    expect(region.querySelector('[aria-live="assertive"]')).toBeTruthy();
    expect(triggerRenderCount).toBe(1);

    // Deduplication: clicking Show Success twice keeps only 1 toast
    fireEvent.click(screen.getByRole("button", { name: "Show Success" }));
    fireEvent.click(screen.getByRole("button", { name: "Show Success" }));
    expect(screen.getAllByRole("status")).toHaveLength(1);
    // Split dispatch context prevents consumer re-renders when toasts change
    expect(triggerRenderCount).toBe(1);

    // Pause on hover prevents auto-dismissal; resume on leave completes remaining time
    const statusToast = screen.getByRole("status");
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    fireEvent.mouseEnter(statusToast);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole("status")).toBeTruthy();

    fireEvent.mouseLeave(statusToast);
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(screen.queryByRole("status")).toBeNull();

    // Pause on focus on destructive alert toast
    fireEvent.click(screen.getByRole("button", { name: "Show Error" }));
    const alertToast = screen.getByRole("alert");
    fireEvent.focus(alertToast);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole("alert")).toBeTruthy();
    fireEvent.blur(alertToast, { relatedTarget: document.body });
    act(() => {
      vi.advanceTimersByTime(2100);
    });
    expect(screen.queryByRole("alert")).toBeNull();

    // Queue limit: max 5 visible, oldest evicted
    fireEvent.click(screen.getByRole("button", { name: "Flood Queue" }));
    expect(screen.getAllByRole("status")).toHaveLength(5);
    expect(screen.queryByText("Item 1")).toBeNull();
    expect(screen.queryByText("Item 2")).toBeNull();
    expect(screen.getByText("Item 3")).toBeTruthy();
    expect(screen.getByText("Item 7")).toBeTruthy();

    // Unmount with active timers must clean up without errors
    expect(() => {
      unmount();
      vi.advanceTimersByTime(10000);
    }).not.toThrow();
  });

  it("ToastBanner works standalone without ToastProvider", () => {
    const onDismiss = vi.fn();
    render(
      <ToastBanner
        variant="info"
        title="Heads up"
        description="Export ready."
        onDismiss={onDismiss}
      />
    );
    expect(screen.getByRole("status").textContent).toContain("Heads up");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("keeps a duplicate-refreshed toast paused while hovered or focused until the user leaves", () => {
    vi.useFakeTimers();

    function DuplicateTrigger() {
      const { toast } = useToast();
      return (
        <div>
          <Button
            onClick={() =>
              toast({ title: "Syncing", description: "Please wait", variant: "info", duration: 2000 })
            }
          >
            Trigger Info
          </Button>
          <Button
            onClick={() =>
              toast({ title: "Save failed", variant: "destructive", duration: 2000 })
            }
          >
            Trigger Error
          </Button>
        </div>
      );
    }

    render(
      <ToastProvider>
        <DuplicateTrigger />
      </ToastProvider>
    );

    // 1. Hovered toast refreshed by duplicate stays paused until mouseLeave
    fireEvent.click(screen.getByRole("button", { name: "Trigger Info" }));
    const infoToast = screen.getByRole("status");
    fireEvent.mouseEnter(infoToast);

    // Fire duplicate while hovered -> must NOT auto-dismiss while hovered
    fireEvent.click(screen.getByRole("button", { name: "Trigger Info" }));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole("status")).toBeTruthy();

    // After mouseLeave, refreshed full duration (2000ms) runs and dismisses
    fireEvent.mouseLeave(screen.getByRole("status"));
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.getByRole("status")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.queryByRole("status")).toBeNull();

    // 2. Focused toast refreshed by duplicate stays paused until blur
    fireEvent.click(screen.getByRole("button", { name: "Trigger Error" }));
    const errorToast = screen.getByRole("alert");
    fireEvent.focus(errorToast);

    fireEvent.click(screen.getByRole("button", { name: "Trigger Error" }));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole("alert")).toBeTruthy();

    fireEvent.blur(screen.getByRole("alert"), { relatedTarget: document.body });
    act(() => {
      vi.advanceTimersByTime(2100);
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
