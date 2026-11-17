import ReactMarkdown from "react-markdown";
import { renderTemplate, type MessageTemplate, type MergeValues } from "@/lib/hospitality";
export function MessagePreview({
  template,
  values,
  mode,
}: {
  template: MessageTemplate;
  values: MergeValues;
  mode: string;
}) {
  let body = "",
    subject = "",
    error = "";
  try {
    body = renderTemplate(mode === "SMS" ? template.sms : template.body, values);
    subject = renderTemplate(template.subject, values);
  } catch (e) {
    error = e instanceof Error ? e.message : "Preview unavailable";
  }
  return (
    <div
      className={
        mode === "Mobile Email"
          ? "mx-auto max-w-[360px]"
          : mode === "SMS"
            ? "mx-auto max-w-[320px]"
            : "w-full"
      }
    >
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : mode === "SMS" ? (
        <div className="rounded-lg border border-border bg-hover p-5 whitespace-pre-wrap break-words">
          {body}
        </div>
      ) : (
        <article className="overflow-hidden rounded-md border border-border bg-card">
          <header className="border-b border-border p-6">
            <p className="font-serif text-3xl">Megalos Charis Inn</p>
            <p className="mt-2 text-xs text-muted-foreground">
              {renderTemplate(template.preview, values)}
            </p>
          </header>
          <div className="p-6">
            <h3 className="mb-6 font-medium break-words">{subject}</h3>
            <RenderedCopy body={body} />
          </div>
          <footer className="border-t border-border p-6 text-xs text-muted-foreground">
            Megalos Charis Inn · Accra, Ghana
            <br />
            {values["property_phone"]}
          </footer>
        </article>
      )}
    </div>
  );
}
export function RenderedCopy({ body }: { body: string }) {
  return (
    <div className="space-y-3 break-words text-sm [&_a]:text-accent [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5">
      <ReactMarkdown>{body}</ReactMarkdown>
    </div>
  );
}
