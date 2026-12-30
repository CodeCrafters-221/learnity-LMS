'use client';

import type { Plan } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export interface OffersTabProps {
  plans: Plan[];
  onEditPlan: (plan: Plan) => void;
}

export function OffersTab({ plans, onEditPlan }: OffersTabProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {plans.map((p) => (
        <Card
          key={p.id}
          className="rounded-2xl border border-border ring-0 py-0 shadow-none"
        >
          <CardContent className="p-5 flex flex-col justify-between h-full space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-foreground">{p.name}</span>
                <Badge
                  variant="secondary"
                  className="text-[10px] font-bold uppercase text-muted-foreground bg-muted h-auto"
                >
                  {p.displayOn}
                </Badge>
              </div>
              <p className="text-xl font-extrabold font-mono tabular-nums">
                {p.priceFcfa.toLocaleString('fr-FR')} FCFA {p.periodLabel}
              </p>
              {p.discountBadge && (
                <Badge className="bg-[#FFEFE8] text-[#D94312] text-[10px] font-bold h-auto">
                  {p.discountBadge}
                </Badge>
              )}
              <p className="text-xs text-muted-foreground">{p.description}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onEditPlan({ ...p })}
              className="w-full h-9 rounded-xl border-input text-xs font-bold cursor-pointer"
            >
              Modifier le tarif
            </Button>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
