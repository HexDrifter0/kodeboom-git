import type { Locale } from '../i18n';
import type { CoursePack } from './types';
import es from './es';
import en from './en';
import pt from './pt';
import fr from './fr';
import de from './de';
import it from './it';

export const COURSE = 'Git';
export const PACKS: Record<Locale, CoursePack> = { es, en, pt, fr, de, it };
