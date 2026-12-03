import type { AgentStep } from "@/lib/types";

export function Trace({ steps }: { steps: AgentStep[] }) {
  return (
    <ol className="space-y-3">
      {steps.map((step) => (
        <li key={step.id} className="grid min-w-0 grid-cols-[16px_minmax(0,1fr)] gap-3">
          <span
            className={`mt-1 size-2.5 rounded-full ${
              step.status === "running"
                ? "animate-pulse bg-primary"
                : step.status === "done"
                  ? "bg-primary"
                  : step.status === "error"
                    ? "bg-destructive"
                    : "border border-foreground/40 bg-transparent"
            }`}
            aria-hidden
          />
          <div>
            <p className="text-sm font-medium">{step.title}</p>
            <p className="mt-0.5 break-all text-sm text-muted-foreground">{step.detail}</p>
            {step.source ? (
              <p className="mt-1 break-all font-mono text-[11px] leading-4 text-muted-foreground">
                {step.source.provider} {step.source.method} {step.source.path}
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
