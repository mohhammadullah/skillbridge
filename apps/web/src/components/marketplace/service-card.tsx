import Link from "next/link";
import type { Service } from "@/lib/marketplace/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

function formatPrice(priceCents: number, currency: string): string {
  const amount = priceCents / 100;
  try {
    return new Intl.NumberFormat("en-BD", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function typeLabel(type: string): string {
  return type === "DIGITAL" ? "Digital" : "Physical";
}

export function ServiceCard({ service }: { service: Service }): React.JSX.Element {
  const image = service.images[0];
  return (
    <Card className="group overflow-hidden transition-shadow hover:shadow-md">
      <div className="bg-muted relative aspect-[16/9] overflow-hidden">
        {image ? (
          <img src={image.url} alt={image.altText ?? service.title} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" loading="lazy" />
        ) : (
          <div className="from-navy/10 to-electric-blue/10 text-muted-foreground flex h-full items-center justify-center bg-gradient-to-br text-sm">
            No image
          </div>
        )}
        <div className="absolute left-3 top-3 flex gap-2">
          <span className="bg-card/95 text-navy rounded-full border px-2.5 py-1 text-[11px] font-semibold shadow-sm">
            {typeLabel(service.type)}
          </span>
          <span className="bg-card/95 text-muted-foreground rounded-full border px-2.5 py-1 text-[11px] font-medium shadow-sm">
            {service.deliveryMode.toLowerCase()}
          </span>
        </div>
      </div>
      <CardHeader className="space-y-2 p-5 pb-2">
        <p className="text-electric-blue text-xs font-semibold uppercase tracking-[0.14em]">{service.category.name}</p>
        <CardTitle className="text-lg leading-snug">
          <Link href={`/services/${service.slug}`} className="hover:text-electric-blue transition-colors">
            {service.title}
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-5 pt-0">
        <p className="text-muted-foreground line-clamp-2 text-sm leading-6">{service.description}</p>
        <div className="mt-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-muted-foreground text-xs">Starting at</p>
            <p className="text-navy font-semibold">{formatPrice(service.priceCents, service.currency)}</p>
          </div>
          <div className="text-muted-foreground text-right text-xs">
            <p>{service.deliveryTimeDays} day{service.deliveryTimeDays === 1 ? "" : "s"} delivery</p>
            {service.locationCity ? <p>{service.locationCity}</p> : <p>Remote / flexible</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

