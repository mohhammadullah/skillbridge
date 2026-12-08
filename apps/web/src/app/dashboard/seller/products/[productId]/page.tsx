import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function SellerProductDetail(){
  return <div className="space-y-6"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Seller</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Product detail</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">A dedicated product editor/detail view is not available yet. Use the products list to publish or archive existing listings.</p></div><Card><CardContent className="p-6 space-y-4"><p className="text-sm text-muted-foreground">No fake product data is shown here.</p><Button variant="outline" asChild><Link href="/dashboard/seller/products">Back to products</Link></Button></CardContent></Card></div>;
}
