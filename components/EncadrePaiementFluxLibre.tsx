import React from 'react';
import { ExternalLink, ShieldAlert, Wallet } from 'lucide-react';
import { GRATUITE_A14, PAIEMENT_FLUX_LIBRE, gratuiteA14Active } from '@/lib/flux-libre';
import type { CodeFluxLibre } from '@/lib/flux-libre';

const AVERTISSEMENT_ARNAQUE =
  'Ododex n’encaisse aucun paiement. Méfiez-vous des SMS et e-mails qui vous demandent de payer un péage : tapez vous-même l’adresse officielle.';

interface EncadrePaiementFluxLibreProps {
  code: CodeFluxLibre;
  /** Date d'évaluation de la gratuité de l'A14 (par défaut : maintenant, donc la date du build). */
  date?: Date;
}

/** Encadré « Payer le péage » : lien officiel, délai, indemnité, autres moyens et avertissement anti-arnaque. */
export function EncadrePaiementFluxLibre({ code, date = new Date() }: EncadrePaiementFluxLibreProps) {
  const paiement = PAIEMENT_FLUX_LIBRE[code];
  const codeMajuscules = code.toUpperCase();
  const afficherGratuiteA14 = code !== 'a79' && gratuiteA14Active(date);

  return (
    <section className="card p-5 border-warning-line bg-warning-soft space-y-3 min-w-0" aria-labelledby={`payer-${code}`}>
      <h2 id={`payer-${code}`} className="flex items-center gap-2 text-base font-bold text-fg">
        <Wallet className="w-5 h-5 shrink-0 text-accent" aria-hidden="true" />
        Payer le péage {codeMajuscules}
      </h2>

      <p className="text-xs text-secondary leading-relaxed">
        Pas de barrière sur l’{codeMajuscules} : payez dans les <strong>{paiement.delaiHeures} h</strong> après votre passage,
        sinon une indemnité de <strong>{paiement.indemniteEuros} €</strong> s’ajoute. Exploitant : {paiement.exploitant}.
      </p>

      <a
        href={paiement.urlPaiement}
        target="_blank"
        rel="noopener"
        className="inline-flex max-w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white break-words text-center"
      >
        Payer sur le site officiel
        <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="sr-only">(nouvel onglet)</span>
      </a>

      <ul className="list-disc pl-5 space-y-1 text-xs text-secondary leading-relaxed">
        {paiement.autresMoyens.map((moyen) => (
          <li key={moyen}>{moyen}</li>
        ))}
      </ul>

      <p className="text-xs">
        <a href={paiement.urlAide} target="_blank" rel="noopener" className="text-accent font-semibold underline break-words">
          Aide officielle
        </a>
      </p>

      {afficherGratuiteA14 && (
        <p className="text-xs text-secondary leading-relaxed">
          <strong className="text-fg">A14 gratuite :</strong> {GRATUITE_A14.texte}{' '}
          <a href={GRATUITE_A14.url} target="_blank" rel="noopener" className="text-accent font-semibold underline">
            Modalités officielles
          </a>
        </p>
      )}

      <p className="flex items-start gap-2 text-xs text-warning leading-relaxed">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{AVERTISSEMENT_ARNAQUE}</span>
      </p>
    </section>
  );
}
