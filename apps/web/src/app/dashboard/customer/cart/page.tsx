"use client";
import { useEffect,useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Cart={subtotalCents:number;currency:string;items:{id:string;quantity:number;lineTotalCents:number;product:{title:string}}[]};
function money(cents:number,currency:string){ try{return new Intl.NumberFormat("en-BD",{style:"currency",currency,maximumFractionDigits:2}).format(cents/100);}catch{return `${currency} ${(cents/100).toFixed(2)}`;} }

export default function CartPage(){
  const [cart,setCart]=useState<Cart|null>(null); const [err,setErr]=useState<string|null>(null); const [msg,setMsg]=useState<string|null>(null); const [loading,setLoading]=useState(true);
  const [ship,setShip]=useState({shippingName:'',shippingPhone:'',shippingAddressLine1:'',shippingCity:'',shippingCountry:'BD'});
  const load=async()=>{ setLoading(true); try{const r=await fetch('/api/cart',{cache:'no-store'}); const d=await r.json().catch(()=>null); if(!r.ok) throw new Error((d as {message?:string} | null)?.message ?? 'Failed to load cart'); setCart(d as Cart);}catch(e){setErr(e instanceof Error?e.message:'Failed to load cart');} finally{setLoading(false);} };
  useEffect(()=>{void load();},[]);
  const checkout=async()=>{ setErr(null); setMsg(null); try{ const r=await fetch('/api/product-orders/checkout',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(ship)}); const d=await r.json().catch(()=>null); if(!r.ok) throw new Error((d as {message?:string} | null)?.message ?? 'Checkout failed'); setMsg(`Order created: ${(d as {orderNumber?:string} | null)?.orderNumber ?? 'success'}. Payment is pending and must be completed through the configured payment flow.`); await load(); }catch(e){setErr(e instanceof Error?e.message:'Checkout failed');}};
  const [qtyEdits,setQtyEdits]=useState<Record<string,string>>({});
  const updateItem=async(id:string)=>{ const q=Number(qtyEdits[id]); if(!Number.isInteger(q)||q<1){setErr('Enter a valid quantity (at least 1).');return;} setErr(null); try{ const r=await fetch(`/api/cart/items/${encodeURIComponent(id)}`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({quantity:q})}); const d=await r.json().catch(()=>null); if(!r.ok) throw new Error((d as {message?:string} | null)?.message ?? 'Failed to update quantity'); await load(); }catch(e){setErr(e instanceof Error?e.message:'Failed to update quantity');}};
  const removeItem=async(id:string)=>{ setErr(null); try{ const r=await fetch(`/api/cart/items/${encodeURIComponent(id)}`,{method:'DELETE'}); const d=await r.json().catch(()=>null); if(!r.ok) throw new Error((d as {message?:string} | null)?.message ?? 'Failed to remove item'); await load(); }catch(e){setErr(e instanceof Error?e.message:'Failed to remove item');}};

  return <div className="space-y-6">
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-electric-blue">Customer</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Cart</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">Review items and place a product order.</p>
    </div>
    {err?<Alert variant="destructive">{err}</Alert>:null}
    {msg?<Alert variant="success">{msg}</Alert>:null}
    <Card><CardContent className="p-6 space-y-4">
      <h2 className="text-lg font-semibold text-navy">Items</h2>
      {loading ? <p className="text-sm text-muted-foreground">Loading cart...</p> : null}
      {!loading && (!cart?.items || cart.items.length===0) ? <div className="rounded-xl border border-dashed border-border bg-slate-50 p-6 text-center"><p className="font-medium text-navy">Your cart is empty</p><p className="mt-1 text-sm text-muted-foreground">Browse products to add items to your cart.</p></div> : null}
      {cart?.items?.map(i=><div key={i.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3 text-sm last:border-0 last:pb-0"><span className="text-foreground">{i.product.title} <span className="text-muted-foreground">× {i.quantity}</span></span><span className="flex items-center gap-2"><label className="text-xs text-muted-foreground" htmlFor={`qty-${i.id}`}>Qty</label><Input id={`qty-${i.id}`} type="number" min={1} className="w-20" defaultValue={i.quantity} onChange={e=>setQtyEdits(s=>({...s,[i.id]:e.target.value}))} /><Button size="sm" variant="outline" onClick={()=>void updateItem(i.id)}>Update</Button><Button size="sm" variant="outline" onClick={()=>void removeItem(i.id)}>Remove</Button></span><span className="font-medium text-navy">{money(i.lineTotalCents, cart.currency)}</span></div>)}
      <div className="flex items-center justify-between border-t border-border pt-3"><span className="font-semibold text-navy">Subtotal</span><span className="font-semibold text-navy">{money(cart?.subtotalCents ?? 0, cart?.currency ?? 'BDT')}</span></div>
    </CardContent></Card>
    <Card><CardContent className="p-6 space-y-4">
      <div><h2 className="text-lg font-semibold text-navy">Checkout</h2><p className="mt-1 text-sm text-muted-foreground">Creates a pending payment order. No payment is captured on this step.</p></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2"><label className="text-sm font-medium text-navy">Full name</label><Input placeholder="Recipient name" value={ship.shippingName} onChange={e=>setShip({...ship,shippingName:e.target.value})}/></div>
        <div className="space-y-2"><label className="text-sm font-medium text-navy">Phone</label><Input placeholder="Phone number" value={ship.shippingPhone} onChange={e=>setShip({...ship,shippingPhone:e.target.value})}/></div>
      </div>
      <div className="space-y-2"><label className="text-sm font-medium text-navy">Address line 1</label><Input placeholder="Street address" value={ship.shippingAddressLine1} onChange={e=>setShip({...ship,shippingAddressLine1:e.target.value})}/></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2"><label className="text-sm font-medium text-navy">City</label><Input placeholder="City" value={ship.shippingCity} onChange={e=>setShip({...ship,shippingCity:e.target.value})}/></div>
        <div className="space-y-2"><label className="text-sm font-medium text-navy">Country</label><Input placeholder="Country" value={ship.shippingCountry} onChange={e=>setShip({...ship,shippingCountry:e.target.value})}/></div>
      </div>
      <Button onClick={()=>void checkout()} disabled={!cart?.items?.length}>Place order</Button>
    </CardContent></Card>
  </div>;
}
