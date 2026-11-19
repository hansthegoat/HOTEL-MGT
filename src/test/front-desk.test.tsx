import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { addDays, format } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const rpc = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock("@tanstack/react-router", async (orig) => ({
  ...(await orig<typeof import("@tanstack/react-router")>()),
  Link: ({ children, className }: { children: ReactNode; className?: string }) => <a className={className}>{children}</a>,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { toast } from "sonner";
import { TodayView } from "@/features/front-desk/FrontDeskPage";
import { CheckInButton, CheckOutButton, type Reservation } from "@/features/front-desk/FrontDeskActions";
import { OfflineBanner } from "@/components/layout/OfflineBanner";
import type { OperationalUnit } from "@/lib/operations";

const day = (n: number) => format(addDays(new Date(), n), "yyyy-MM-dd");
const res = (o: Partial<Reservation>): Reservation => ({
  id: "r", guestId: "g", guest: "Guest", guestPhone: "", unitId: "u1", unitName: "Room 1", unitType: "Room",
  checkIn: day(0), checkOut: day(1), status: "Confirmed", balance: 0, arrivalTime: "15:00", departureTime: "11:00", ...o,
});
const unit = (id: string, status: OperationalUnit["status"]): OperationalUnit => ({
  id, name: `Room ${id}`, type: "Room", status, context: "", floor: 1, capacity: 2, amenities: [], accessible: false, keys: 2,
});

function wrap(ui: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: 0, networkMode: "always" } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  rpc.mockReset();
  vi.mocked(toast.error).mockClear();
  onlineManager.setOnline(true);
});
afterEach(() => onlineManager.setOnline(true));

describe("TodayView", () => {
  const reservations = [
    res({ id: "a1", guest: "Ama Arriving", unitId: "u1", status: "Confirmed" }),
    res({ id: "a2", guest: "Kofi Notready", unitId: "u2", status: "Confirmed" }),
    res({ id: "l1", guest: "Esi Leaving", unitId: "u3", status: "Checked In", checkIn: day(-2), checkOut: day(0), balance: 350 }),
    res({ id: "l2", guest: "Yaw Late", unitId: "u4", status: "Checked In", checkIn: day(-4), checkOut: day(-1) }),
  ];
  const units = [unit("u1", "Ready"), unit("u2", "Dirty"), unit("u3", "Occupied"), unit("u4", "Occupied")];

  it("shows arriving, leaving, late, owes and Room not ready", () => {
    wrap(<TodayView reservations={reservations} units={units} reservationsLoading={false} loading={false} error={false} onRetry={() => {}} />);
    const arriving = screen.getByRole("region", { name: "Arriving today" });
    expect(within(arriving).getByText("Ama Arriving")).toBeInTheDocument();
    expect(within(arriving).getByRole("button", { name: /Check in Ama/ })).toBeInTheDocument();
    expect(within(arriving).getByText("Kofi Notready")).toBeInTheDocument();
    expect(within(arriving).getByText("Room not ready")).toBeInTheDocument();
    const leaving = screen.getByRole("region", { name: "Leaving today" });
    expect(within(leaving).getByText("Esi Leaving")).toBeInTheDocument();
    expect(within(leaving).getByText(/Owes/)).toHaveTextContent("350");
    expect(within(leaving).getByText("Yaw Late")).toBeInTheDocument();
    expect(within(leaving).getByText(/late, due/i)).toBeInTheDocument();
  });
});

describe("CheckOutButton", () => {
  it("opens the reason dialog instead of checking out when the guest owes money", () => {
    wrap(<CheckOutButton r={res({ status: "Checked In", balance: 200 })} />);
    fireEvent.click(screen.getByRole("button", { name: "Check out" }));
    expect(rpc).not.toHaveBeenCalled();
    expect(screen.getByText("Check out with balance due?")).toBeInTheDocument();
  });

  it("checks out directly when nothing is owed", async () => {
    rpc.mockResolvedValue({ data: { reservation_id: "r", status: "checked_out", changed: true, task_created: true }, error: null });
    wrap(<CheckOutButton r={res({ status: "Checked In", balance: 0 })} />);
    fireEvent.click(screen.getByRole("button", { name: "Check out" }));
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    expect(rpc).toHaveBeenCalledWith("checkout_reservation", { p_reservation_id: "r", p_balance_reason: null, p_balance_note: null });
  });
});

describe("double clicks and failures", () => {
  // Check-in opens the guest-ID step first; the money-safe single-flight lives on its green button
  const openAndFillId = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Check in Guest" }));
    fireEvent.change(await screen.findByLabelText("Ghana Card number"), { target: { value: "GHA 123456789 0" } });
    return screen.getAllByRole("button", { name: "Check in Guest" }).at(-1)!;
  };

  it("runs check-in once however many times it is clicked while pending", async () => {
    let finish: (v: unknown) => void = () => {};
    rpc.mockReturnValue(new Promise((r) => (finish = r)));
    wrap(<CheckInButton r={res({})} />);
    const btn = await openAndFillId();
    fireEvent.click(btn);
    fireEvent.click(btn);
    fireEvent.click(btn);
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    expect(rpc).toHaveBeenCalledWith("check_in_reservation", expect.objectContaining({
      p_reservation_id: "r",
      p_id_type: "ghana_card",
      p_id_number: "GHA-123456789-0",
      p_nationality: "Ghanaian",
    }));
    fireEvent.click(btn);
    await new Promise((r) => setTimeout(r, 30));
    expect(rpc).toHaveBeenCalledTimes(1);
    await act(async () => finish({ data: { changed: true }, error: null }));
  });

  it("does not check in without an ID and says what is missing", async () => {
    wrap(<CheckInButton r={res({})} />);
    fireEvent.click(screen.getByRole("button", { name: "Check in Guest" }));
    await screen.findByLabelText("Ghana Card number");
    fireEvent.click(screen.getAllByRole("button", { name: "Check in Guest" }).at(-1)!);
    expect(rpc).not.toHaveBeenCalled();
    expect(screen.getAllByText("Type the ID number.").length).toBeGreaterThan(0);
  });

  it("does not retry a failed money action and shows a plain message", async () => {
    rpc.mockRejectedValue(new TypeError("Failed to fetch"));
    wrap(<CheckInButton r={res({})} />);
    fireEvent.click(await openAndFillId());
    await vi.waitFor(() => expect(screen.getByText("Couldn't reach the server. Nothing was saved. Try again.")).toBeInTheDocument());
    await new Promise((r) => setTimeout(r, 50));
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe("offline", () => {
  it("shows the banner and disables money buttons with a short reason", () => {
    wrap(
      <>
        <OfflineBanner />
        <CheckInButton r={res({})} />
        <CheckOutButton r={res({ status: "Checked In" })} />
      </>,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    act(() => onlineManager.setOnline(false));
    expect(screen.getByRole("alert")).toHaveTextContent("No internet. Nothing is saved until it's back.");
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(2);
    for (const b of buttons) {
      expect(b).toBeDisabled();
      expect(b).toHaveTextContent("No internet");
    }
    fireEvent.click(buttons[0]!);
    expect(rpc).not.toHaveBeenCalled();
    act(() => onlineManager.setOnline(true));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByRole("button")[0]).toBeEnabled();
  });
});
