import fs from 'node:fs';
import { BASE_PATH } from './site';

/** Variable de entorno con la ruta absoluta del fichero de red francesa de ododex-sitio (config/red-enlaces-fr.json). */
export const RESEAU_ENV = 'ODODEX_RED_ENLACES';

/** Única versión del formato del fichero de red que entiende este módulo. */
export const RESEAU_VERSION = 1;

const TRAILING_SLASHES = /\/+$/;

/** Sección de la red de Ododex (para el pie). */
export interface SectionReseau {
  ruta: string;
  nombre: string;
  descripcion: string;
}

/** Enlace a una página de otra sección; `href` va desde la raíz del dominio. */
export interface LienReseau {
  seccion: string;
  texto: string;
  href: string;
}

export interface FichierReseau {
  version: number;
  generado: string;
  secciones: SectionReseau[];
  enlaces: Record<string, LienReseau[]>;
}

const reseauCache = new Map<string, FichierReseau>();

/** Parsea el contenido del fichero de red; lanza Error en francés si no es JSON válido o la versión no es 1. */
export function parseFichierReseau(raw: string, filePath: string): FichierReseau {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Le fichier de réseau ${filePath} n'est pas un JSON valide (${reason}). Régénérez-le avec npm run red:fr dans ododex-sitio.`);
  }
  const version = (parsed as { version?: unknown } | null)?.version;
  if (version !== RESEAU_VERSION) {
    throw new Error(`Le fichier de réseau ${filePath} a la version ${String(version)} ; version attendue : ${RESEAU_VERSION}.`);
  }
  return parsed as FichierReseau;
}

/**
 * Lee el fichero de red indicado por ODODEX_RED_ENLACES, con caché en memoria.
 * Devuelve null si la variable o el fichero no existen (sin enlaces, sin error).
 * Lanza Error si el fichero no es JSON válido o su version no es 1.
 */
export function loadReseau(): FichierReseau | null {
  const filePath = process.env[RESEAU_ENV];
  if (!filePath) return null;
  const cached = reseauCache.get(filePath);
  if (cached) return cached;
  if (!fs.existsSync(filePath)) return null;
  const file = parseFichierReseau(fs.readFileSync(filePath, 'utf8'), filePath);
  reseauCache.set(filePath, file);
  return file;
}

/** Enlaces de una página; clave = ruta desde la raíz del dominio (se ignora la barra final). Lista vacía si no hay. */
export function getLiensReseau(cle: string): LienReseau[] {
  const key = cle.replace(TRAILING_SLASHES, '');
  return loadReseau()?.enlaces[key] ?? [];
}

/** Secciones de la red excluyendo la propia (BASE_PATH). Lista vacía si no hay red. */
export function getSectionsReseau(): SectionReseau[] {
  const sections = loadReseau()?.secciones ?? [];
  return sections.filter((section) => section.ruta !== BASE_PATH);
}
