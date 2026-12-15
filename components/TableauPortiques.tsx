import React from 'react';
import { formatPrice } from '@/lib/peages';
import { formatDateTarifs } from '@/components/SourcesTarifs';
import { getPortiquesSapn } from '@/lib/flux-libre';

const TABLEAU_COLONNES = 4;

interface TableauPortiquesProps {
  autoroute: 'A13' | 'A14';
}

/** Tableau des portiques d'une autoroute SAPN : voiture, utilitaire et moto, avec le tarif réduit de Montesson. */
export function TableauPortiques({ autoroute }: TableauPortiquesProps) {
  const donnees = getPortiquesSapn();
  const portiques = donnees.portiques.filter((portique) => portique.autoroute === autoroute);

  return (
    <div className="space-y-2 min-w-0">
      <h3 className="text-sm font-bold text-fg">Portiques de l’{autoroute}</h3>
      <table className="w-full table-fixed text-xs text-secondary border-collapse">
        <caption className="sr-only">Tarifs 2026 des portiques de l’{autoroute}</caption>
        <thead>
          <tr className="text-left text-fg border-b border-line">
            <th scope="col" className="py-1.5 pr-2 w-2/5 font-semibold">Portique</th>
            <th scope="col" className="py-1.5 px-1 font-semibold">
              <span className="sm:hidden">Voiture</span>
              <span className="hidden sm:inline">Voiture (classe 1)</span>
            </th>
            <th scope="col" className="py-1.5 px-1 font-semibold">
              <span className="sm:hidden">Utilit.</span>
              <span className="hidden sm:inline">Utilitaire (classe 2)</span>
            </th>
            <th scope="col" className="py-1.5 pl-1 font-semibold">
              <span className="sm:hidden">Moto</span>
              <span className="hidden sm:inline">Moto (classe 5)</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {portiques.map((portique) => (
            <React.Fragment key={portique.id}>
              <tr className="border-b border-line/60">
                <th scope="row" className="py-1.5 pr-2 text-left font-semibold text-fg break-words">{portique.nom}</th>
                <td className="py-1.5 px-1">{formatPrice(portique.classe1)}</td>
                <td className="py-1.5 px-1">{formatPrice(portique.classe2)}</td>
                <td className="py-1.5 pl-1">{formatPrice(portique.classe5)}</td>
              </tr>
              {portique.tarifReduitClasse1 !== undefined && portique.tarifReduitClasse5 !== undefined && (
                <>
                  <tr>
                    <th scope="row" className="pt-1.5 pr-2 text-left font-normal break-words">Montesson, tarif réduit</th>
                    <td className="pt-1.5 px-1">{formatPrice(portique.tarifReduitClasse1)}</td>
                    <td className="pt-1.5 px-1">—</td>
                    <td className="pt-1.5 pl-1">{formatPrice(portique.tarifReduitClasse5)}</td>
                  </tr>
                  <tr className="border-b border-line/60">
                    <td colSpan={TABLEAU_COLONNES} className="pb-1.5 text-[11px] text-muted">
                      {portique.tarifReduitHoraires}
                    </td>
                  </tr>
                </>
              )}
            </React.Fragment>
          ))}
        </tbody>
      </table>
      <p className="text-[11px] text-muted">
        Source : Sanef (SAPN), tarifs au {formatDateTarifs(donnees.dateTarifs)}.
      </p>
    </div>
  );
}
