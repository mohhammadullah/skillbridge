import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function SellerOrderDetail(){
  return <div className="space-y-6"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Seller</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Seller order detail</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Detailed seller order view is not available on a dedicated page yet. Use the orders list for current status and actions.</p></div><Card><CardContent className="p-6 space-y-4"><p className="text-sm text-muted-foreground">No additional order details are fabricated on this page.</p><Button variant="outline" asChild><Link href="/dashboard/seller/orders">Back to seller orders</Link></Button></CardContent></Card></div>;
}
