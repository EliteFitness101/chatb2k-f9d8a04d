import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  getNoCappnAgencyApplicants,
  getNoCappnApplicantConversation,
  scheduleNoCappnApplicantFollowup,
} from "@/lib/no-cappn-agency.functions";

type Applicant = {
  id: string; display_name: string; email: string | null; phone: string | null;
  source: string | null; stage: string; status: string; consent_to_store: boolean;
  consent_to_ai: boolean; last_message_at: string | null; next_followup_at: string | null;
  followup_status: string | null; created_at: string;
};

export function NoCappnApplicantsPanel({ agencyId, role }: { agencyId: string; role: string }) {
  const canManage = ["owner", "manager", "admin"].includes(role);
  const getApplicants = useServerFn(getNoCappnAgencyApplicants);
  const getConversation = useServerFn(getNoCappnApplicantConversation);
  const scheduleFollowup = useServerFn(scheduleNoCappnApplicantFollowup);
  const [selectedId, setSelectedId] = useState("");
  const [dueAt, setDueAt] = useState(() => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 16));
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["no-cappn-applicants", agencyId],
    queryFn: () => getApplicants({ data: { agencyId } }),
    enabled: canManage && Boolean(agencyId),
    refetchInterval: 30_000,
  });
  const applicants: Applicant[] = data?.ok ? data.applicants as Applicant[] : [];
  const selected = useMemo(() => applicants.find((a) => a.id === selectedId) ?? applicants[0], [applicants, selectedId]);
  useEffect(() => { if (selected && selected.id !== selectedId) setSelectedId(selected.id); }, [selected, selectedId]);
  const conversation = useQuery({
    queryKey: ["no-cappn-applicant-conversation", agencyId, selected?.id],
    queryFn: () => getConversation({ data: { agencyId, applicantId: selected!.id } }),
    enabled: canManage && Boolean(selected?.id),
    refetchInterval: 30_000,
  });

  async function onSchedule(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    try {
      const result = await scheduleFollowup({ data: { agencyId, applicantId: selected.id, dueAt: new Date(dueAt).toISOString() } });
      if (!result.ok) throw new Error(result.error);
      toast.success("In-app return reminder scheduled. No external message was sent.");
      await refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Follow-up could not be scheduled.");
    }
  }

  if (!canManage) return null;
  return (
    <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--ink-soft)]/35 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-[.24em] text-gold">Private agency pipeline</p>
          <h2 className="mt-1 text-lg font-semibold">Applicants & follow-ups</h2>
          <p className="mt-1 text-xs text-muted-foreground">Owner and manager access only. Staff cannot view applicant contact details or conversations.</p>
        </div>
        <span className="rounded-full border border-[var(--glass-border)] px-3 py-1 text-xs">{applicants.length} records</span>
      </div>
      {isLoading ? <p className="mt-4 text-sm text-muted-foreground">Loading agency applicants…</p> :
        error || (data && !data.ok) ? <p className="mt-4 text-sm text-red-500">Applicant pipeline is unavailable. Refresh or contact support.</p> :
        !applicants.length ? <p className="mt-4 text-sm text-muted-foreground">No applicants have been captured for this agency yet.</p> : (
          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
            <div className="max-h-[520px] space-y-2 overflow-y-auto">
              {applicants.map((applicant) => (
                <button key={applicant.id} type="button" onClick={() => setSelectedId(applicant.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${selected?.id === applicant.id ? "border-gold/60 bg-gold/10" : "border-[var(--glass-border)] bg-background/40 hover:bg-background/70"}`}>
                  <span className="flex items-center justify-between gap-2">
                    <strong className="truncate text-sm">{applicant.display_name}</strong>
                    <span className="text-[10px] text-muted-foreground">{applicant.stage}</span>
                  </span>
                  <span className="mt-1 block truncate text-xs text-muted-foreground">{applicant.email || applicant.phone || "No contact supplied"}</span>
                  <span className="mt-2 block text-[10px] text-muted-foreground">{applicant.status} · follow-up {applicant.followup_status || "not scheduled"}</span>
                </button>
              ))}
            </div>
            {selected ? (
              <div className="min-w-0 rounded-xl border border-[var(--glass-border)] bg-background/35 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">{selected.display_name}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{selected.email || "Email not supplied"} · {selected.phone || "Phone not supplied"}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">Consent: storage {selected.consent_to_store ? "yes" : "no"} · AI {selected.consent_to_ai ? "yes" : "no"} · source {selected.source || "unknown"}</p>
                  </div>
                  <span className="rounded-full border border-[var(--glass-border)] px-3 py-1 text-[10px]">{selected.status}</span>
                </div>
                <div className="mt-4">
                  <h4 className="text-xs font-semibold">Conversation history</h4>
                  <div className="mt-2 max-h-56 space-y-2 overflow-y-auto rounded-lg bg-black/[.035] p-3">
                    {conversation.isLoading ? <p className="text-xs text-muted-foreground">Loading conversation…</p> :
                      conversation.data?.ok && conversation.data.messages.length ? conversation.data.messages.map((message: any) => (
                        <div key={message.id} className={`rounded-lg p-2 text-xs ${message.role === "assistant" ? "bg-gold/10" : "bg-background"}`}>
                          <p className="mb-1 text-[9px] uppercase tracking-wide text-muted-foreground">{message.role} · {new Date(message.created_at).toLocaleString()}</p>
                          <p className="whitespace-pre-wrap leading-5">{message.content}</p>
                        </div>
                      )) : <p className="text-xs text-muted-foreground">No saved conversation messages.</p>}
                  </div>
                </div>
                <form onSubmit={onSchedule} className="mt-4 border-t border-[var(--glass-border)] pt-3">
                  <label className="text-xs font-semibold" htmlFor="no-cappn-followup-due">Schedule in-app return reminder</label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <input id="no-cappn-followup-due" type="datetime-local" required value={dueAt} onChange={(e) => setDueAt(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-[var(--glass-border)] bg-background px-3 py-2 text-xs" />
                    <button type="submit" className="rounded-full bg-gold px-4 py-2 text-xs font-semibold text-black">Schedule</button>
                  </div>
                  <p className="mt-2 text-[10px] text-muted-foreground">Next scheduled: {selected.next_followup_at ? new Date(selected.next_followup_at).toLocaleString() : "none"}. This creates an on-site reminder only; no email, SMS, WhatsApp or Telegram is sent.</p>
                </form>
              </div>
            ) : null}
          </div>
        )}
    </section>
  );
}
