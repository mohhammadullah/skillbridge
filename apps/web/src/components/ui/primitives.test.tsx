import { fireEvent, render, screen } from "@testing-library/react";
import * as axe from "axe-core";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { Dialog } from "./dialog";
import { Select } from "./select";
import { Skeleton } from "./skeleton";
import { StatusBadge, statusTone } from "./status-badge";
import { Textarea } from "./textarea";
import { Label } from "./label";

describe("Wave 0 primitives", () => {
  beforeEach(() => {
    // jsdom's dialog implementation is partial; stub the platform methods.
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute("open"); });
  });

  it("statusTone maps canonical statuses consistently", () => {
    expect(statusTone("APPROVED")).toBe("success");
    expect(statusTone("RESOLVED")).toBe("success");
    expect(statusTone("PENDING")).toBe("warning");
    expect(statusTone("EXPIRED")).toBe("warning");
    expect(statusTone("SUSPENDED")).toBe("danger");
    expect(statusTone("CANCELLED")).toBe("danger");
    expect(statusTone("AWAITING_CUSTOMER")).toBe("info");
    expect(statusTone("RESPONDED")).toBe("success");
    expect(statusTone("PENDING_ACCEPTANCE")).toBe("warning");
    expect(statusTone("SHORTLISTED")).toBe("warning");
    expect(statusTone("SPAM")).toBe("danger");
    expect(statusTone("DRAFT")).toBe("muted");
    expect(statusTone("something-new")).toBe("muted");
  });

  it("Select pairs with an associated label and is axe-clean", async () => {
    const { container } = render(
      <main>
        <Label htmlFor="reason">Reason</Label>
        <Select id="reason" defaultValue="a">
          <option value="a">Option A</option>
        </Select>
        <StatusBadge status="APPROVED" />
        <Skeleton className="h-4 w-20" />
        <Label htmlFor="notes">Notes</Label>
        <Textarea id="notes" defaultValue="hello" />
      </main>,
    );
    expect(screen.getByLabelText("Reason")).toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).toBeInTheDocument();
    expect(screen.getByText("APPROVED")).toBeInTheDocument();
    const results = await axe.run(container.querySelector("main") ?? container, { resultTypes: ["violations"] });
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

  it("Dialog opens with its title and closes on cancel (Esc)", () => {
    const onClose = vi.fn();
    render(<Dialog open onClose={onClose} title="Delete this?" confirmLabel="Delete" onConfirm={vi.fn()} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Delete this?")).toBeInTheDocument();
    fireEvent(screen.getByRole("dialog"), new Event("cancel"));
    expect(onClose).toHaveBeenCalled();
  });
});
