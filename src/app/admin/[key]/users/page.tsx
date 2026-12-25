import type { Metadata } from "next";
import Link from "next/link";
import { UserActions } from "@/components/admin/user-actions";
import { Button, buttonClass } from "@/components/ui/button";
import { PageHead } from "@/components/ui/card";
import { EmptyState, Tag } from "@/components/ui/feedback";
import { SelectField, TextField } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { formatInstant } from "@/lib/dates";
import { listUsers } from "@/modules/admin/service";
import { adminBase, requirePageAdmin, type AdminParams } from "@/modules/auth/session";

export const metadata: Metadata = { title: "Users" };

const account = ({ status, role }: { status: string; role: string }) => (status === "SUSPENDED" ? <Tag tone="bad">Suspended</Tag> : role === "ADMIN" ? "Admin" : "User");

export default async function AdminUsersPage({ params, searchParams }: { params: AdminParams; searchParams: Promise<{ search?: string; plan?: string; page?: string }> }) {
  const admin = await requirePageAdmin(params);
  const query = await searchParams;
  const search = typeof query.search === "string" ? query.search : undefined;
  const plan = query.plan === "free" || query.plan === "premium" ? query.plan : undefined;
  const { users, total, page, pages } = await listUsers({ search, plan, page: Number(query.page) || 1 });
  return (
    <>
      <PageHead title="Users" />
      <div className="card p-4 sm:p-6">
      <form role="search" className="mb-5 grid items-end gap-3 sm:grid-cols-[2fr_1fr_auto]">
        <TextField label="Search" name="search" type="search" placeholder="Name or email" defaultValue={search} />
        <SelectField label="Plan" name="plan" defaultValue={plan ?? ""}><option value="">All</option><option value="free">Free</option><option value="premium">Premium</option></SelectField>
        <div className="flex gap-2"><Button type="submit" variant="quiet">Apply</Button>{(search || plan) && <Link href={`${adminBase()}/users`} className={buttonClass({ variant: "plain" })}>Clear</Link>}</div>
      </form>
      {users.length === 0 ? <EmptyState title="No users match">Try part of the email address, or clear the filters.</EmptyState> : (
        <>
            <table className="table">
              <thead><tr><th scope="col">User</th><th scope="col">Plan</th><th scope="col" className="max-md:hidden">Account</th><th scope="col" className="max-xl:hidden">Joined</th><th scope="col" className="max-xl:hidden">Last login</th><th scope="col" className="text-right! max-md:hidden">Invoices</th><th scope="col" className="text-right!">Manage</th></tr></thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td className="wrap-anywhere"><span className="block font-semibold text-ink">{user.name}</span>{user.email}<span className="num block text-xs text-muted xl:hidden"><span className="md:hidden">{user.invoices} {user.invoices === 1 ? "invoice" : "invoices"}. </span>Joined {formatInstant(user.createdAt)}. {user.lastLoginAt ? `Last login ${formatInstant(user.lastLoginAt)}` : "Never logged in"}</span></td>
                    <td><Tag tone={user.premium ? "good" : "neutral"}>{user.premium ? "Premium" : "Free"}</Tag><span className="mt-1.5 block md:hidden">{account(user)}</span></td>
                    <td className="max-md:hidden">{account(user)}</td>
                    <td className="num whitespace-nowrap max-xl:hidden">{formatInstant(user.createdAt)}</td>
                    <td className="num whitespace-nowrap max-xl:hidden">{user.lastLoginAt ? formatInstant(user.lastLoginAt) : "Never"}</td>
                    <td className="num text-right max-md:hidden">{user.invoices}</td>
                    <td className="py-1.5!">{user.id === admin.id ? <p className="py-2 text-right text-sm text-muted">You</p> : <UserActions id={user.id} name={user.name} email={user.email} role={user.role} status={user.status} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          <Pagination page={page} pages={pages} total={total} noun="user" path={`${adminBase()}/users`} query={{ search, plan }} />
        </>
      )}
      </div>
    </>
  );
}
