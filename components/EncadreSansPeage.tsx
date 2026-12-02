import React from 'react';
import { CheckCircle2 } from 'lucide-react';

/** Titre de l'encadré et début de la mention du calculateur. */
export const TITRE_SANS_PEAGE = 'Trajet sans péage';

/** Mention courte « Trajet sans péage : {motif} », affichée par le calculateur. */
export function mentionSansPeage(motif: string): string {
  return `${TITRE_SANS_PEAGE} : ${motif}`;
}

interface EncadreSansPeageProps {
  /** Raison pour laquelle le trajet est gratuit (ex. « N12, voie express gratuite »). */
  motif: string;
}

/** Encadré indiquant qu'un trajet se fait entièrement sur des routes sans péage. */
export function EncadreSansPeage({ motif }: EncadreSansPeageProps) {
  return (
    <section className="card p-5 border-positive-line bg-positive-soft space-y-1.5" aria-labelledby="trajet-sans-peage">
      <h2 id="trajet-sans-peage" className="flex items-center gap-2 text-base font-bold text-positive">
        <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
        {TITRE_SANS_PEAGE}
      </h2>
      <p className="text-xs text-secondary leading-relaxed">
        {motif.replace(/\.$/, '')}. Aucun péage n’est à payer sur ce trajet : seul le carburant (estimation) entre dans le budget.
      </p>
    </section>
  );
}
