import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface BandeauEstimationProps {
  /** Motif de l'estimation, affiché tel quel. */
  motif?: string;
}

/** Bandeau signalant qu'un prix n'est pas un tarif officiel. */
export function BandeauEstimation({ motif }: BandeauEstimationProps) {
  return (
    <div className="p-4 rounded-xl border border-warning-line bg-warning-soft text-warning space-y-1.5">
      <div className="flex items-center gap-2 font-bold text-sm">
        <AlertTriangle className="w-5 h-5 shrink-0" />
        <span>Tarif estimé</span>
      </div>
      <p className="text-xs leading-relaxed">
        {motif ? `${motif.replace(/\.$/, '')}. ` : ''}Les prix ci-dessous sont une estimation, pas un tarif officiel : vérifiez-les auprès de la société concessionnaire avant de partir.
      </p>
    </div>
  );
}
