import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { adminClient, supabase } from "@/lib/supabase/server";

async function invite(fd: FormData) {
  "use server";
  const me = await requireAdmin();
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const role = fd.get("role") === "admin" ? "admin" : "staff";
  if (!/^\S+@\S+\.\S+$/.test(email)) redirect("/team?err=email");
  const sb = await supabase();
  const { error } = await sb.from("invites").upsert({ email, role, invited_by: me.id });
  if (error) redirect("/team?err=save");
  try {
    const { error: e } = await adminClient().auth.admin.inviteUserByEmail(email, { redirectTo: `${process.env.APP_URL}/auth/callback?next=/set-password` });
    if (e) throw e;
  } catch {
    await sb.from("invites").delete().eq("email", email);
    redirect("/team?err=send");
  }
  revalidatePath("/team");
  redirect("/team?ok=1");
}
async function setMember(id: string, fd: FormData) {
  "use server";
  const me = await requireAdmin();
  if (id === me.id) return; // never lock yourself out
  const sb = await supabase();
  await sb.from("profiles").update({ role: fd.get("role") === "admin" ? "admin" : "staff", active: fd.get("active") === "on" }).eq("id", id);
  revalidatePath("/team");
}
async function revoke(email: string) {
  "use server";
  await requireAdmin();
  const sb = await supabase();
  await sb.from("invites").delete().eq("email", email);
  revalidatePath("/team");
}

const ERR: Record<string, string> = { email: "Enter a valid email.", save: "Could not save the invite.", send: "The invite email could not be sent. Check SUPABASE_SERVICE_ROLE_KEY and APP_URL." };

export default async function Team({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const me = await requireAdmin();
  const { err, ok } = await searchParams;
  const sb = await supabase();
  const [{ data: people }, { data: pending }] = await Promise.all([
    sb.from("profiles").select("id,email,full_name,role,active").order("created_at"),
    sb.from("invites").select("email,role").order("created_at"),
  ]);
  return (
    <>
      <div><div className="eyebrow">Admin</div><h1 className="page-title">Team</h1></div>
      {err && <div className="err">{ERR[err] ?? "Something went wrong."}</div>}
      {ok && <div className="flag">Invite sent.</div>}
      <form action={invite} className="card"><h2 className="section-title">Invite someone</h2>
        <div className="row"><input className="input grow" name="email" type="email" placeholder="name@company.com" required />
          <select name="role" style={{ width: "auto" }}><option value="staff">Staff</option><option value="admin">Admin</option></select>
          <button className="btn primary">Send invite</button></div></form>
      {(pending ?? []).length > 0 && <section className="stack"><h2 className="section-title">Pending invites</h2>
        <div className="card list">{(pending ?? []).map((p) => (
          <div key={p.email} className="li"><div className="row"><span className="grow">{p.email} <span className="tag">{p.role}</span></span>
            <form action={revoke.bind(null, p.email)}><button className="btn small danger">Revoke</button></form></div></div>))}</div></section>}
      <section className="stack"><h2 className="section-title">Members</h2>
        <div className="card list">{(people ?? []).map((p) => (
          <form key={p.id} action={setMember.bind(null, p.id)} className="li"><div className="row">
            <span className="grow"><b>{p.full_name || p.email}</b><br /><span className="muted">{p.email}</span></span>
            {p.id === me.id ? <span className="tag">You</span> : <>
              <select name="role" defaultValue={p.role} style={{ width: "auto" }}><option value="staff">Staff</option><option value="admin">Admin</option></select>
              <label className="check"><input type="checkbox" name="active" defaultChecked={p.active} />Active</label>
              <button className="btn small">Save</button></>}
          </div></form>))}</div></section>
    </>
  );
}
