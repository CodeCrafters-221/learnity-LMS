'use client';

import { Download, Search } from 'lucide-react';
import { toast } from 'sonner';
import { AdminPagination } from '@/components/admin/AdminPagination';
import { downloadPaymentReceiptPdf } from '@/lib/client/receipt-pdf';
import type { PaymentRecord, User } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export type PaymentStatusFilter = 'all' | 'paid' | 'pending' | 'refunded';

export interface PaymentsTabProps {
  paginatedPayments: PaymentRecord[];
  totalFilteredCount: number;
  allUsers: User[];
  paySearch: string;
  onPaySearchChange: (value: string) => void;
  payStatusFilter: PaymentStatusFilter;
  onPayStatusFilterChange: (value: PaymentStatusFilter) => void;
  payPage: number;
  payPageSize: number;
  onPayPageChange: (page: number) => void;
  onPayPageSizeChange: (size: number) => void;
  busyAction: string | null;
  onPaymentAction: (
    action: 'verify_payment' | 'reject_payment' | 'refund_payment',
    paymentId: string,
    reference?: string
  ) => void;
}

export function PaymentsTab({
  paginatedPayments,
  totalFilteredCount,
  allUsers,
  paySearch,
  onPaySearchChange,
  payStatusFilter,
  onPayStatusFilterChange,
  payPage,
  payPageSize,
  onPayPageChange,
  onPayPageSizeChange,
  busyAction,
  onPaymentAction,
}: PaymentsTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="search"
              value={paySearch}
              onChange={(e) => onPaySearchChange(e.target.value)}
              placeholder="Référence, apprenant, offre..."
              aria-label="Rechercher un paiement"
              className="h-10 pl-9 pr-3 rounded-xl border-input bg-white text-xs"
            />
          </div>
          <Select
            value={payStatusFilter}
            onValueChange={(v) => {
              if (v === 'all' || v === 'paid' || v === 'pending' || v === 'refunded') {
                onPayStatusFilterChange(v);
              }
            }}
          >
            <SelectTrigger className="w-40 !h-10 px-3 rounded-xl border-input bg-white text-xs">
              <SelectValue>
                {payStatusFilter === 'all'
                  ? 'Tous statuts'
                  : payStatusFilter === 'paid'
                    ? 'Payés (paid)'
                    : payStatusFilter === 'pending'
                      ? 'En attente'
                      : 'Remboursés'}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="rounded-xl border-border bg-white">
              <SelectItem value="all" className="text-xs">
                Tous statuts
              </SelectItem>
              <SelectItem value="paid" className="text-xs">
                Payés (paid)
              </SelectItem>
              <SelectItem value="pending" className="text-xs">
                En attente
              </SelectItem>
              <SelectItem value="refunded" className="text-xs">
                Remboursés
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Button
          nativeButton={false}
          variant="outline"
          render={
            <a
              href={`/api/admin/payments/export?status=${payStatusFilter}`}
              download="learnity-paiements.csv"
              className="inline-flex items-center gap-2 px-4 h-10 rounded-xl border-input bg-white hover:border-[#141413] text-xs font-bold text-foreground"
            />
          }
        >
          <Download className="w-3.5 h-3.5" />
          <span>Exporter CSV</span>
        </Button>
      </div>

      <Card className="rounded-2xl border border-border ring-0 py-0 overflow-hidden shadow-none">
        <Table className="min-w-[640px]">
          <TableHeader>
            <TableRow className="border-b border-border hover:bg-transparent text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              <TableHead className="py-3.5 px-5 h-auto text-muted-foreground">RÉFÉRENCE</TableHead>
              <TableHead className="py-3.5 px-4 h-auto text-muted-foreground">APPRENANT</TableHead>
              <TableHead className="py-3.5 px-4 h-auto text-muted-foreground">OFFRE</TableHead>
              <TableHead className="py-3.5 px-4 h-auto text-muted-foreground">MONTANT</TableHead>
              <TableHead className="py-3.5 px-4 h-auto text-muted-foreground">STATUT</TableHead>
              <TableHead className="py-3.5 px-5 h-auto text-right text-muted-foreground">
                ACTIONS
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-border text-sm">
            {paginatedPayments.map((p) => (
              <TableRow key={p.id} className="hover:bg-background/60">
                <TableCell className="py-3.5 px-5 font-mono text-xs font-bold">
                  {p.reference}
                </TableCell>
                <TableCell className="py-3.5 px-4 text-xs">{p.userName}</TableCell>
                <TableCell className="py-3.5 px-4 text-xs font-semibold">{p.label}</TableCell>
                <TableCell className="py-3.5 px-4 font-mono text-xs tabular-nums">
                  {p.amountFcfa.toLocaleString('fr-FR')} FCFA
                </TableCell>
                <TableCell className="py-3.5 px-4">
                  <Badge
                    variant="secondary"
                    className={`px-2 py-0.5 rounded text-[11px] font-bold h-auto ${
                      p.status === 'paid'
                        ? 'bg-[#EAF7EF] text-[#1D9A56]'
                        : p.status === 'pending'
                          ? 'bg-[#FEF3C7] text-[#B45309]'
                          : 'bg-[#FEECEE] text-[#D9383A]'
                    }`}
                  >
                    {p.status}
                  </Badge>
                </TableCell>
                <TableCell className="py-3.5 px-5 text-right space-x-2">
                  {p.status === 'pending' && (
                    <>
                      <Button
                        type="button"
                        size="xs"
                        loading={busyAction === `verify_payment:${p.id}`}
                        onClick={() => onPaymentAction('verify_payment', p.id, p.reference)}
                        className="px-3 h-8 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                      >
                        Valider (argent reçu)
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        loading={busyAction === `reject_payment:${p.id}`}
                        onClick={() => onPaymentAction('reject_payment', p.id, p.reference)}
                        className="px-3 h-8 rounded-lg border-input text-xs font-bold cursor-pointer"
                      >
                        Rejeter
                      </Button>
                    </>
                  )}
                  {p.status === 'paid' && (
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => {
                          const user = allUsers.find((u) => u.id === p.userId);
                          void downloadPaymentReceiptPdf(p, {
                            userEmail: user?.email,
                            userName: user?.name,
                          }).then(
                            () => toast.success(`Reçu PDF « ${p.reference} » téléchargé.`),
                            () => toast.error('Impossible de générer le reçu PDF.')
                          );
                        }}
                        className="px-2.5 h-8 rounded-lg border-input text-xs font-bold gap-1 cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        <span>Reçu PDF</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        loading={busyAction === `refund_payment:${p.id}`}
                        onClick={() => onPaymentAction('refund_payment', p.id, p.reference)}
                        className="px-3 h-8 rounded-lg border-input text-xs font-bold cursor-pointer"
                      >
                        Rembourser
                      </Button>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="px-5 pb-4">
          <AdminPagination
            currentPage={payPage}
            totalItems={totalFilteredCount}
            pageSize={payPageSize}
            onPageChange={onPayPageChange}
            onPageSizeChange={onPayPageSizeChange}
            pageSizeOptions={[10, 20, 50]}
            itemLabel="paiement"
          />
        </div>
      </Card>
    </div>
  );
}
