import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { BedDouble, CalendarPlus, ChevronDown, ConciergeBell, CreditCard, DoorOpen, Inbox, LogIn, Search, TriangleAlert, Wallet } from "lucide-react";
import { Panel, QuickAction, RoomStatusRing, StatCard, WelcomeBanner } from "@/components/dashboard/Dashboard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/shared/Skeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { BrandMark } from "@/components/shared/Wordmark";
import { OPENING, RoomOpening, StateTag, StateWord, type OpeningState } from "@/components/shared/RoomOpening";
import { SeenMark } from "@/components/shared/Changed";
import { TextSwap } from "@/components/motion/TextSwap";
import { useShake } from "@/components/motion/useShake";
import { cn } from "@/lib/utils";

const STATES = Object.keys(OPENING) as OpeningState[];

function Block({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="border-t border-border pt-7 pb-10">
      <h2 className="font-display text-[22px] font-bold">{title}</h2>
      {note && <p className="mt-1 max-w-[65ch] text-[14px] text-muted-foreground">{note}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

const swatches: [string, string, string][] = [
  ["Limestone", "var(--limestone)", "Page ground"],
  ["White", "#ffffff", "Work surfaces"],
  ["Navy", "var(--shell)", "Sidebar, phone header"],
  ["Green", "var(--verd)", "Go: buttons, ready, paid"],
  ["Gold", "var(--ochre)", "You are here, just changed"],
  ["Gold ink", "var(--ochre-ink)", "Work-to-do words"],
  ["Guest blue", "var(--guest)", "A guest is in"],
  ["Fault red", "var(--danger)", "Problems only"],
  ["Purple", "var(--sand)", "Waiting for a check"],
  ["Ink", "var(--foreground)", "Text"],
];

/** Every building block of the Breeze block system in one place, for review before screens change. */
export function KitchenSink() {
  const [demo, setDemo] = useState<OpeningState>("dirty");
  const [rows, setRows] = useState([
    { room: "103", guest: "Kofi Mensah", status: "Room ready", changed: true },
    { room: "202", guest: "Yaw Darko", status: "Room ready", changed: false },
    { room: "Apt A", guest: "Abena Owusu", status: "Being cleaned", changed: false },
  ]);
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState("");
  const [formRef, shake] = useShake<HTMLDivElement>();
  const [readback, setReadback] = useState(false);

  return (
    <div className="pb-16">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-7">
        <div>
          <h1 className="font-display text-[38px] leading-none font-extrabold tracking-[-0.025em]">Design system</h1>
          <p className="mt-2 max-w-[60ch] text-[15px] text-muted-foreground">
            Navy and gold: every colour, type size, control and motion the staff app will use. Sample data only.
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-xl bg-card p-3 pr-4 shadow-sm ring-1 ring-border">
          <BrandMark className="size-11" />
          <div className="text-[13px] leading-tight">
            <b className="block text-[14px]">The logo stays as it is</b>
            <span className="text-muted-foreground">Maroon appears only here</span>
          </div>
        </div>
      </header>

      <Block title="Overview, as owner and manager will see it" note="Laid out like the reference: welcome banner, the day's numbers, room status, quick actions and recent bookings. The photo is a stand-in until real photos of the inn arrive.">
        <div className="grid gap-5">
          <WelcomeBanner name="Esi" line="Here's what's happening at Megalos Charis Inn today." />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard icon={BedDouble} tone="green" value="8 of 12" label="Rooms taken tonight" note="4 free to sell" noteTone="good" />
            <StatCard icon={ConciergeBell} tone="blue" value="3 · 3" label="Arriving · leaving" note="1 guest is late leaving" noteTone="bad" />
            <StatCard icon={Wallet} tone="gold" value="GH₵ 2,450" label="Taken today" note="MoMo 1,800 · cash 650" />
            <StatCard icon={CreditCard} tone="red" value="GH₵ 950" label="Still owed" note="2 guests" noteTone="bad" />
          </div>
          <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
            <Panel title="Recent bookings" icon={CalendarPlus} action={<Button variant="link">View all</Button>}>
              <div className="overflow-hidden rounded-xl ring-1 ring-border">
                <div className="grid grid-cols-[1.4fr_1fr_0.8fr_112px] gap-3 bg-hover px-4 py-2.5 text-[13px] font-semibold text-muted-foreground">
                  <span>Guest</span><span>Room</span><span>Arrives</span><span className="text-right">Status</span>
                </div>
                {[
                  ["Ama Serwaa", "Room 302", "18 Nov", "In", "guest"],
                  ["Kofi Mensah", "Room 103", "19 Nov", "Booked", "ready"],
                  ["Abena Owusu", "Apt A", "19 Nov", "Booked", "ready"],
                ].map(([g, r, d, st, tone]) => (
                  <div key={g} className="grid grid-cols-[1.4fr_1fr_0.8fr_112px] items-center gap-3 border-t border-border px-4 py-3 text-[15px]">
                    <b className="font-semibold">{g}</b><span>{r}</span><span className="num">{d}</span>
                    <span className={cn("justify-self-end rounded-full px-2.5 py-1 text-[12.5px] font-bold", tone === "guest" ? "bg-[#e7ecfc] text-[var(--guest)]" : "bg-[#e3f4ec] text-[var(--verd)]")}>{st === "In" ? "Checked in" : st}</span>
                  </div>
                ))}
              </div>
            </Panel>
            <div className="grid gap-5">
              <Panel title="Room status" icon={BedDouble}>
                <RoomStatusRing counts={{ guest: 8, ready: 2, dirty: 1, blocked: 1 }} />
              </Panel>
            </div>
          </div>
          <Panel title="Quick actions">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <QuickAction icon={CalendarPlus} tone="gold" label="New booking" to="/reservations" />
              <QuickAction icon={DoorOpen} tone="purple" label="Walk-in" to="/reservations" />
              <QuickAction icon={Wallet} tone="green" label="Take payment" to="/finance/payments" />
              <QuickAction icon={TriangleAlert} tone="blue" label="Report a fault" to="/maintenance/new" />
            </div>
          </Panel>
        </div>
      </Block>

      <Block title="Colour" note="Each colour has one job. Problems are the only red; ochre marks where you are and what just changed.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {swatches.map(([name, value, job]) => (
            <div key={name} className="overflow-hidden rounded-xl bg-card ring-1 ring-border">
              <div className="h-16 border-b border-border" style={{ background: value }} />
              <div className="px-3 py-2.5">
                <b className="block text-[14px]">{name}</b>
                <span className="text-[12.5px] text-muted-foreground">{job}</span>
              </div>
            </div>
          ))}
        </div>
      </Block>

      <Block title="Type" note="Archivo throughout. The wide cut carries page titles and room numbers; every amount uses even-width figures.">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl bg-card p-5 ring-1 ring-border">
            <p className="font-display text-[38px] leading-none font-extrabold tracking-[-0.025em]">Today</p>
            <p className="font-display text-[22px] font-bold">Arriving today</p>
            <p className="font-display num text-[26px] font-extrabold">Room 302</p>
            <p className="text-[15px]">Body text: Abena arrives at 18:00 for four nights.</p>
            <p className="text-[13px] text-muted-foreground">Small text: Room Apt A · 4 nights</p>
          </div>
          <div className="space-y-2 rounded-xl bg-card p-5 ring-1 ring-border">
            <p className="text-[13.5px] font-semibold text-muted-foreground">Money is always large and even-width</p>
            <p className="font-display num text-[46px] leading-none font-extrabold tracking-[-0.02em]">GH₵ 1,350.00</p>
            <p className="num text-[16px] font-bold text-danger">Owes GH₵ 600</p>
            <p className="num text-[15px]">GH₵ 111.11 · GH₵ 999.99 · GH₵ 450.00</p>
          </div>
        </div>
      </Block>

      <Block
        title="Room openings"
        note="The signature. Every room is an opening in a breeze-block wall; its fill shows the state. Tap a state below to watch the opening fill or empty."
      >
        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {STATES.map((s) => (
              <div key={s} className="flex items-center gap-3 rounded-xl bg-card p-3 ring-1 ring-border">
                <RoomOpening state={s} size={52} />
                <div>
                  <StateWord state={s} className="text-[14px]" />
                  <p className="text-[13px] text-muted-foreground">{OPENING[s].meaning}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-xl bg-card p-4 ring-1 ring-border">
            <div className="flex items-center gap-4">
              <RoomOpening state={demo} size={84} />
              <div>
                <p className="font-display num text-[30px] leading-none font-extrabold">204</p>
                <StateWord state={demo} className="text-[15px]" />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {STATES.map((s) => (
                <Button key={s} size="sm" variant={s === demo ? "default" : "outline"} onClick={() => setDemo(s)}>
                  {OPENING[s].word}
                </Button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
          {STATES.map((s) => (
            <StateTag key={s} state={s} />
          ))}
        </div>
      </Block>

      <Block title="Just changed, until Seen" note="When something changes while a screen is open, it stays marked until someone taps Seen. Nothing is missed at a busy desk.">
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-border">
          {rows.map((r, i) => (
            <div
              key={r.room}
              className={cn("change-fade flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border px-4 py-3 first:border-t-0", r.changed && "changed")}
            >
              <span className="font-display num w-20 whitespace-nowrap text-[22px] font-extrabold">{r.room}</span>
              <span className="min-w-36 flex-1">
                <b className="block text-[15px]">{r.guest}</b>
                <span className="text-[13px] text-muted-foreground">{r.status}</span>
              </span>
              {r.changed && <SeenMark onSeen={() => setRows((x) => x.map((y, j) => (j === i ? { ...y, changed: false } : y)))} />}
              <Button size="sm">
                <LogIn className="size-4" /> Check in
              </Button>
            </div>
          ))}
        </div>
        <Button
          variant="outline"
          className="mt-3"
          onClick={() => setRows((x) => x.map((y) => (y.room === "Apt A" ? { ...y, status: "Room ready", changed: true } : y)))}
        >
          Pretend Apt A just became ready
        </Button>
      </Block>

      <Block title="Buttons" note="Green means go. One green button per row or card. Buttons press in slightly when tapped; busy labels change smoothly.">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Check in Kofi</Button>
          <Button variant="outline">Guest bill</Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="destructive">Mark as fault</Button>
          <Button disabled>Not ready</Button>
          <Button
            onClick={() => {
              setBusy(true);
              setTimeout(() => setBusy(false), 1600);
            }}
          >
            <TextSwap>{busy ? "Checking in…" : "Try a busy button"}</TextSwap>
          </Button>
          <Button variant="link">All bookings</Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button size="lg">Large: phone actions</Button>
          <Button size="sm">Small: table rows</Button>
        </div>
      </Block>

      <Block title="Forms" note="Tap, don't type, wherever a choice will do. Wrong input shakes and says what to fix.">
        <div className="grid max-w-3xl gap-5 md:grid-cols-2">
          <label className="grid gap-1.5 text-[14px] font-semibold">
            Guest name
            <Input placeholder="e.g. Abena Owusu" />
          </label>
          <label className="grid gap-1.5 text-[14px] font-semibold">
            Room
            <Select defaultValue="202">
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["103", "202", "Apt B"].map((r) => (
                  <SelectItem key={r} value={r}>
                    Room {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <div className="grid gap-2 text-[14px]">
            <span className="font-semibold">Paid by</span>
            <RadioGroup defaultValue="momo" className="grid gap-2">
              {(
                [
                  ["momo", "Mobile money"],
                  ["card", "Card"],
                  ["cash", "Cash"],
                ] as const
              ).map(([v, l]) => (
                <label key={v} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg bg-card px-3 ring-1 ring-border">
                  <RadioGroupItem value={v} /> {l}
                </label>
              ))}
            </RadioGroup>
          </div>
          <div className="grid content-start gap-3 text-[14px]">
            <label className="flex items-center gap-3">
              <Checkbox defaultChecked /> Towels changed
            </label>
            <label className="flex items-center gap-3">
              <Switch defaultChecked /> Send the guest an SMS
            </label>
            <label className="grid gap-1.5 font-semibold">
              Note
              <Textarea placeholder="Anything the next shift should know" />
            </label>
          </div>
          <div ref={formRef} className="grid gap-1.5 text-[14px] font-semibold md:col-span-2 md:max-w-sm">
            Six-digit code
            <div className="flex gap-2">
              <Input
                inputMode="numeric"
                value={pin}
                aria-invalid={pin.length > 0 && pin !== "123456"}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="num tracking-[0.3em]"
              />
              <Button variant="outline" onClick={() => (pin === "123456" ? toast.success("Code accepted") : shake())}>
                Check
              </Button>
            </div>
            <span className="text-[13px] font-normal text-muted-foreground">Try a wrong code to see the shake.</span>
          </div>
        </div>
      </Block>

      <Block title="Menus, tabs and hints" note="Menus grow from the button that opened them. Hints appear after a short pause, then instantly on neighbours.">
        <div className="flex flex-wrap items-center gap-4">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">
                More actions <ChevronDown className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem>Change dates</DropdownMenuItem>
              <DropdownMenuItem>Move room</DropdownMenuItem>
              <DropdownMenuItem className="text-danger">Cancel booking</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {["Search", "Guests", "Rooms"].map((t) => (
            <Tooltip key={t}>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t}>
                  <Search />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t}</TooltipContent>
            </Tooltip>
          ))}
          <Tabs defaultValue="today" className="min-w-72">
            <TabsList>
              <TabsTrigger value="today">Today</TabsTrigger>
              <TabsTrigger value="week">This week</TabsTrigger>
              <TabsTrigger value="all">All</TabsTrigger>
            </TabsList>
            <TabsContent value="today" className="text-[13px] text-muted-foreground">
              Showing today
            </TabsContent>
          </Tabs>
        </div>
      </Block>

      <Block title="Money read-back" note="Before any money is recorded, the amount fills the screen with the guest's name, the method and the reference.">
        <Button onClick={() => setReadback(true)}>Open the read-back</Button>
        <Dialog open={readback} onOpenChange={setReadback}>
          <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[470px]">
            <DialogHeader className="px-6 pt-6">
              <DialogTitle className="font-display text-[22px] font-bold">Record this payment?</DialogTitle>
              <DialogDescription>Read every line to the guest before you press yes.</DialogDescription>
            </DialogHeader>
            <div className="surface-brand mx-6 mt-5 flex items-center gap-4 rounded-xl px-5 py-4">
              <RoomOpening state="ready" size={52} />
              <div>
                <span className="block text-[13.5px] font-semibold text-muted-foreground">Money received</span>
                <span className="font-display num text-[44px] leading-tight font-extrabold tracking-[-0.02em]">GH₵ 350.00</span>
              </div>
            </div>
            <dl className="mx-6 mt-3 grid grid-cols-[auto_1fr] text-[15px]">
              {[
                ["From", "Efua Asante · Room 201"],
                ["Paid by", "MTN Mobile Money"],
                ["Reference", "7731 0042"],
              ].map(([k, v], i) => (
                <div key={k} className={cn("contents", i > 0 && "[&>*]:border-t [&>*]:border-border")}>
                  <dt className="py-2.5 pr-5 text-muted-foreground">{k}</dt>
                  <dd className="num py-2.5 font-bold">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="grid grid-cols-[1fr_1.6fr] gap-2.5 p-6">
              <Button size="lg" variant="outline" onClick={() => setReadback(false)}>
                Go back
              </Button>
              <Button
                size="lg"
                onClick={() => {
                  setReadback(false);
                  toast.success("GH₵ 350.00 recorded", { description: "Efua Asante · Room 201" });
                }}
              >
                Yes, record GH₵ 350.00
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </Block>

      <Block title="Messages" note="Short, plain, and they say what happened. On phones they sit above the tab bar.">
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => toast.success("Kofi Mensah checked in", { description: "Room 103" })}>
            Show a success
          </Button>
          <Button
            variant="outline"
            onClick={() => toast.error("Couldn't reach the server", { description: "Nothing was saved. Try again." })}
          >
            Show an error
          </Button>
        </div>
      </Block>

      <Block title="Loading, empty and error" note="Every list has all three, in the same calm style.">
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-2 rounded-xl bg-card p-4 ring-1 ring-border">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-10 w-full" />
          </div>
          <div className="rounded-xl bg-card ring-1 ring-border">
            <EmptyState icon={Inbox} title="Nobody else is arriving today." />
          </div>
          <div className="rounded-xl bg-card p-4 ring-1 ring-border">
            <ErrorAlert message="Today's rooms could not be loaded." onRetry={() => toast("Trying again…")} />
          </div>
        </div>
      </Block>
    </div>
  );
}
