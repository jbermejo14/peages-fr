import type { Metadata } from 'next';
import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  getAllTrajets,
  getTrajetById,
  formatPrice,
  formatPeage,
  estSansPeage,
  LIBELLE_GRATUIT,
  formatDurationHours,
  PRIX_CARBURANT_EUR_PAR_LITRE
} from '@/lib/peages';
import type { Trajet } from '@/lib/peages';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { AdSlot } from '@/components/AdSlot';
import { BandeauEstimation } from '@/components/BandeauEstimation';
import { EncadreSansPeage } from '@/components/EncadreSansPeage';
import { SourcesTarifs, formatKm } from '@/components/SourcesTarifs';
import { absoluteUrl } from '@/lib/site';
import { seoOpenGraph, seoTrajetMeta } from '@/lib/seo';
import {
  Coins,
  Compass,
  Fuel,
  ShieldCheck,
  AlertTriangle
} from 'lucide-react';

const MENTION_ESTIMATION = 'estimation';
const NOMBRE_AUTRES_TRAJETS = 4;
const NOMBRE_DECIMALES_EUROS = 2;
const FACTEUR_ALLER_RETOUR = 2;

/** Mention discrète « estimation » accolée aux données qui ne viennent pas d'une source officielle. */
function Estimation() {
  return <span className="text-secondary font-normal"> ({MENTION_ESTIMATION})</span>;
}

interface Props {
  params: Promise<{ slug: string }>;
}

export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams() {
  const trajets = getAllTrajets();
  return trajets.map((t) => ({
    slug: t.id,
  }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const trajet = getTrajetById(slug);
  if (!trajet) return {};

  const { title, description } = seoTrajetMeta(trajet);

  return {
    title,
    description,
    alternates: {
      canonical: absoluteUrl(`/trajet/${trajet.id}`),
    },
    openGraph: seoOpenGraph(title, description, `/trajet/${trajet.id}`),
  };
}

/** Données structurées : ni distance (estimée) ni offre ou prix, qui seraient présentés comme officiels. */
function construireTripSchema(trajet: Trajet) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Trip',
    name: `${estSansPeage(trajet) ? 'Trajet' : 'Trajet autoroutier'} ${trajet.departNom} - ${trajet.arriveeNom}`,
    description: trajet.resume,
    itinerary: {
      '@type': 'ItemList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: trajet.departNom },
        { '@type': 'ListItem', position: 2, name: trajet.arriveeNom },
      ],
    },
  };
}

interface CarteClasseProps {
  libelle: string;
  prix: number;
  /** Classes Tailwind de couleur du prix. */
  couleur: string;
  description: string;
  estime: boolean;
  gratuit: boolean;
}

function CarteClasse({ libelle, prix, couleur, description, estime, gratuit }: CarteClasseProps) {
  return (
    <div className="card p-5 border-line bg-surface text-center">
      <span className="text-xs text-secondary block font-semibold uppercase tracking-wider">{libelle}</span>
      <strong className={`text-3xl font-extrabold block mt-2 ${couleur}`}>{gratuit ? LIBELLE_GRATUIT : formatPrice(prix)}</strong>
      {!gratuit && (
        <span className="text-[11px] text-muted mt-1 block">
          Aller simple · {formatPrice(prix * FACTEUR_ALLER_RETOUR)} A/R
        </span>
      )}
      <span className="text-[10px] text-secondary mt-2 block border-t border-line/60 pt-2">{description}</span>
      {estime && (
        <span className="text-[11px] text-warning font-semibold mt-1 block">Prix estimé, pas un tarif officiel</span>
      )}
    </div>
  );
}

function GrilleClasses({ trajet }: { trajet: Trajet }) {
  const estime = !trajet.tarifOfficiel;
  const gratuit = estSansPeage(trajet);
  const classes: CarteClasseProps[] = [
    { libelle: '🚗 Classe 1 (Voiture)', prix: trajet.peageClasse1, couleur: 'text-accent', description: 'Hauteur ≤ 2 m, PTAC ≤ 3,5 t', estime, gratuit },
    { libelle: '🚐 Classe 2 (Van / Camping-car)', prix: trajet.peageClasse2, couleur: 'text-fg', description: 'Hauteur 2 m à 3 m, PTAC ≤ 3,5 t', estime, gratuit },
    { libelle: '🏍️ Classe 5 (Moto)', prix: trajet.peageClasse5, couleur: 'text-positive', description: 'Motos, triporteurs, side-cars', estime, gratuit },
  ];
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      {classes.map((carte) => <CarteClasse key={carte.libelle} {...carte} />)}
    </div>
  );
}

function AlerteFluxLibre({ trajet }: { trajet: Trajet }) {
  return (
    <div className="p-4 rounded-xl border border-warning-line bg-warning-soft text-warning space-y-1.5">
      <div className="flex items-center gap-2 font-bold text-sm">
        <AlertTriangle className="w-5 h-5 shrink-0" />
        <span>Attention : tronçon en FLUX LIBRE (sans barrière de péage)</span>
      </div>
      <p className="text-xs leading-relaxed">
        {trajet.fluxLibreDetails || "Ce trajet ne comporte pas de barrière d'arrêt physique. Vous devez vous acquitter du paiement en ligne dans les 72 heures sous peine d'une indemnité forfaitaire de 90 €."}
      </p>
    </div>
  );
}

function BudgetTrajet({ trajet }: { trajet: Trajet }) {
  const coutCarburant = Number((trajet.carburantEstimeL * PRIX_CARBURANT_EUR_PAR_LITRE).toFixed(NOMBRE_DECIMALES_EUROS));
  const budgetAller = Number((trajet.peageClasse1 + coutCarburant).toFixed(NOMBRE_DECIMALES_EUROS));
  const budgetAllerRetour = Number((budgetAller * FACTEUR_ALLER_RETOUR).toFixed(NOMBRE_DECIMALES_EUROS));
  return (
    <div className="card p-5 border-line bg-surface space-y-3">
      <h2 className="text-base font-bold text-fg flex items-center gap-2">
        <Fuel className="w-5 h-5 text-accent" />
        Budget total estimé du trajet (Voiture)
      </h2>
      <div className="space-y-2 text-xs">
        <div className="flex justify-between py-1 border-b border-line/60">
          <span className="text-secondary">
            Péage (aller simple){!trajet.tarifOfficiel && <Estimation />}
          </span>
          <strong className="text-fg">{formatPeage(trajet.peageClasse1, trajet)}</strong>
        </div>
        <div className="flex justify-between py-1 border-b border-line/60">
          <span className="text-secondary">Carburant (~{trajet.carburantEstimeL} L)<Estimation /></span>
          <strong className="text-fg">{formatPrice(coutCarburant)}</strong>
        </div>
        <div className="flex justify-between py-1.5 font-bold text-sm">
          <span className="text-fg">Total Aller simple :</span>
          <span className="text-accent">{formatPrice(budgetAller)}</span>
        </div>
        <div className="flex justify-between py-1.5 font-bold text-sm bg-elevated px-2 rounded-lg">
          <span className="text-fg">Total Aller-Retour :</span>
          <span className="text-positive">{formatPrice(budgetAllerRetour)}</span>
        </div>
      </div>
    </div>
  );
}

function InfosAxe({ trajet }: { trajet: Trajet }) {
  return (
    <div className="card p-5 border-line bg-surface space-y-3">
      <h2 className="text-base font-bold text-fg flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-accent" />
        Informations sur l’axe
      </h2>
      <div className="space-y-2 text-xs text-secondary leading-relaxed">
        <p>
          • <strong>Voies empruntées :</strong> {trajet.autoroutes.join(', ')}
        </p>
        {!estSansPeage(trajet) && (
          <>
            <p>
              • <strong>Sociétés concessionnaires :</strong> {trajet.concessionnaires.join(', ')}
            </p>
            <p>
              • <strong>Gares de péage principales :</strong> {trajet.garesPeage.join(', ')}
            </p>
          </>
        )}
        {trajet.distanceTarifaireKm !== null && (
          <p>
            • <strong>Distance :</strong> {trajet.distanceKm} km<Estimation />, dont {formatKm(trajet.distanceTarifaireKm)} km d’autoroute à péage (distance tarifaire officielle)
          </p>
        )}
        <p>
          • <strong>Vérifier les radars automatiques :</strong> Consultez les emplacements des radars sur votre route sur notre service{' '}
          <a href="/fr/radars" className="text-accent underline font-semibold">
            Ododex Radars France
          </a>.
        </p>
      </div>
    </div>
  );
}

function ComparatifSansPeage({ trajet }: { trajet: Trajet }) {
  const tempsEnPlus = formatDurationHours(trajet.dureeSansPeageMinutes - trajet.dureeAutorouteMinutes);
  return (
    <section className="card p-6 border-line bg-surface space-y-4">
      <h2 className="text-lg font-bold text-fg flex items-center gap-2">
        <Coins className="w-5 h-5 text-positive" />
        L’alternative gratuite sans péage : combien économisez-vous ?
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="p-4 bg-elevated rounded-xl border border-line space-y-2">
          <span className="font-bold text-accent text-sm block">Option 1 : Par l’autoroute payante</span>
          <p className="text-secondary leading-relaxed">
            Durée : <strong>{formatDurationHours(trajet.dureeAutorouteMinutes)}</strong><Estimation />. Vitesse maximale de 130 km/h, sécurité optimale et moins de fatigue au volant.
          </p>
          <div className="text-sm font-extrabold text-fg pt-1">
            Coût du péage : {formatPrice(trajet.peageClasse1)}
          </div>
        </div>

        <div className="p-4 bg-elevated rounded-xl border border-positive-line/50 bg-positive-soft/30 space-y-2">
          <span className="font-bold text-positive text-sm block">Option 2 : Sans péage (Nationale / Départementale)</span>
          <p className="text-secondary leading-relaxed">
            Durée : <strong>{formatDurationHours(trajet.dureeSansPeageMinutes)}</strong><Estimation />. Traversée de communes, ronds-points et vitesse limitée à 80 ou 110 km/h.
          </p>
          <div className="text-xs text-secondary">
            Itinéraire conseillé<Estimation /> : <strong>{trajet.itineraireSansPeage}</strong>
          </div>
          <div className="text-sm font-extrabold text-positive pt-1">
            Économie réalisée : {formatPrice(trajet.peageClasse1)}{trajet.tarifOfficiel ? '' : ' (estimé)'} (pour {tempsEnPlus} de route en plus)
          </div>
        </div>
      </div>
    </section>
  );
}

function AutresTrajets({ trajets }: { trajets: Trajet[] }) {
  if (trajets.length === 0) return null;
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-bold text-fg">
        Autres trajets d’autoroute fréquemment recherchés
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {trajets.map((t) => (
          <Link
            key={t.id}
            href={`/trajet/${t.id}`}
            className="card p-3 border-line bg-surface hover:border-accent/60 transition-colors flex items-center justify-between text-xs group"
          >
            <div>
              <span className="font-bold text-fg block group-hover:text-accent transition-colors">
                {t.departNom} → {t.arriveeNom}
              </span>
              <span className="text-[11px] text-muted">
                {t.autoroutes.join(' · ')} · {t.distanceKm} km
              </span>
            </div>
            <span className="font-extrabold text-accent text-sm">
              {t.tarifOfficiel ? '' : '≈ '}{formatPeage(t.peageClasse1, t)}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** Titre de la page ; l'en-tête des trajets avec péage garde son format historique. */
function titreTrajet(trajet: Trajet): string {
  if (estSansPeage(trajet)) return `Péage ${trajet.departNom} ↔ ${trajet.arriveeNom} : trajet gratuit (2026)`;
  return `Tarif du péage ${trajet.departNom} ↔ ${trajet.arriveeNom} (2026)`;
}

/** Phrase d'introduction : ne promet ni gares ni alternative gratuite pour un trajet sans péage. */
function introTrajet(trajet: Trajet): string {
  if (estSansPeage(trajet)) return 'Retrouvez la voie empruntée, la distance et le coût en carburant estimés.';
  return 'Retrouvez le détail des tarifs par classe de véhicule, le coût en carburant, les gares de péage traversées et l’itinéraire alternatif gratuit sans péage.';
}

/** Source des tarifs, encadré « sans péage » ou bandeau d'estimation selon la nature du tarif. */
function BlocSourceTarifs({ trajet }: { trajet: Trajet }) {
  if (trajet.sansPeage !== undefined) return <EncadreSansPeage motif={trajet.sansPeage} />;
  if (!trajet.tarifOfficiel) return <BandeauEstimation motif={trajet.motifEstimation} />;
  return <SourcesTarifs sources={trajet.sources} segments={trajet.segments} noteSegments={trajet.noteSegments} />;
}

export default async function TrajetPage({ params }: Props) {
  const { slug } = await params;
  const trajet = getTrajetById(slug);
  if (!trajet) notFound();

  const otherTrajets = getAllTrajets().filter((t) => t.id !== trajet.id).slice(0, NOMBRE_AUTRES_TRAJETS);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(construireTripSchema(trajet)) }}
      />

      <div className="space-y-10">
        <Breadcrumbs
          items={[
            { name: 'Accueil', url: '/' },
            { name: 'Trajets', url: '/#trajets' },
            { name: `${trajet.departNom} - ${trajet.arriveeNom}`, url: `/trajet/${trajet.id}` },
          ]}
        />

        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent/10 border border-accent/20 text-accent text-xs font-semibold">
            <Compass className="w-4 h-4" />
            {trajet.autoroutes.join(' · ')} · {trajet.distanceKm} km ({MENTION_ESTIMATION})
          </div>

          <h1 className="text-3xl font-extrabold text-fg tracking-tight">{titreTrajet(trajet)}</h1>

          <p className="text-sm text-secondary leading-relaxed max-w-3xl">
            {trajet.resume} {introTrajet(trajet)}
          </p>
        </div>

        {trajet.fluxLibre && <AlerteFluxLibre trajet={trajet} />}

        <GrilleClasses trajet={trajet} />

        <BlocSourceTarifs trajet={trajet} />

        <AdSlot />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <BudgetTrajet trajet={trajet} />
          <InfosAxe trajet={trajet} />
        </div>

        {!estSansPeage(trajet) && <ComparatifSansPeage trajet={trajet} />}

        <AdSlot />

        <AutresTrajets trajets={otherTrajets} />
      </div>
    </>
  );
}
