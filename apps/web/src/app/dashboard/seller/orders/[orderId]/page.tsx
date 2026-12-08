import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export default function SellerOrderDetail(){
  return <div className="space-y-6"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Seller</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Seller order detail</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">A dedicated seller order detail view is not available in this version. Use the orders list for current status and fulfillment actions.</p></div><Card><CardHeader><CardTitle className="text-lg">Manage from orders</CardTitle><CardDescription>Status updates and order tracking are available on the seller orders list.</CardDescription></CardHeader><CardContent className="space-y-4"><p className="text-sm text-muted-foreground">No additional order details are fabricated on this page.</p><Button variant="outline" asChild><Link href="/dashboard/seller/orders">Back to seller orders</Link></Button></CardContent></Card></div>;
}
