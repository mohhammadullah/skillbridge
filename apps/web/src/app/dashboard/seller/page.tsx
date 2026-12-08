import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
const links=[
 {href:"/dashboard/seller/products",label:"Products",desc:"Create and manage product listings"},
 {href:"/dashboard/seller/orders",label:"Orders",desc:"Track and update seller orders"},
 {href:"/dashboard/seller/earnings",label:"Earnings",desc:"Balance and payout requests"},
];
export default function SellerHome(){ return <div className="space-y-6"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-electric-blue">Seller</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">Seller dashboard</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Manage products, orders, and seller earnings.</p></div><Card><CardHeader><CardTitle className="text-lg">Quick actions</CardTitle><CardDescription>Common seller tasks.</CardDescription></CardHeader><CardContent className="flex flex-wrap gap-3"><Button asChild><Link href="/dashboard/seller/products/new">New product</Link></Button><Button variant="outline" asChild><Link href="/dashboard/seller/products">Products</Link></Button><Button variant="outline" asChild><Link href="/dashboard/seller/orders">Orders</Link></Button></CardContent></Card><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{links.map(i=><Link key={i.href} href={i.href} className="group rounded-2xl border border-border bg-card p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"><p className="font-semibold text-navy group-hover:text-electric-blue">{i.label}</p><p className="mt-1.5 text-sm leading-6 text-muted-foreground">{i.desc}</p></Link>)}</div></div>; }
