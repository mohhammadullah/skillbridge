import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export default function SellerProductDetail(){
  return <div className="space-y-6"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Seller</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Product detail</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">A dedicated product editor/detail view is not available in this version. Manage listing status from the products list.</p></div><Card><CardHeader><CardTitle className="text-lg">Manage from products</CardTitle><CardDescription>Use the products list to publish, archive, or review your existing listings.</CardDescription></CardHeader><CardContent className="space-y-4"><p className="text-sm text-muted-foreground">No fake product data is shown on this page.</p><Button variant="outline" asChild><Link href="/dashboard/seller/products">Back to products</Link></Button></CardContent></Card></div>;
}
