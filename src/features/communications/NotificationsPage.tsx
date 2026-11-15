import { useState } from "react";
import { Mail, Save, Send } from "lucide-react";
import { getStaff } from "@/lib/auth";
import { api } from "@/lib/mock-data";
import {
  mergeTags,
  mergeValues,
  smsCount,
  type MessageTemplate,
  type Automation,
  type Outbound,
} from "@/lib/hospitality";
import { useCommunications, useHospitalityAction } from "@/features/guests/use-hospitality";
import { MessagePreview, RenderedCopy } from "./MessagePreview";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorAlert } from "@/components/shared/ErrorAlert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Section,
  Segments,
  Field,
  DataTable,
  LoadingState,
  OperationalPill,
} from "@/components/operations/Primitives";
import { SettingsBreadcrumb } from "@/components/settings/Primitives";
import { formatDate } from "@/lib/utils";
export function NotificationsPage() {
  const q = useCommunications();
  const [tab, setTab] = useState("Templates"),
    [selected, setSelected] = useState<MessageTemplate>(),
    [detail, setDetail] = useState<Outbound>(),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState("All"),
    [channel, setChannel] = useState("All");
  return (
    <>
      <SettingsBreadcrumb title="Notifications" />
      <PageHeader title="Guest communications" subtitle="Templates, delivery rules and outbox" />
      <div className="mb-6 overflow-x-auto">
        <Segments values={["Templates", "Automation", "Outbox"]} value={tab} onChange={setTab} />
      </div>
      {q.isPending ? (
        <LoadingState view="Table" />
      ) : q.isError ? (
        <ErrorAlert message={q.error.message} onRetry={() => q.refetch()} />
      ) : (
        q.data && (
          <>
            {tab === "Templates" &&
              (q.data.templates.length ? (
                <DataTable headers={["Template", "Channels", ""]}>
                  {q.data.templates.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <Mail className="mr-2 inline size-4 text-muted-foreground" />
                        {t.name}
                      </td>
                      <td>Email · SMS</td>
                      <td>
                        <Button variant="ghost" onClick={() => setSelected(structuredClone(t))}>
                          {getStaff().role === "Owner" ? "Edit" : "View"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </DataTable>
              ) : (
                <EmptyState icon={Mail} title="No templates" />
              ))}
            {tab === "Automation" && <RulesEditor rules={q.data.rules} />}{" "}
            {tab === "Outbox" && (
              <>
                <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_160px_160px]">
                  <Input
                    aria-label="Search messages"
                    placeholder="Recipient, template or reservation"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  <select
                    aria-label="Delivery status"
                    className="h-11 rounded-md border bg-card px-3"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    {["All", "Delivered", "Sent", "Simulated", "Failed"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Message channel"
                    className="h-11 rounded-md border bg-card px-3"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value)}
                  >
                    {["All", "Email", "SMS"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
                {q.data.outbox.filter(
                  (m) =>
                    (status === "All" || m.status === status) &&
                    (channel === "All" || m.channel === channel) &&
                    `${m.recipient} ${m.template} ${m.reservationId}`
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                ).length ? (
                  <DataTable
                    headers={["Recipient", "Channel", "Template", "Status", "Dispatched", ""]}
                  >
                    {q.data.outbox
                      .filter(
                        (m) =>
                          (status === "All" || m.status === status) &&
                          (channel === "All" || m.channel === channel) &&
                          `${m.recipient} ${m.template} ${m.reservationId}`
                            .toLowerCase()
                            .includes(search.toLowerCase()),
                      )
                      .map((m) => (
                        <tr key={m.id}>
                          <td>{m.recipient}</td>
                          <td>{m.channel}</td>
                          <td>{m.template}</td>
                          <td>
                            <OperationalPill status={m.status} />
                          </td>
                          <td className="num">
                            {formatDate(new Date(m.at))} ·{" "}
                            {new Date(m.at).toLocaleTimeString("en-GB", {
                              timeZone: "Africa/Accra",
                            })}
                          </td>
                          <td>
                            <Button variant="ghost" onClick={() => setDetail(m)}>
                              View
                            </Button>
                          </td>
                        </tr>
                      ))}
                  </DataTable>
                ) : (
                  <EmptyState icon={Mail} title="No matching messages" />
                )}
              </>
            )}
          </>
        )
      )}
      {selected && <TemplateEditor template={selected} onClose={() => setSelected(undefined)} />}
      <Sheet open={!!detail} onOpenChange={(o) => !o && setDetail(undefined)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-[600px]">
          <SheetHeader>
            <SheetTitle>{detail?.template}</SheetTitle>
            <SheetDescription>
              {detail?.recipient} · {detail?.channel} · {detail?.status}
            </SheetDescription>
          </SheetHeader>
          {detail && (
            <>
              <Section title={detail.subject || "SMS"}>
                <RenderedCopy body={detail.body} />
              </Section>
              <Section title="Dispatch">
                <p className="num">
                  {formatDate(new Date(detail.at))} ·{" "}
                  {new Date(detail.at).toLocaleTimeString("en-GB")}
                </p>
                <p>Reservation {detail.reservationId}</p>
                {detail.error && <p className="text-danger">{detail.error}</p>}
              </Section>
              <Section title="Resolved merge tags">
                <dl className="space-y-3">
                  {Object.entries(detail.values).map(([key, value]) => (
                    <div key={key}>
                      <dt className="font-mono text-xs text-muted-foreground">{key}</dt>
                      <dd className="num break-all text-sm">{value}</dd>
                    </div>
                  ))}
                </dl>
              </Section>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
function RulesEditor({ rules }: { rules: Automation[] }) {
  const [draft, setDraft] = useState(() => structuredClone(rules)),
    [saved, setSaved] = useState(false);
  const a = useHospitalityAction();
  const owner = getStaff().role === "Owner";
  const q = useCommunications();
  return (
    <Section title="Delivery triggers">
      <div className="space-y-4">
        {draft.map((r, i) => (
          <div
            className="grid items-center gap-3 border-b border-border pb-4 sm:grid-cols-[1fr_180px_auto_auto]"
            key={r.event}
          >
            <span>{r.event}</span>
            <select
              aria-label={`${r.event} template`}
              className="h-11 rounded-md border bg-card px-3"
              disabled={!owner}
              value={r.templateId}
              onChange={(e) => {
                setDraft(draft.map((v, j) => (j === i ? { ...v, templateId: e.target.value } : v)));
                setSaved(false);
              }}
            >
              {q.data?.templates.map((t) => (
                <option value={t.id} key={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            {(["email", "sms"] as const).map((c) => (
              <label className="flex items-center gap-2 text-xs" key={c}>
                <Switch
                  aria-label={`${r.event} ${c}`}
                  disabled={!owner}
                  checked={r[c]}
                  onCheckedChange={(v) => {
                    setDraft(draft.map((r, j) => (i === j ? { ...r, [c]: v } : r)));
                    setSaved(false);
                  }}
                />
                {c === "email" ? "Email" : "SMS"}
              </label>
            ))}
          </div>
        ))}
      </div>
      {owner && (
        <Button
          className="mt-4"
          disabled={a.isPending}
          onClick={() =>
            a.mutate(() => api.hospitality.saveRules(draft, getStaff().role), {
              onSuccess: () => setSaved(true),
            })
          }
        >
          <Save />
          {a.isPending ? "Saving…" : "Save rules"}
        </Button>
      )}
      {saved && (
        <p role="status" className="mt-3 text-success">
          Rules saved · audit recorded
        </p>
      )}
      {a.isError && (
        <p role="alert" className="mt-3 text-danger">
          {a.error.message}
        </p>
      )}
    </Section>
  );
}
function TemplateEditor({ template, onClose }: { template: MessageTemplate; onClose: () => void }) {
  const [draft, setDraft] = useState(template),
    [channel, setChannel] = useState("Email"),
    [mode, setMode] = useState("Desktop Email"),
    [test, setTest] = useState(false),
    [recipient, setRecipient] = useState("test@example.com"),
    [saved, setSaved] = useState(false);
  const a = useHospitalityAction(),
    send = useHospitalityAction();
  const owner = getStaff().role === "Owner";
  const values = mergeValues("r11", typeof window === "undefined" ? "" : window.location.origin);
  const sms = smsCount(draft.sms);
  const update = (key: keyof MessageTemplate, value: string) => {
    setDraft({ ...draft, [key]: value });
    setSaved(false);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[1100px]">
        <DialogHeader>
          <DialogTitle>{draft.name}</DialogTitle>
          <DialogDescription>Email and SMS · simulated delivery only</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-8 lg:grid-cols-2">
          <div className="min-w-0 space-y-4">
            <Segments values={["Email", "SMS"]} value={channel} onChange={setChannel} />
            {channel === "Email" && (
              <>
                <Field label="Subject">
                  <Input
                    value={draft.subject}
                    disabled={!owner}
                    onChange={(e) => update("subject", e.target.value)}
                  />
                </Field>
                <Field label="Preview text">
                  <Input
                    value={draft.preview}
                    disabled={!owner}
                    onChange={(e) => update("preview", e.target.value)}
                  />
                </Field>
              </>
            )}
            <div className="flex flex-wrap gap-1">
              {mergeTags.map((tag) => (
                <Button
                  key={tag}
                  size="sm"
                  variant="ghost"
                  disabled={!owner}
                  className="max-w-full font-mono text-xs"
                  onClick={() => {
                    const el = document.getElementById(
                      "template-body",
                    ) as HTMLTextAreaElement | null;
                    const key = channel === "Email" ? "body" : "sms";
                    const pos = el?.selectionStart ?? draft[key].length;
                    update(key, draft[key].slice(0, pos) + `{{${tag}}}` + draft[key].slice(pos));
                  }}
                >{`{{${tag}}}`}</Button>
              ))}
            </div>
            <Field label={channel === "Email" ? "Email body (Markdown)" : "SMS body"}>
              <Textarea
                id="template-body"
                className="min-h-64"
                disabled={!owner}
                value={channel === "Email" ? draft.body : draft.sms}
                onChange={(e) => update(channel === "Email" ? "body" : "sms", e.target.value)}
              />
            </Field>
            {channel === "SMS" && (
              <p className="num text-xs text-muted-foreground">
                {sms.characters} characters · {sms.units} encoding units · {sms.encoding} ·{" "}
                {sms.parts} {sms.parts === 1 ? "part" : "parts"} (draft)
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {owner && (
                <Button
                  disabled={a.isPending}
                  onClick={() =>
                    a.mutate(() => api.hospitality.saveTemplate(draft, getStaff().role), {
                      onSuccess: () => setSaved(true),
                    })
                  }
                >
                  <Save />
                  {a.isPending ? "Saving…" : "Save template"}
                </Button>
              )}
              <Button
                variant="outline"
                disabled={!owner}
                onClick={() => {
                  setTest(true);
                  send.reset();
                }}
              >
                <Send />
                Test send
              </Button>
            </div>
            {saved && (
              <p role="status" className="text-success">
                Template saved · audit recorded
              </p>
            )}
            {a.isError && (
              <p role="alert" className="text-danger">
                {a.error.message}
              </p>
            )}
          </div>
          <div className="min-w-0">
            <div className="mb-4 overflow-x-auto">
              <Segments
                values={["Desktop Email", "Mobile Email", "SMS"]}
                value={mode}
                onChange={setMode}
              />
            </div>
            <MessagePreview template={draft} values={values} mode={mode} />
            {mode === "SMS" && (
              <p className="num mt-3 text-xs text-muted-foreground">
                {(() => {
                  try {
                    const rendered = draft.sms.replace(
                      /{{\s*([a-z_]+)\s*}}/g,
                      (_, k: string) => values[k] ?? "",
                    );
                    const c = smsCount(rendered);
                    return `${c.units} units · ${c.encoding} · ${c.parts} parts after merge`;
                  } catch {
                    return "";
                  }
                })()}
              </p>
            )}
          </div>
        </div>
        <Dialog open={test} onOpenChange={setTest}>
          <DialogContent className="max-h-[80dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Test message</DialogTitle>
              <DialogDescription>
                Uses the saved template · no actual message is sent
              </DialogDescription>
            </DialogHeader>
            <Field label="Test recipient">
              <Input
                type={channel === "Email" ? "email" : "tel"}
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
              />
            </Field>
            <MessagePreview
              template={draft}
              values={values}
              mode={channel === "SMS" ? "SMS" : "Mobile Email"}
            />
            <Button
              disabled={send.isPending}
              onClick={() =>
                send.mutate(() =>
                  api.hospitality.send(
                    {
                      reservationId: "r11",
                      templateId: draft.id,
                      channel: channel === "SMS" ? "SMS" : "Email",
                      recipient,
                      origin: window.location.origin,
                    },
                    getStaff().role,
                  ),
                )
              }
            >
              {send.isPending ? "Simulating…" : "Simulate test send"}
            </Button>
            {send.isSuccess && (
              <p role="status" className="text-success">
                Test message simulated · outbox updated
              </p>
            )}
            {send.isError && (
              <p role="alert" className="text-danger">
                {send.error.message}
              </p>
            )}
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}
