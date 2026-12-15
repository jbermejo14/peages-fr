import type { Metadata } from 'next';
import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  getAllAutoroutes,
  getAutorouteByCode,
  getAllTrajets,
  getTrajetById,
  formatPrice
} from '@/lib/peages';
import type { Autoroute } from '@/lib/peages';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { AdSlot } from '@/components/AdSlot';
import { EncadrePaiementFluxLibre } from '@/components/EncadrePaiementFluxLibre';
import { TableauPortiques } from '@/components/TableauPortiques';
import { paiementFluxLibrePour } from '@/lib/flux-libre';
import { absoluteUrl } from '@/lib/site';
import { seoAutorouteDescription, seoAutorouteTitle, seoOpenGraph, seoTwitter } from '@/lib/seo';
import {
  Compass,
  Building2,
  ShieldCheck,
  ArrowRight,
  ExternalLink
} from 'lucide-react';

interface Props {
  params: Promise<{ code: string }>;
}

export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams() {
  const autoroutes = getAllAutoroutes();
  return autoroutes.map((a) => ({
    code: a.code,
  }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const autoroute = getAutorouteByCode(code);
  if (!autoroute) return {};

  const codeUpper = autoroute.code.toUpperCase();
  const title = seoAutorouteTitle(codeUpper, autoroute.fluxLibre);
  const description = seoAutorouteDescription(autoroute.descriptionSeo);

  return {
    title,
    description,
    alternates: {
      canonical: absoluteUrl(`/autoroute/${autoroute.code}`),
    },
    openGraph: seoOpenGraph(title, description, `/autoroute/${autoroute.code}`),
    twitter: seoTwitter(title, description),
  };
}

const TRAJET_REFERENCE_A13 = 'paris-caen';

interface CarteTarif {
  libelle: string;
  valeur: string;
  precision: string;
}

/** Carte « tarif » de la fiche : prix officiel du trajet complet de l'A13, tarif moyen indicatif ailleurs. */
function construireCarteTarif(autoroute: Autoroute): CarteTarif {
  if (autoroute.code === 'a13') {
    const trajetReference = getTrajetById(TRAJET_REFERENCE_A13);
    if (!trajetReference?.tarifOfficiel) {
      throw new Error(
        `Trajet de référence ${TRAJET_REFERENCE_A13} introuvable ou non officiel : régénérez data/trajets.json (npm run generer:trajets).`,
      );
    }
    return {
      libelle: `${trajetReference.departNom} → ${trajetReference.arriveeNom}`,
      valeur: formatPrice(trajetReference.peageClasse1),
      precision: 'Trajet complet, classe 1, tarif officiel',
    };
  }
  return {
    libelle: 'Tarif moyen indicatif',
    valeur: formatPrice(autoroute.tarifMoyenClasse1),
    precision: 'Trajet complet Classe 1',
  };
}

export default async function AutoroutePage({ params }: Props) {
  const { code } = await params;
  const autoroute = getAutorouteByCode(code);
  if (!autoroute) notFound();

  const codeUpper = autoroute.code.toUpperCase();
  const allTrajets = getAllTrajets();
  const trajetsAssocies = allTrajets.filter((t) =>
    t.autoroutes.some((a) => a.toUpperCase() === codeUpper)
  );

  const codePaiement = autoroute.fluxLibre ? paiementFluxLibrePour(autoroute.code) : undefined;
  const carteTarif = construireCarteTarif(autoroute);

  const faqItems = autoroute.fluxLibre
    ? [
        {
          q: `Comment payer le péage en flux libre sur l'autoroute ${codeUpper} ?`,
          a: `Sur l'autoroute ${codeUpper} (${autoroute.concessionnaire}), il n'y a plus de barrière physique. Sans badge télépéage, vous devez payer votre trajet en ligne sous 72 heures sur le site officiel de ${autoroute.concessionnaire} ou en bureau de tabac partenaire (Nirio) avec votre plaque d'immatriculation.`,
        },
        {
          q: `Quelle amende si j'oublie de payer le péage ${codeUpper} sous 72 heures ?`,
          a: `Passé 72 heures, un avis de paiement majoré d'une indemnité forfaitaire de 90 € (ramenée à 10 € si paiement sous 15 jours) est envoyé au titulaire de la carte grise.`,
        },
        {
          q: `Le badge télépéage fonctionne-t-il sur l’autoroute ${codeUpper} ?`,
          a: `Oui. Sur l'autoroute ${codeUpper}, le badge télépéage Liber-t (Ulys, Bip&Go, Fulli) est lu sous les portiques et règle le péage automatiquement : il n'y a rien à faire.`,
        },
      ]
    : [
        {
          q: `Quel est le tarif moyen du péage sur l'autoroute ${codeUpper} ?`,
          a: `Le coût sur l'autoroute ${codeUpper} (${autoroute.longueurKm} km, gérée par ${autoroute.concessionnaire}) dépend de votre trajet et de la classe du véhicule (Classe 1 voiture, Classe 2 utilitaire/van, Classe 5 moto). Utilisez notre simulateur pour estimer votre trajet exact.`,
        },
        {
          q: `Le badge télépéage fonctionne-t-il sur l'autoroute ${codeUpper} ?`,
          a: `Oui, toutes les gares de péage de l'axe ${codeUpper} acceptent les badges télépéage Liber-t (Ulys, Bip&Go, Fulli) sur les voies réservées t 30.`,
        },
      ];

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqItems.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  };

  return (
    <div className="space-y-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      {/* Fil d'Ariane */}
      <Breadcrumbs
        items={[
          { name: 'Accueil', url: '/' },
          { name: 'Autoroutes', url: '/#autoroutes' },
          { name: codeUpper, url: `/autoroute/${autoroute.code}` },
        ]}
      />

      {/* En-tête */}
      <div className="space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent/10 border border-accent/20 text-accent text-xs font-semibold uppercase tracking-wider">
          <Compass className="w-4 h-4" />
          Axe autoroutier français · {autoroute.longueurKm} km
        </div>

        <h1 className="text-3xl font-extrabold text-fg tracking-tight">
          Péages et tarifs de l’autoroute {autoroute.nom}
        </h1>

        <p className="text-sm text-secondary leading-relaxed max-w-3xl">
          {autoroute.description}
        </p>
        <p className="text-xs text-muted">
          Dernière mise à jour des tarifs : décembre 2026 · Concessionnaire : {autoroute.concessionnaire}.
        </p>
      </div>

      {/* Paiement du flux libre : en haut, juste après l'introduction */}
      {codePaiement && (
        <div className="space-y-3">
          <EncadrePaiementFluxLibre code={codePaiement} />
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-semibold">
            <Link href="/guide/peage-flux-libre-sans-barriere-comment-payer" className="text-accent underline">
              Comment payer le péage {codeUpper} en ligne (guide 72h) →
            </Link>
            <Link href="/guide/badge-telepeage-ulys-bipandgo-comparatif" className="text-accent underline">
              Comparatif badge télépéage (Ulys, Bip&amp;Go, Fulli) →
            </Link>
          </div>
        </div>
      )}

      {/* Fiche d'identité de l'autoroute */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <div className="card p-4 border-line bg-surface text-center">
          <span className="text-xs text-secondary block font-medium">Longueur</span>
          <strong className="text-2xl font-extrabold text-fg block mt-1">
            {autoroute.longueurKm} km
          </strong>
          <span className="text-[11px] text-muted mt-1 block">Axe concédé</span>
        </div>

        <div className="card p-4 border-line bg-surface text-center">
          <span className="text-xs text-secondary block font-medium">Concessionnaire</span>
          <strong className="text-xl font-extrabold text-accent block mt-1">
            {autoroute.concessionnaire}
          </strong>
          <span className="text-[11px] text-muted mt-1 block">Gestionnaire principal</span>
        </div>

        <div className="card p-4 border-line bg-surface text-center">
          <span className="text-xs text-secondary block font-medium">{carteTarif.libelle}</span>
          <strong className="text-2xl font-extrabold text-positive block mt-1">
            {carteTarif.valeur}
          </strong>
          <span className="text-[11px] text-muted mt-1 block">{carteTarif.precision}</span>
        </div>

        <div className="card p-4 border-line bg-surface text-center">
          <span className="text-xs text-secondary block font-medium">Système de péage</span>
          <strong className="text-sm font-bold text-fg block mt-2">
            {autoroute.fluxLibre ? 'Flux libre' : 'Barrières physiques'}
          </strong>
          <span className="text-[11px] text-muted mt-0.5 block">{autoroute.systemePeage}</span>
        </div>
      </div>

      {/* Villes desservies */}
      <div className="card p-5 border-line bg-surface space-y-2">
        <h2 className="text-xs font-bold text-fg uppercase tracking-wider flex items-center gap-2">
          <Building2 className="w-4 h-4 text-accent" />
          Principales agglomérations reliées par l’autoroute {codeUpper} :
        </h2>
        <p className="text-sm text-secondary font-medium">
          {autoroute.villes}
        </p>
      </div>

      {/* Portiques SAPN (A13 et A14) */}
      {autoroute.code === 'a13' && (
        <section className="card p-5 border-line bg-surface space-y-4 min-w-0" aria-labelledby="portiques-sapn">
          <h2 id="portiques-sapn" className="text-lg font-bold text-fg">
            Tarifs des portiques A13 et A14 en 2026
          </h2>
          <TableauPortiques autoroute="A13" />
          <TableauPortiques autoroute="A14" />
        </section>
      )}

      {/* Publicité 1 */}
      <AdSlot />

      {/* Trajets majeurs empruntant cette autoroute */}
      {trajetsAssocies.length > 0 && (
        <section className="space-y-4">
          <div className="border-b border-line pb-2">
            <h2 className="text-xl font-bold text-fg flex items-center gap-2">
              <Compass className="w-5 h-5 text-accent" />
              Trajets fréquents empruntant l’autoroute {codeUpper}
            </h2>
            <p className="text-xs text-secondary mt-0.5">
              Tarifs détaillés, durée et itinéraire alternatif gratuit.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {trajetsAssocies.map((t) => (
              <Link
                key={t.id}
                href={`/trajet/${t.id}`}
                className="card p-4 border-line bg-surface hover:border-accent/60 transition-colors flex items-center justify-between text-xs group"
              >
                <div>
                  <span className="font-bold text-fg block text-sm group-hover:text-accent transition-colors">
                    {t.departNom} ↔ {t.arriveeNom}
                  </span>
                  <span className="text-[11px] text-muted">
                    {t.distanceKm} km · Péage : <strong>{formatPrice(t.peageClasse1)}</strong>
                  </span>
                </div>
                <ArrowRight className="w-4 h-4 text-secondary group-hover:text-fg transition-transform group-hover:translate-x-1" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Conseils pratiques autoroute */}
      <section className="card p-6 border-line bg-surface space-y-3">
        <h2 className="text-base font-bold text-fg flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-accent" />
          Conseils pour rouler sur l’autoroute {codeUpper}
        </h2>
        <div className="text-xs text-secondary space-y-2 leading-relaxed">
          <p>
            • <strong>Télépéage :</strong>{' '}
            {autoroute.fluxLibre
              ? `Le badge Liber-t est lu sous les portiques de l’axe ${codeUpper} et règle le péage automatiquement, sans voie à choisir. `
              : `Toutes les gares de péage de l’axe ${codeUpper} disposent de voies réservées « t 30 » permettant de franchir le péage sans marquer l’arrêt. `}
            <Link href="/guide/badge-telepeage-ulys-bipandgo-comparatif" className="text-accent font-semibold underline">
              Comparer les badges télépéage
            </Link>.
          </p>
          <p>
            • <strong>Carburant :</strong> Le carburant sur les aires de services de l’autoroute est en moyenne 15 % plus cher que dans les stations hors autoroute.{' '}
            <a href="/fr/prix-carburants" className="text-accent font-semibold underline">
              Comparer les prix des carburants hors autoroute
            </a>.
          </p>
          <p>
            • <strong>Sécurité & Radars :</strong> Respectez scrupuleusement les limitations de vitesse (130 km/h par temps sec, 110 km/h par temps de pluie).
          </p>
        </div>
      </section>
    </div>
  );
}
