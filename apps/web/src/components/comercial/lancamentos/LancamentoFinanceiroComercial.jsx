import React from 'react';
import { Construction } from 'lucide-react';

export default function LancamentoInvestimentosComercial() {
  return (
    <div className="flex min-h-[65vh] items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-2xl border border-[hsl(var(--neon-comercial)/.25)] bg-gray-900/80 p-8 text-center shadow-xl">
        <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full border border-[hsl(var(--neon-comercial)/.3)] bg-[hsl(var(--neon-comercial)/.08)]">
          <Construction className="h-10 w-10 text-[hsl(var(--neon-comercial))]" />
        </div>

        <h1 className="text-2xl font-bold text-white">
          Investimentos
        </h1>

        <p className="mt-4 text-base font-semibold text-[hsl(var(--neon-comercial))]">
          TELA EM DESENVOLVIMENTO, AGUARDE.
        </p>
      </div>
    </div>
  );
}
