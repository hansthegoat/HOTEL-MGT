import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/shared/PageHeader";
import { Section } from "@/components/operations/Primitives";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Circle, Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import { getTodayAudit, updateAuditStatus, executeAuditCharges, type AuditStatus } from "@/lib/api/night-audit";

export const Route = createFileRoute("/_shell/night-audit")({ component: NightAuditPage });

const STEPS = [
  "Snapshot current folio states",
  "Post nightly room charges",
  "Post recurring extras",
  "Process no-shows",
  "Flag overdue stays",
  "Update housekeeping tasks",
  "Freeze business day",
  "Generate daily flash report",
  "Prepare reconciliation",
  "Record audit trail"
];

function NightAuditPage() {
  const queryClient = useQueryClient();
  const [currentStep, setCurrentStep] = useState(0);
  const [auditResult, setAuditResult] = useState<{ charges_posted: number, total_revenue: number } | null>(null);

  // 1. Fetch the real audit state from Supabase
  const { data: audit, isLoading, isError } = useQuery({
    queryKey: ["night-audit", "today"],
    queryFn: getTodayAudit,
  });

  // 2. Mutation to update status in Supabase
  const mutation = useMutation({
    mutationFn: (newStatus: AuditStatus) => updateAuditStatus(audit!.id, newStatus),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["night-audit", "today"] });
    },
  });

  const { mutate, isPending } = mutation;

  // 3. Simulate the step-by-step process if status is "running"
  useEffect(() => {
    if (audit?.status !== "running" || isPending) return undefined;
    if (currentStep < STEPS.length) {
      const timer = setTimeout(() => {
        setCurrentStep((s) => s + 1);
      }, 500); // 500ms per step
      return () => clearTimeout(timer);
    }
    mutate("closed", {
      onSuccess: () => toast.success("Night audit completed successfully."),
    });
    return undefined;
  }, [audit?.status, currentStep, isPending, mutate]);

  const handleRun = () => {
    setCurrentStep(0);
    setAuditResult(null);
    
    // 1. Set status to running in the UI
    mutation.mutate("running", {
      onSuccess: async () => {
        // 2. Execute the real database charges
        try {
          const result = await executeAuditCharges();
          setAuditResult(result);
          // The useEffect above will handle the animation and closing the day
        } catch (err: any) {
          toast.error("Failed to post charges", { description: err.message });
        }
      }
    });
  };

  if (isLoading) return <div className="p-8 text-center text-muted-foreground">Loading audit state...</div>;
  if (isError || !audit) return <div className="p-8 text-center text-danger">Failed to load audit.</div>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader 
        title="Night Audit" 
        subtitle={`Daily financial and operational close for ${audit.business_date}.`} 
      />

      {/* Status Card */}
      <div className="rounded-lg border border-border bg-card p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-medium capitalize">
              Audit {audit.status}
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              {audit.status === "scheduled" && "Auto-runs at 03:00. You can run it manually now."}
              {audit.status === "running" && "Do not close this window. Processing transactions."}
              {audit.status === "closed" && `Completed at ${new Date(audit.closed_at).toLocaleTimeString()}.`}
            </p>
            {auditResult && audit.status === "closed" && (
              <div className="mt-3 text-sm text-success font-medium">
                Successfully posted {auditResult.charges_posted} room charges totaling GHS {auditResult.total_revenue.toFixed(2)}.
              </div>
            )}
          </div>
          {audit.status === "scheduled" && (
            <Button onClick={handleRun} className="gap-2" disabled={mutation.isPending}>
              <Play className="size-4" /> Run Audit Now
            </Button>
          )}
          {audit.status === "running" && <Loader2 className="size-6 animate-spin text-accent" />}
          {audit.status === "closed" && <CheckCircle2 className="size-8 text-success" />}
        </div>
      </div>

      {/* Stepper */}
      <Section title="Audit Steps">
        <div className="space-y-4 mt-4">
          {STEPS.map((step, i) => {
            const isDone = audit.status === "closed" || (audit.status === "running" && i < currentStep);
            const isCurrent = audit.status === "running" && i === currentStep;
            
            return (
              <div key={step} className="flex items-center gap-3">
                {isDone ? (
                  <CheckCircle2 className="size-5 text-success" />
                ) : isCurrent ? (
                  <Loader2 className="size-5 animate-spin text-accent" />
                ) : (
                  <Circle className="size-5 text-muted" />
                )}
                <span className={`text-sm ${isDone ? "text-muted-foreground line-through" : isCurrent ? "font-medium" : ""}`}>
                  {step}
                </span>
              </div>
            );
          })}
        </div>
      </Section>
    </div>
  );
}