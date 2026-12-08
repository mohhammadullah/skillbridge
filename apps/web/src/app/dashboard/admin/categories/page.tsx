"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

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

  const onDelete = async (cat: Category): Promise<void> => {
    const count = cat._count?.services ?? 0;
    if (count > 0) return;
    const ok = window.confirm(`Delete category "${cat.name}"? This is only allowed for empty categories and cannot be undone.`);
    if (!ok) return;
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
    <div className="space-y-6">
      <div>
        <p className="text-electric-blue text-sm font-semibold uppercase tracking-[0.18em]">Admin</p>
        <h1 className="text-navy mt-2 text-3xl font-bold tracking-tight">Categories</h1>
        <p className="text-muted-foreground mt-2 max-w-3xl text-sm leading-6">
          Manage service categories. Deletion is only allowed for empty categories (no services). Categories with services must be kept.
        </p>
      </div>

      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {notice ? <Alert>{notice}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle>Service categories</CardTitle>
          <CardDescription>Use the safe delete action only for accidental empty categories.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? <p className="text-muted-foreground text-sm">Loading categories...</p> : null}
          {!loading && items.length === 0 ? <p className="text-muted-foreground text-sm">No categories found.</p> : null}
          {!loading && items.length > 0 ? (
            <div className="space-y-3">
              {items.map((cat) => {
                const count = cat._count?.services ?? 0;
                const canDelete = count === 0;
                return (
                  <div key={cat.id} className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-navy font-medium">{cat.name}</p>
                      <p className="text-muted-foreground mt-1 text-xs">Slug: {cat.slug}</p>
                      <p className="text-muted-foreground mt-1 text-xs">Services: {count}</p>
                      {cat.description ? <p className="text-muted-foreground mt-2 text-sm">{cat.description}</p> : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!canDelete || busyId === cat.id}
                        onClick={() => void onDelete(cat)}
                        title={canDelete ? "Delete empty category" : "Cannot delete a category that has services"}
                      >
                        {busyId === cat.id ? "Deleting..." : "Delete"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
