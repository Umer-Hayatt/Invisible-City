"use client";

import { Check, Copy, HeartHandshake, Plus, RotateCcw, ShieldOff, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, ConfirmDialog, Pager, SearchInput, matches, usePaged } from "@/components/DataTools";
import Gate from "@/components/Gate";
import { Button } from "@/components/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/primitives/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/primitives/table";
import { Card, Empty, ListSkeleton, PageHeader, Segmented, Tag, field } from "@/components/ui";
import { api, timeAgo } from "@/lib/client";
import { NEIGHBORHOODS } from "@/lib/geo";
import { errorText, t } from "@/lib/i18n";

interface NgoRegistration {
  id: number;
  name: string;
  department: string;
  sector: string;
  workers: number;
  contact_name: string;
  email: string;
  phone: string | null;
  registration_number: string | null;
  website: string | null;
  about: string | null;
  decision: "pending" | "approved" | "declined";
  created_at: string;
  revoked_before: boolean;
}

/** An approved NGO: an Office with is_ngo, as the Businesses list gives it. */
interface Ngo {
  id: number;
  name: string;
  department: string;
  sector: string;
  registration_number: string | null;
  website: string | null;
  workers: number;
  phone: string | null;
  email: string | null;
  active: number;
  fixes: number;
  revoked_at: string | null;
}

type Show = "active" | "pending" | "decided";
type Asking =
  | { kind: "decide"; r: NgoRegistration; decision: "approved" | "declined" }
  | { kind: "access"; n: Ngo; action: "revoke" | "restore" };

const label = "block text-sm font-semibold text-ink-2";

/**
 * The Super Admin's NGOs: the approved NGOs at work, the registrations waiting for a check of their registration
 * number, and the decided ones. The Super Admin can also add an NGO directly, or copy the link NGOs register with.
 */
function Ngos() {
  const [data, setData] = useState<{ registrations: NgoRegistration[]; ngos: Ngo[]; departments: { id: number; name: string }[] } | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<Show | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    api<NonNullable<typeof data>>("/api/super-admin/ngos")
      .then(setData)
      .catch((e) => setError(errorText((e as Error).message)));
  }, []);
  useEffect(load, [load]);

  const regs = useMemo(() => data?.registrations ?? [], [data]);
  const ngos = useMemo(() => data?.ngos ?? [], [data]);
  const pendingCount = regs.filter((r) => r.decision === "pending").length;
  // Open on what needs the Super Admin: the waiting registrations, else the NGOs at work.
  const tab: Show = show ?? (pendingCount ? "pending" : "active");

  async function run(a: Asking) {
    setError("");
    setNote("");
    try {
      if (a.kind === "decide") {
        await api(`/api/super-admin/ngos/${a.r.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision: a.decision }) });
        setNote(t(a.decision === "approved" ? "ngos.approvedNote" : "ngos.declinedNote", { name: a.r.name }));
      } else if (a.action === "revoke") {
        const d = await api<{ reopened: number }>(`/api/super-admin/businesses/${a.n.id}`, { method: "DELETE" });
        setNote(t("superadmin.businessRevoked", { name: a.n.name, n: d.reopened }));
      } else {
        await api(`/api/super-admin/businesses/${a.n.id}`, { method: "POST" });
        setNote(t("superadmin.businessRestored", { name: a.n.name }));
      }
    } catch (e) {
      setError(errorText((e as Error).message));
    }
    load();
  }

  async function copyLink() {
    await navigator.clipboard?.writeText(`${window.location.origin}/register-office?type=ngo`).catch(() => {});
    setNote(t("ngos.linkCopied"));
  }

  const inShow = (r: NgoRegistration, s: Show) => (s === "pending" ? r.decision === "pending" : r.decision !== "pending");
  const filteredRegs = useMemo(
    () =>
      tab === "active"
        ? []
        : regs.filter(
            (r) => inShow(r, tab) && matches(query, r.name, r.email, r.registration_number, r.department, r.sector, r.contact_name, r.phone),
          ),
    [regs, tab, query],
  );
  const filteredNgos = useMemo(
    () => (tab === "active" ? ngos.filter((n) => matches(query, n.name, n.email, n.registration_number, n.department, n.sector, n.phone)) : []),
    [ngos, tab, query],
  );
  const pagedRegs = usePaged(filteredRegs, 10);
  const pagedNgos = usePaged(filteredNgos, 10);

  const asked = asking?.kind === "decide"
    ? {
        title: asking.decision === "approved" ? t("ngos.approveTitle") : t("ngos.declineTitle"),
        body: t(asking.decision === "approved" ? "ngos.approveConfirm" : "ngos.declineConfirm", { name: asking.r.name, department: asking.r.department, sector: asking.r.sector }),
        confirm: asking.decision === "approved" ? t("superadmin.approve") : t("superadmin.decline"),
        danger: asking.decision === "declined",
      }
    : asking?.kind === "access"
      ? {
          title: asking.action === "revoke" ? t("superadmin.revokeTitle") : t("superadmin.restoreTitle"),
          body: asking.action === "revoke"
            ? t("superadmin.revokeBusinessConfirm", { name: asking.n.name, n: asking.n.active })
            : t("superadmin.restoreBusinessConfirm", { name: asking.n.name }),
          confirm: asking.action === "revoke" ? t("superadmin.revoke") : t("superadmin.restore"),
          danger: asking.action === "revoke",
        }
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("ngos.title")}
        sub={t("ngos.sub")}
        right={
          <>
            <Button variant="outline" onClick={copyLink}>
              <Copy /> {t("ngos.copyLink")}
            </Button>
            <Button onClick={() => setAdding(true)}>
              <Plus /> {t("ngos.add")}
            </Button>
          </>
        }
      />
      {error && <Alert tone="error">{error}</Alert>}
      {note && <Alert tone="success">{note}</Alert>}
      {data === null ? (
        <ListSkeleton />
      ) : regs.length === 0 && ngos.length === 0 ? (
        <Empty icon={HeartHandshake} title={t("ngos.empty")}>
          <Button className="mt-4" onClick={() => setAdding(true)}>
            <Plus /> {t("ngos.add")}
          </Button>
        </Empty>
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-line p-4 xl:flex-row xl:items-center xl:justify-between">
            <Segmented<Show>
              value={tab}
              onChange={setShow}
              options={[
                { value: "active", label: t("ngos.active"), count: ngos.filter((n) => !n.revoked_at).length },
                { value: "pending", label: t("superadmin.pending"), count: pendingCount },
                { value: "decided", label: t("superadmin.decided"), count: regs.length - pendingCount },
              ]}
            />
            <SearchInput value={query} onChange={setQuery} placeholder={t("ngos.search")} />
          </div>
          {tab === "active" ? (
            filteredNgos.length === 0 ? (
              <p className="px-4 py-12 text-center text-sm text-muted">{query ? t("data.noMatch") : t("ngos.noneActive")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>{t("ngos.colNgo")}</TableHead>
                    <TableHead>{t("ngos.colRegNumber")}</TableHead>
                    <TableHead>{t("ngos.colWork")}</TableHead>
                    <TableHead>{t("ngos.colSignIn")}</TableHead>
                    <TableHead className="text-end">{t("data.actions")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedNgos.slice.map((n) => (
                    <TableRow key={n.id} className={n.revoked_at ? "opacity-60" : ""}>
                      <TableCell className="max-w-[220px] whitespace-normal">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-ink">{n.name}</span>
                          {n.revoked_at && <Tag>{t("superadmin.revoked")}</Tag>}
                        </div>
                        {n.website && (
                          <a href={n.website} target="_blank" rel="noreferrer" dir="ltr" className="block truncate text-xs text-brand hover:underline">
                            {n.website}
                          </a>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-ink" dir="ltr">
                        {n.registration_number ?? "—"}
                      </TableCell>
                      <TableCell className="text-ink-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{n.department}</span>
                          <Tag tone="brand">{n.sector}</Tag>
                        </div>
                        {n.workers > 0 && <div className="text-xs text-muted">{t("ngos.volunteers", { n: n.workers })}</div>}
                        <div className="text-xs text-ink-2">{t("superadmin.businessWork", { active: n.active, fixes: n.fixes })}</div>
                      </TableCell>
                      <TableCell className="text-ink-2">
                        <div dir="ltr">{n.email ?? t("superadmin.noEmail")}</div>
                        {n.phone && (
                          <div className="text-xs text-muted" dir="ltr">
                            {n.phone}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-end">
                        {n.revoked_at ? (
                          <Button size="sm" variant="outline" onClick={() => setAsking({ kind: "access", n, action: "restore" })}>
                            <RotateCcw /> {t("superadmin.restore")}
                          </Button>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => setAsking({ kind: "access", n, action: "revoke" })}>
                            <ShieldOff /> {t("superadmin.revoke")}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          ) : filteredRegs.length === 0 ? (
            <p className="px-4 py-12 text-center text-sm text-muted">{query ? t("data.noMatch") : t(tab === "pending" ? "ngos.noneWaiting" : "ngos.noneDecided")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{t("ngos.colNgo")}</TableHead>
                  <TableHead>{t("ngos.colRegNumber")}</TableHead>
                  <TableHead>{t("ngos.colWork")}</TableHead>
                  <TableHead>{t("superadmin.colContact")}</TableHead>
                  <TableHead className="text-end">{tab === "pending" ? t("data.actions") : t("data.status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedRegs.slice.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="max-w-[260px] whitespace-normal">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-ink">{r.name}</span>
                        {r.revoked_before && <Tag>{t("ngos.revokedBefore")}</Tag>}
                      </div>
                      {r.about && <p className="mt-0.5 line-clamp-2 text-xs text-ink-2">{r.about}</p>}
                      <p className="mt-0.5 text-xs text-muted">{t("superadmin.requestedOn", { when: timeAgo(r.created_at) })}</p>
                      {r.website && (
                        <a href={r.website} target="_blank" rel="noreferrer" dir="ltr" className="block truncate text-xs text-brand hover:underline">
                          {r.website}
                        </a>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-ink" dir="ltr">
                      {r.registration_number ?? "—"}
                    </TableCell>
                    <TableCell className="text-ink-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{r.department}</span>
                        <Tag tone="brand">{r.sector}</Tag>
                      </div>
                      {r.workers > 0 && <div className="text-xs text-muted">{t("ngos.volunteers", { n: r.workers })}</div>}
                    </TableCell>
                    <TableCell className="text-ink-2">
                      <div>{r.contact_name}</div>
                      <div className="text-xs text-muted" dir="ltr">
                        {r.email}
                      </div>
                      {r.phone && (
                        <div className="text-xs text-muted" dir="ltr">
                          {r.phone}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-end">
                      {r.decision === "pending" ? (
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="outline" onClick={() => setAsking({ kind: "decide", r, decision: "declined" })}>
                            <X /> {t("superadmin.decline")}
                          </Button>
                          <Button size="sm" onClick={() => setAsking({ kind: "decide", r, decision: "approved" })}>
                            <Check /> {t("superadmin.approve")}
                          </Button>
                        </div>
                      ) : (
                        <span className={`text-xs font-semibold ${r.decision === "approved" ? "text-st-done" : "text-muted"}`}>
                          {t(r.decision === "approved" ? "superadmin.approved" : "superadmin.declined")}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {tab === "active" ? <Pager {...pagedNgos} /> : <Pager {...pagedRegs} />}
        </Card>
      )}
      <ConfirmDialog
        open={!!asking}
        onOpenChange={(o) => !o && setAsking(null)}
        title={asked?.title ?? ""}
        body={asked?.body ?? ""}
        confirm={asked?.confirm ?? ""}
        danger={asked?.danger}
        onConfirm={() => (asking ? run(asking) : undefined)}
      />
      {data && (
        <AddNgoDialog
          open={adding}
          onOpenChange={setAdding}
          departments={data.departments}
          onAdded={(name) => {
            setNote(t("ngos.addedNote", { name }));
            setShow("active");
            load();
          }}
        />
      )}
    </div>
  );
}

const EMPTY = { name: "", registrationNumber: "", departmentId: "", sector: "", email: "", phone: "", workers: "", website: "", about: "" };

/** The Super Admin adds an NGO that got in touch outside the app. It is approved at once and signs in with the email given. */
function AddNgoDialog({
  open,
  onOpenChange,
  departments,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  departments: { id: number; name: string }[];
  onAdded: (name: string) => void;
}) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/super-admin/ngos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, departmentId: Number(form.departmentId), workers: Number(form.workers || 0) }),
      });
      onAdded(form.name.trim());
      setForm(EMPTY);
      onOpenChange(false);
    } catch (err) {
      setError(errorText((err as Error).message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <form onSubmit={send} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t("ngos.addTitle")}</DialogTitle>
            <DialogDescription>{t("ngos.addSub")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>
              {t("register.ngoName")}
              <input value={form.name} onChange={set("name")} maxLength={120} required className={`${field} mt-1.5`} />
            </label>
            <label className={label}>
              {t("register.regNumber")}
              <input value={form.registrationNumber} onChange={set("registrationNumber")} maxLength={60} required dir="ltr" className={`${field} mt-1.5`} />
            </label>
            <label className={label}>
              {t("register.ngoDepartment")}
              <select value={form.departmentId} onChange={set("departmentId")} required className={`${field} mt-1.5`}>
                <option value="">{t("access.pickDepartment")}</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              {t("register.ngoSector")}
              <select value={form.sector} onChange={set("sector")} required className={`${field} mt-1.5`}>
                <option value="">{t("register.pickSector")}</option>
                {NEIGHBORHOODS.map((n) => (
                  <option key={n.name} value={n.name}>
                    {n.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              {t("ngos.signInEmail")}
              <input type="email" value={form.email} onChange={set("email")} maxLength={200} required dir="ltr" className={`${field} mt-1.5`} />
            </label>
            <label className={label}>
              {t("access.phone")}
              <input value={form.phone} onChange={set("phone")} placeholder={t("profile.phonePlaceholder")} inputMode="tel" required className={`${field} mt-1.5`} />
            </label>
            <label className={label}>
              {t("register.volunteers")}
              <input type="number" min={0} max={10000} inputMode="numeric" value={form.workers} onChange={set("workers")} className={`${field} mt-1.5`} />
            </label>
            <label className={label}>
              {t("register.website")}
              <input value={form.website} onChange={set("website")} maxLength={200} inputMode="url" dir="ltr" placeholder="https://" className={`${field} mt-1.5`} />
            </label>
          </div>
          <p className="text-sm text-muted">{t("ngos.addNote")}</p>
          {error && <Alert tone="error">{error}</Alert>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              {t("office.cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              <Plus /> {t("ngos.addSubmit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function SuperAdminNgosPage() {
  return (
    <Gate roles={["super_admin"]} next="/super-admin/ngos">
      <Ngos />
    </Gate>
  );
}
