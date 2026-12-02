import React from 'react';
import { getSectionsReseau } from '@/lib/reseau';

const RESEAU_TITRE = 'Les autres outils Ododex';

/** Bloc des autres outils de la famille Ododex ; rien n'est affiché sans réseau (développement local). */
export function FooterReseau() {
  const sections = getSectionsReseau();
  if (sections.length === 0) return null;

  return (
    <nav aria-label={RESEAU_TITRE} className="pt-2 border-t border-line/60">
      <p className="font-semibold text-fg mb-2">{RESEAU_TITRE}</p>
      <ul className="space-y-1">
        {sections.map((section) => (
          <li key={section.ruta}>
            <a href={section.ruta} className="font-medium text-fg hover:underline">
              {section.nombre}
            </a>
            <span className="text-muted"> : {section.descripcion}</span>
          </li>
        ))}
      </ul>
    </nav>
  );
}
