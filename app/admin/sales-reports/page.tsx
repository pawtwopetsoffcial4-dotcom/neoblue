import React, { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import SalesReportsClient from './SalesReportsClient';

export default function AdminSalesReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-3xl bg-white border border-blue-100 p-16 flex flex-col items-center justify-center gap-3 text-slate-500">
          <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
          <p className="text-sm font-semibold">Loading Sales Reports...</p>
        </div>
      }
    >
      <SalesReportsClient />
    </Suspense>
  );
}
