"use client";

import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { Table, THead, TBody, Tr, Th, Td } from "@/components/ui/table";

type Category = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  _count?: { services: number };
};

type CategoriesResponse = Category[] | { items?: Category[]; message?: string };

export default function AdminCategoriesPage(): React.JSX.Element {
  const [items, setItems] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Category | null>(null);

  const load = async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/marketplace/categories", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as CategoriesResponse | null;
      if (!res.ok) {
        const msg = data && !Array.isArray(data) ? data.message : undefined;
        throw new Error(msg ?? "Failed to load categories.");
      }
      const list = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
      setItems(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load categories.");
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const onCreate = async (): Promise<void> => {
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/categories", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: newName.trim(), slug: newSlug.trim() || undefined, description: newDescription.trim() || undefined }) });
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) {
        throw new Error(data?.message ?? "Failed to create category.");
      }
      setNotice(`Category "${newName.trim()}" created.`);
      setNewName("");
      setNewSlug("");
      setNewDescription("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create category.");
    } finally {
      setCreating(false);
    }
  };

  const onDelete = async (cat: Category): Promise<void> => {
    const count = cat._count?.services ?? 0;
    if (count > 0) return;
    setBusyId(cat.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/categories/${encodeURIComponent(cat.id)}`, { method: "DELETE" });
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) {
        throw new Error(data?.message ?? "Failed to delete category.");
      }
      setNotice(`Category "${cat.name}" deleted.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete category.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <RequireAuth roles={["ADMIN"]}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Admin</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Categories</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Manage service categories. Deletion is only allowed for empty categories (no services).</p>
          </div>
          <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm">
            <p className="text-muted-foreground">Total categories</p>
            <p className="text-xl font-semibold text-navy">{loading ? "—" : items.length}</p>
          </div>
        </div>

        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {notice ? <Alert variant="success">{notice}</Alert> : null}

        <Card>
          <CardHeader>
            <CardTitle as="h2">Create category</CardTitle>
            <CardDescription>Add a service category. Slug is derived from the name when left blank.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2"><label className="text-sm font-medium text-navy" htmlFor="cat-name">Name</label><Input id="cat-name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Category name" /></div>
              <div className="space-y-2"><label className="text-sm font-medium text-navy" htmlFor="cat-slug">Slug (optional)</label><Input id="cat-slug" value={newSlug} onChange={(e) => setNewSlug(e.target.value)} placeholder="category-slug" /></div>
              <div className="space-y-2"><label className="text-sm font-medium text-navy" htmlFor="cat-desc">Description (optional)</label><Input id="cat-desc" value={newDescription} onChange={(e) => setNewDescription(e.target.value)} placeholder="Short description" /></div>
            </div>
            <Button className="mt-4" onClick={() => void onCreate()} disabled={!newName.trim() || creating}>{creating ? "Creating..." : "Create category"}</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h2">Service categories</CardTitle>
            <CardDescription>Only accidental empty categories should be removed. Categories with services must be kept.</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? <div className="space-y-3">{Array.from({length:4}).map((_,i)=><div key={i} className="h-20 animate-pulse motion-reduce:animate-none rounded-xl bg-muted" />)}</div> : null}
            {!loading && items.length === 0 ? <div className="rounded-xl border border-dashed border-border bg-muted/60 p-8 text-center"><p className="font-medium text-navy">No categories found</p><p className="mt-1 text-sm text-muted-foreground">Categories will appear here when available.</p></div> : null}
            {!loading && items.length > 0 ? (
              <Table className="min-w-[640px]">
                <THead>
                  <Tr>
                    <Th className="py-3 pr-4">Category</Th>
                    <Th className="py-3 pr-4">Slug</Th>
                    <Th className="py-3 pr-4">Services</Th>
                    <Th className="py-3 text-right">Action</Th>
                  </Tr>
                </THead>
                <TBody>
                  {items.map((cat) => {
                    const count = cat._count?.services ?? 0;
                    const canDelete = count === 0;
                    return (
                      <Tr key={cat.id} className="align-top">
                        <Td className="py-4 pr-4">
                          <p className="font-medium text-navy">{cat.name}</p>
                          {cat.description ? <p className="mt-1 max-w-md text-xs leading-5 text-muted-foreground">{cat.description}</p> : null}
                        </Td>
                        <Td className="py-4 pr-4 text-muted-foreground">{cat.slug}</Td>
                        <Td className="py-4 pr-4">
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${count === 0 ? "bg-accent-soft text-warning" : "bg-muted text-foreground"}`}>{count}</span>
                        </Td>
                        <Td className="py-4 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!canDelete || busyId === cat.id}
                            onClick={() => setPendingDelete(cat)}
                            title={canDelete ? "Delete empty category" : "Cannot delete a category that has services"}
                          >
                            {busyId === cat.id ? "Deleting..." : "Delete"}
                          </Button>
                        </Td>
                      </Tr>
                    );
                  })}
                </TBody>
              </Table>
            ) : null}
          </CardContent>
        </Card>
        <Dialog open={pendingDelete !== null} onClose={() => setPendingDelete(null)} title={pendingDelete ? `Delete category "${pendingDelete.name}"?` : "Delete category?"} description="This is only allowed for empty categories and cannot be undone." confirmLabel="Delete" confirmVariant="danger" onConfirm={() => { const cat = pendingDelete; setPendingDelete(null); if (cat) void onDelete(cat); }} />
      </div>
    </RequireAuth>
  );
}
