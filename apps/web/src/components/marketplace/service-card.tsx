import Link from "next/link";
import type { Service } from "@/lib/marketplace/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FavoriteButton } from "@/components/favorite-button";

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

function modeLabel(mode: string): string {
  if (mode === "ONSITE") return "On-site";
  if (mode === "HYBRID") return "Hybrid";
  return "Remote";
}

export function ServiceCard({ service }: { service: Service }): React.JSX.Element {
  const image = service.images[0];
  return (
    <Card className="group overflow-hidden transition-[box-shadow,border-color] hover:border-accent/40 hover:shadow-pop motion-reduce:transition-none">
      <div className="relative aspect-[16/10] overflow-hidden bg-muted">
        {image ? (
          <img src={image.url} alt={image.altText ?? service.title} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transform-none motion-reduce:transition-none" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center bg-gradient-to-br from-muted via-accent-soft/50 to-muted" aria-hidden="true">
            <span className="font-display text-5xl font-extrabold text-navy/25">{service.title.trim().charAt(0).toUpperCase() || "S"}</span>
          </div>
        )}
        <div className="absolute right-3 top-3 z-10">
          <FavoriteButton targetType="SERVICE" targetId={service.id} label={service.title} />
        </div>
        <div className="absolute left-3 top-3 flex max-w-[80%] flex-wrap gap-2">
          <span className="rounded-full border border-white/70 bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-navy shadow-sm">
            {typeLabel(service.type)}
          </span>
          <span className="rounded-full border border-white/70 bg-card/95 px-2.5 py-1 text-[11px] font-medium text-muted-foreground shadow-sm">
            {modeLabel(service.deliveryMode)}
          </span>
        </div>
      </div>
      <CardHeader className="space-y-2 p-5 pb-2">
        <p className="text-xs font-semibold text-electric-blue">{service.category.name}</p>
        <CardTitle className="text-lg leading-snug">
          <Link href={`/services/${service.slug}`} className="transition-colors hover:text-electric-blue">
            {service.title}
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-5 pt-0">
        <p className="line-clamp-2 text-sm leading-6 text-muted-foreground">{service.description}</p>
        <div className="mt-4 flex items-end justify-between gap-3 border-t border-border/70 pt-4">
          <div>
            <p className="text-xs text-muted-foreground">Starting at</p>
            <p className="font-semibold text-navy">{formatPrice(service.priceCents, service.currency)}</p>
          </div>
          <div className="text-right text-xs text-muted-foreground">
            <p>{service.deliveryTimeDays} day{service.deliveryTimeDays === 1 ? "" : "s"} delivery</p>
            <p>{service.locationCity ? service.locationCity : service.areas?.[0]?.city ? service.areas[0].city : "Remote / flexible"}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
