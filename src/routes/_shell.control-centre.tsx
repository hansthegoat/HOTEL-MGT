import type { ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared/PageHeader";
import { Section } from "@/components/operations/Primitives";
import { ShieldAlert, ShieldCheck, AlertTriangle, CreditCard, Building2 } from "lucide-react";

export const Route = createFileRoute("/_shell/control-centre")({ component: ControlCentrePage });

function ControlCentrePage() {
  const anomalies = [
    {
      id: 1,
      title: "Phantom Occupancy Detected",
      description: "Reservation SC-2411-FA is Checked In, but the payment is still Pending Verification.",
      severity: "High",
      time: "12m ago",
    },
    {
      id: 2,
      title: "Blocked Unit Occupied",
      description: "Unit Studio 301 (Out of Service for AC repair) has a check-in recorded today.",
      severity: "High",
      time: "1h ago",
    },
    {
      id: 3,
      title: "Approval Overdue",
      description: "A refund approval for GHS 1,500 has been waiting for Owner action for 18 hours.",
      severity: "Medium",
      time: "18h ago",
    }
  ];

  return (
    <div className="space-y-6">
      <PageHeader 
        title="Control Centre" 
        subtitle="Owner integrity dashboard and exception review." 
      />

      {/* 4 Status Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatusCard 
          title="Payment Integrity" 
          status="Critical" 
          count="1 Issue" 
          icon={<CreditCard className="size-5 text-danger" />} 
        />
        <StatusCard 
          title="Occupancy Integrity" 
          status="Critical" 
          count="1 Issue" 
          icon={<Building2 className="size-5 text-danger" />} 
        />
        <StatusCard 
          title="Approval Discipline" 
          status="Warning" 
          count="1 Overdue" 
          icon={<AlertTriangle className="size-5 text-warning" />} 
        />
        <StatusCard 
          title="Business Day" 
          status="Healthy" 
          count="All clear" 
          icon={<ShieldCheck className="size-5 text-success" />} 
        />
      </div>

      {/* Exceptions List */}
      <Section title="Open Exceptions">
        <div className="space-y-4 mt-4">
          {anomalies.map((a) => (
            <div key={a.id} className="flex items-start gap-4 rounded-lg border border-border bg-card p-4 shadow-sm">
              <div className="mt-0.5">
                <ShieldAlert className={`size-5 ${a.severity === 'High' ? 'text-danger' : 'text-warning'}`} />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h3 className="font-medium text-sm">{a.title}</h3>
                  <span className="text-xs text-muted-foreground">{a.time}</span>
                </div>
                <p className="text-sm text-muted-foreground mt-1">{a.description}</p>
                <div className="mt-3 flex gap-2">
                  <button className="text-xs font-medium text-accent hover:underline">Investigate</button>
                  <button className="text-xs font-medium text-muted-foreground hover:text-foreground">Mark as Known</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}

function StatusCard({
  title,
  status,
  count,
  icon,
}: {
  title: string;
  status: "Healthy" | "Warning" | "Critical";
  count: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-5 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        {icon}
        <span className={`text-xs font-medium ${status === 'Healthy' ? 'text-success' : status === 'Warning' ? 'text-warning' : 'text-danger'}`}>
          {status}
        </span>
      </div>
      <h3 className="text-sm font-medium">{title}</h3>
      <p className="text-xs text-muted-foreground mt-1">{count}</p>
    </div>
  );
}