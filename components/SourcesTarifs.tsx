import React from 'react';
import { ExternalLink } from 'lucide-react';
import { LIBELLE_CLASSE, TARIF_ESTIME_EUR_PAR_KM, formatPrice } from '@/lib/peages';
import type { CalculationResult, SegmentTrajet, SourceTarifs } from '@/lib/peages';
import { mentionSansPeage } from '@/components/EncadreSansPeage';

const FORMAT_MOIS_ANNEE: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric', timeZone: 'UTC' };
const PREMIER_DU_MOIS = 1;

/** « 2026-02-01 » → « 1er février 2026 » (l'ordinal du 1er n'est pas fourni par Intl). */
export function formatDateTarifs(dateIso: string): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  const jour = date.getUTCDate();
  const jourTexte = jour === PREMIER_DU_MOIS ? '1er' : String(jour);
  return `${jourTexte} ${date.toLocaleDateString('fr-FR', FORMAT_MOIS_ANNEE)}`;
}

/** Nombre de kilomètres arrondi, au format français. */
export function formatKm(km: number): string {
  return Math.round(km).toLocaleString('fr-FR');
}

const DECIMALES_TARIF_AU_KM = 3;

/** Texte et nature (officiel ou estimé) de la mention de tarif affichée par le calculateur. */
export function mentionTarifCalculateur(result: CalculationResult): { officiel: boolean; texte: string } {
  if (result.sansPeage !== undefined) return { officiel: true, texte: mentionSansPeage(result.sansPeage) };
  if (result.tarifOfficiel) {
    const sources = result.sources
      .map((source) => `${source.reseau}, tarifs au ${formatDateTarifs(source.dateTarifs)}`)
      .join(' ; ');
    return { officiel: true, texte: `Tarif officiel — source : ${sources}.` };
  }
  if (result.isDirectRoute) {
    return { officiel: false, texte: result.motifEstimation ? `Tarif estimé : ${result.motifEstimation}` : 'Tarif estimé' };
  }
  const tarifAuKm = TARIF_ESTIME_EUR_PAR_KM[result.vehicleClass].toLocaleString('fr-FR', {
    minimumFractionDigits: DECIMALES_TARIF_AU_KM
  });
  const classe = LIBELLE_CLASSE[result.vehicleClass].toLowerCase();
  return { officiel: false, texte: `Estimation (≈ ${tarifAuKm} €/km en ${classe}), pas un tarif officiel` };
}

interface SourcesTarifsProps {
  sources: SourceTarifs[];
  segments: SegmentTrajet[];
  noteSegments?: string;
}

/** Bloc « Source des tarifs » : documents officiels, détail des tronçons et note éventuelle. */
export function SourcesTarifs({ sources, segments, noteSegments }: SourcesTarifsProps) {
  return (
    <section className="card p-5 border-line bg-surface space-y-3" aria-labelledby="source-tarifs">
      <h2 id="source-tarifs" className="text-base font-bold text-fg">
        Source des tarifs
      </h2>

      <ul className="space-y-1.5 text-xs text-secondary">
        {sources.map((source) => (
          <li key={source.reseau}>
            <strong className="text-fg">{source.reseau}</strong> :{' '}
            <a
              href={source.url}
              target="_blank"
              rel="nofollow noopener"
              className="text-accent underline font-semibold inline-flex items-center gap-1"
            >
              {source.document}
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
              <span className="sr-only">(nouvel onglet)</span>
            </a>{' '}
            — tarifs au {formatDateTarifs(source.dateTarifs)}
          </li>
        ))}
      </ul>

      <div className="space-y-1 text-xs">
        <h3 className="font-semibold text-fg">Détail du calcul (classe 1)</h3>
        <ul className="space-y-1 text-secondary">
          {segments.map((segment) => (
            <li key={`${segment.reseau}-${segment.libelle}`} className="flex justify-between gap-3 py-1 border-b border-line/60">
              <span>
                {segment.libelle}
                {segment.distanceKm !== null && ` · ${formatKm(segment.distanceKm)} km tarifaires`}
              </span>
              <strong className="text-fg shrink-0">{formatPrice(segment.classe1)}</strong>
            </li>
          ))}
        </ul>
        {noteSegments && <p className="text-secondary leading-relaxed pt-1">{noteSegments}</p>}
      </div>
    </section>
  );
}
